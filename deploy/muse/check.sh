#!/bin/sh
set -eu
cd "$(dirname "$0")"
. ./.env
base="https://${MUSE_DOMAIN:?}"
probe="$base/v1/videos/videogrow-probe-nonexistent"
status() { curl --max-time 15 -sS -o /dev/null -w '%{http_code}' "$@"; }
test "$(status "$base/admin")" = 404 || { echo 'Admin route must be private'; exit 1; }
case "$(status "$probe")" in
  401|403) ;;
  *) echo 'Expected authentication challenge'; exit 1 ;;
esac
code=$(printf 'Authorization: Bearer %s\n' "${MUSE2API_KEY:?}" | status -H @- "$probe")
test "$code" = 404 || { echo "Unexpected authenticated query HTTP $code"; exit 1; }
echo 'Muse gateway checks passed'
