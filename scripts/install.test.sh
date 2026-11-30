#!/bin/sh
# Checks scripts/install.sh option handling with stand-in docker/podman/curl (nothing is started): sh scripts/install.test.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
mkdir -p "$t/bin" "$t/ph"
cat > "$t/bin/docker" <<'STUB'
#!/bin/sh
case "$1 $2" in "compose ps") echo db ;; "inspect -f") echo pagehouse_default ;; esac
STUB
cp "$t/bin/docker" "$t/bin/podman"; printf '#!/bin/sh\n' > "$t/bin/curl"; chmod +x "$t/bin/"*
printf 'services: pagehouse\n' > "$t/ph/docker-compose.yml"; printf 'POSTGRES_PASSWORD=pw\nSECRET_KEY=key\nPORT=3000\n' > "$t/ph/.env"
run() { rm -rf "$t/th"; mkdir "$t/th"; cp -r "$root/scripts" "$root/.env.example" "$t/th/"; (cd "$t/th" && env -u PORT -u PUBLIC_URL PATH="$t/bin:$PATH" sh scripts/install.sh "$@") >/dev/null 2>&1; }
has() { grep -qx "$1" "$t/th/.env" || { echo "FAIL: .env has no line $1 (install.sh $args)" >&2; exit 1; }; }
args='images.tar --share-with ph --public-url …'; run images.tar --share-with "$t/ph" --public-url http://10.0.0.5:3001/
has PORT=3001; has PUBLIC_URL=http://10.0.0.5:3001; has COMPOSE_FILE=docker-compose.shared.yml; has SECRET_KEY=key
[ "$(grep -c '^PUBLIC_URL=' "$t/th/.env")" = 1 ] || { echo 'FAIL: two PUBLIC_URL lines' >&2; exit 1; }
args='--port 3005 images.tar'; run --port 3005 images.tar; has PORT=3005; has PUBLIC_URL=
if run --share-with "$t/ph" --port 3000; then echo "FAIL: Pagehouse's port accepted" >&2; exit 1; fi
if run --public-url 'http://x|y'; then echo 'FAIL: bad address accepted' >&2; exit 1; fi
if run --sharewith x; then echo 'FAIL: unknown option accepted' >&2; exit 1; fi
echo 'install.sh: ok'
