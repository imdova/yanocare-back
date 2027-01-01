#!/usr/bin/env bash
# Every night: the database and the prescriptions, encrypted, kept 14 days.
# Copy the newest file off this server too, and keep mongo.env and api.env
# somewhere safe: without their keys the backups cannot be opened.
set -euo pipefail
umask 077

HOME_DIR=/var/www/yanocare
# shellcheck disable=SC1091
. "$HOME_DIR/mongo.env"
export BACKUP_KEY
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

docker exec yanocare-mongo mongodump --quiet --port 27018 -u admin \
  -p "$MONGO_ADMIN_PASSWORD" --authenticationDatabase admin --db yanocare \
  --archive --gzip >"$work/database.gz"
tar -cf - -C "$work" database.gz -C "$HOME_DIR/data" files |
  openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_KEY \
    >"$HOME_DIR/backups/$(date +%F).tar.enc"
find "$HOME_DIR/backups" -name '*.tar.enc' -mtime +14 -delete
