#!/usr/bin/env bash
# Puts the newest code live: deploy.sh api | web | all
set -euo pipefail

HOME_DIR=/var/www/yanocare
HERE=$(cd "$(dirname "$0")" && pwd)
as_app() { runuser -u yanocare -- env HOME="$HOME_DIR" PATH="$PATH" nice "$@"; }

update() {
  cd "$HOME_DIR/$1"
  chown -R yanocare:yanocare .
  [ ! -d .git ] || as_app git pull --ff-only
  as_app npm ci --no-audit --no-fund
  as_app npm run build
}

api() {
  update api
  as_app node --env-file="$HOME_DIR/api.env" dist/seed/main.js
  pm2 startOrReload "$HERE/ecosystem.config.cjs" --only yanocare-api --update-env
}

# The website reads the API while it builds, so the API must be running.
web() {
  cat >"$HOME_DIR/web/.env.production" <<ENV
NEXT_PUBLIC_API_URL=https://api-main.yanocare.com/api/v1
NEXT_PUBLIC_SITE_URL=https://yanocare.com
ENV
  update web
  pm2 startOrReload "$HERE/ecosystem.config.cjs" --only yanocare-web --update-env
}

case "${1:-}" in
  api) api ;;
  web) web ;;
  all) api; web ;;
  *) echo "Usage: deploy.sh api | web | all" >&2; exit 1 ;;
esac
pm2 save
