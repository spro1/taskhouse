#!/bin/sh
# Sets a temporary password for an account, for when no admin can sign in and there is no mail. The person is signed
# out everywhere and must choose a new password after signing in with it.
#   scripts/reset-password.sh admin@example.com
set -eu
. "$(dirname "$0")/compose.sh"
compose exec -T app node server/reset-password.ts "${1:?usage: scripts/reset-password.sh <email>}"
