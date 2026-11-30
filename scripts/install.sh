#!/bin/sh
# First install: writes .env with a random database password, builds or loads the images, starts everything,
# waits until the app answers and prints the one-time setup token. Options go in any order:
#   scripts/install.sh [images.tar] [--port N] [--public-url URL] [--share-with DIR]
#   images.tar          load images from an offline bundle first (no internet needed); without it, build from this folder
#   --port N            web port (PORT; default 3000, or 3001 next to a Pagehouse on 3000)
#   --public-url URL    the address people open, e.g. http://10.0.0.5:3001 (PUBLIC_URL): links in mail, SSO, the
#                       Pagehouse menu link
#   --share-with DIR    add Taskhouse to the running Pagehouse install in DIR on this machine: it uses Pagehouse's
#                       database, so both share accounts (docs/install.md, "Using Taskhouse together with Pagehouse")
set -eu
share= images= port=${PORT:-} url=${PUBLIC_URL:-}
while [ $# -gt 0 ]; do
  case "$1" in
    --share-with) share=$(cd "${2:?--share-with needs the Pagehouse folder}" && pwd); shift 2 ;;
    --port) port=${2:?--port needs a number}; shift 2 ;;
    --public-url) url=${2:?--public-url needs an address}; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    -*) echo "unknown option: $1 (see scripts/install.sh --help)" >&2; exit 1 ;;
    *) images=$1; shift ;;
  esac
done
case "$port" in ''|*[!0-9]*) [ -z "$port" ] || { echo "--port needs a number: $port" >&2; exit 1; } ;; esac
url=${url%/}
# Written into .env and a sed expression: an http(s) address and nothing else.
[ -z "$url" ] || printf '%s' "$url" | grep -qE '^https?://[][A-Za-z0-9.:_-]+(/[A-Za-z0-9._~/-]*)?$' || { echo "--public-url needs an http(s) address, e.g. http://10.0.0.5:3000: $url" >&2; exit 1; }
. "$(dirname "$0")/compose.sh"
if [ -n "$share" ]; then
  [ ! -f .env ] || { echo "This folder already has an install (.env exists). Two installs that both have accounts can't be joined." >&2; exit 1; }
  grep -qs pagehouse "$share/docker-compose.yml" && [ -f "$share/.env" ] || { echo "$share is not a Pagehouse install folder." >&2; exit 1; }
  if command -v podman >/dev/null 2>&1; then cli=podman; else cli=docker; fi
  db=$(cd "$share" && $cli compose ps -q db 2>/dev/null | head -n 1)
  [ -n "$db" ] || { echo "Pagehouse in $share is not running, or does not have its own database." >&2; exit 1; }
  net=$($cli inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}' "$db" | head -n 1)
  their() { sed -n "s/^$1=//p" "$share/.env" | tail -n 1; }
  # Next to Pagehouse's port unless one is given.
  their_port=$(their PORT)
  [ -n "$port" ] || { port=3000; [ "$port" != "${their_port:-3000}" ] || port=3001; }
  [ "$port" != "${their_port:-3000}" ] || { echo "Port $port is Pagehouse's: choose another one with --port." >&2; exit 1; }
  # Pagehouse's database password and SECRET_KEY (the SSO client secret is stored once, for both).
  grep -vE '^(POSTGRES_PASSWORD|SECRET_KEY|PORT|PUBLIC_URL)=' .env.example > .env
  printf '\n# Added to the Pagehouse install in %s: its database, shared accounts.\nPOSTGRES_PASSWORD=%s\nSECRET_KEY=%s\nPORT=%s\nPUBLIC_URL=%s\nCOMPOSE_FILE=docker-compose.shared.yml\nSHARED_NETWORK=%s\n' \
    "$share" "$(their POSTGRES_PASSWORD)" "$(their SECRET_KEY)" "$port" "$url" "$net" >> .env
  chmod 600 .env
  echo ".env written: Taskhouse will use the database of the Pagehouse install in $share, on port $port."
fi
if [ ! -f .env ]; then
  cp .env.example .env
  pw=$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')
  key=$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')
  sed -i.bak -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$pw/" -e "s/^SECRET_KEY=.*/SECRET_KEY=$key/" \
    -e "s|^PORT=.*|PORT=${port:-3000}|" -e "s|^PUBLIC_URL=.*|PUBLIC_URL=$url|" .env && rm -f .env.bak
  chmod 600 .env
  echo ".env written with a random database password and SECRET_KEY (keep a copy of .env: backups do not contain it)."
fi
mkdir -p backups
if [ -n "$images" ]; then
  if command -v podman >/dev/null 2>&1; then podman load -i "$images"; else docker load -i "$images"; fi
else
  compose build
fi
compose up -d
port=$(grep -E '^PORT=' .env | cut -d= -f2); port=${port:-3000}
printf 'Waiting for the app'
i=0
until curl -sf "http://127.0.0.1:$port/healthz" >/dev/null 2>&1; do
  i=$((i + 1)); [ $i -gt 90 ] && { echo; echo "The app did not come up; see: compose logs app" >&2; exit 1; }
  printf '.'; sleep 2
done
echo
echo "Taskhouse is running on port $port."
grep -qE '^PUBLIC_URL=.+' .env || echo "PUBLIC_URL is empty: set it in .env (PUBLIC_URL=http://<address>:$port, edit that line) and run compose up -d, for mail links, SSO and the Pagehouse menu link."
[ -z "$share" ] || { echo "Sign in with your Pagehouse account. The first Pagehouse administrator who opens Taskhouse becomes its administrator."; exit 0; }
compose logs app 2>/dev/null | grep -A2 'setup token' | tail -1 | sed 's/.*| *//' | { read -r t && [ -n "$t" ] && echo "Setup token: $t" || true; }
