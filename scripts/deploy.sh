#!/usr/bin/env bash
# Publish site/ to Atlas at https://bethlehem.softlockedlive.com
#
# Uploads next to the live folder, then swaps the two, so visitors never see a
# half-uploaded site. The previous version is kept as .bethlehem-previous for a rollback.
set -euo pipefail

HOST="atlas"
SITE="/srv/www/bethlehem.softlockedlive.com"
URL="https://bethlehem.softlockedlive.com"

cd "$(dirname "$0")/.."
[ -f site/index.html ] || { echo "site/index.html is missing; not deploying." >&2; exit 1; }
node scripts/check.mjs

echo "Uploading to $HOST..."
tar -C site -cf - . | ssh "$HOST" "
  set -e
  cd /srv/www
  rm -rf .bethlehem-new
  mkdir .bethlehem-new
  tar -C .bethlehem-new --no-same-owner -xf -
  chmod -R g+w,o+rX .bethlehem-new
  rm -rf .bethlehem-previous
  if [ -d '$SITE' ]; then mv '$SITE' .bethlehem-previous; fi
  mv .bethlehem-new '$SITE'
"

status=$(curl -s -o /dev/null -w '%{http_code}' "$URL/")
if [ "$status" = "200" ]; then
  echo "Deployed to $URL"
else
  echo "Deployed, but $URL/ answered $status. Check it in a browser." >&2
  exit 1
fi
