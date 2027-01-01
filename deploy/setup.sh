#!/usr/bin/env bash
# Prepares the server once: user, folders, secrets, MongoDB, backups.
# Safe to run again. It never replaces secrets or data that already exist.
set -euo pipefail

HOME_DIR=/var/www/yanocare
API_ENV=$HOME_DIR/api.env
MONGO_ENV=$HOME_DIR/mongo.env
HERE=$(cd "$(dirname "$0")" && pwd)
umask 027

id yanocare &>/dev/null || useradd --system --home-dir "$HOME_DIR" --shell /usr/sbin/nologin yanocare
install -d -o yanocare -g yanocare -m 755 "$HOME_DIR"
install -d -o yanocare -g yanocare -m 700 "$HOME_DIR/data" "$HOME_DIR/data/files"
install -d -o root -g root -m 700 "$HOME_DIR/backups"

secret() { openssl rand -base64 32; }
password() { openssl rand -hex 24; }

if [ ! -f "$MONGO_ENV" ]; then
  (umask 077; printf 'MONGO_ADMIN_PASSWORD=%s\nMONGO_APP_PASSWORD=%s\nBACKUP_KEY=%s\n' \
    "$(password)" "$(password)" "$(password)" >"$MONGO_ENV")
fi
# shellcheck disable=SC1090
. "$MONGO_ENV"

if [ ! -f "$API_ENV" ]; then
  cat >"$API_ENV" <<ENV
NODE_ENV=production
PORT=4100
MONGODB_URI=mongodb://yanocare:${MONGO_APP_PASSWORD}@127.0.0.1:27018/yanocare?replicaSet=rs0&authSource=yanocare
CORS_ORIGINS=https://yanocare.com
SITE_URL=https://yanocare.com
TRUST_PROXY_HOPS=1
AUTH_SECRET=$(secret)
FILES_ENCRYPTION_KEY=$(secret)
FILES_DIR=$HOME_DIR/data/files
SMS_PROVIDER=none
ENV
fi
chown root:yanocare "$API_ENV"
chmod 640 "$API_ENV"

# MongoDB listens on this machine only, on its own port and with its own limits.
if [ ! -f "$HOME_DIR/mongo.key" ]; then
  openssl rand -base64 512 >"$HOME_DIR/mongo.key"
fi
chown 999:999 "$HOME_DIR/mongo.key"
chmod 400 "$HOME_DIR/mongo.key"

if ! docker container inspect yanocare-mongo &>/dev/null; then
  docker run -d --name yanocare-mongo --restart unless-stopped --memory 1g \
    --log-opt max-size=10m --log-opt max-file=3 \
    -p 127.0.0.1:27018:27018 \
    -v yanocare-mongo:/data/db \
    -v "$HOME_DIR/mongo.key:/etc/mongo.key:ro" \
    mongo:8 --replSet rs0 --keyFile /etc/mongo.key --port 27018 \
    --bind_ip_all --wiredTigerCacheSizeGB 0.4
fi

shell() { docker exec -i yanocare-mongo mongosh --quiet --port 27018 "$@"; }
for _ in $(seq 30); do shell --eval 'db.hello().ok' &>/dev/null && break; sleep 2; done

if ! shell -u admin -p "$MONGO_ADMIN_PASSWORD" --eval 'db.hello().ok' &>/dev/null; then
  shell --eval 'try { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27018" }] }) } catch (e) { print(e.codeName) }'
  for _ in $(seq 30); do
    [ "$(shell --eval 'db.hello().isWritablePrimary')" = true ] && break
    sleep 1
  done
  shell <<JS >/dev/null
db.getSiblingDB('admin').createUser({ user: 'admin', pwd: '$MONGO_ADMIN_PASSWORD', roles: ['root'] });
db.getSiblingDB('admin').auth('admin', '$MONGO_ADMIN_PASSWORD');
db.getSiblingDB('yanocare').createUser({ user: 'yanocare', pwd: '$MONGO_APP_PASSWORD', roles: ['readWrite', 'dbAdmin'] });
JS
fi

install -m 700 "$HERE/backup.sh" /usr/local/sbin/yanocare-backup
echo '30 1 * * * root /usr/local/sbin/yanocare-backup' >/etc/cron.d/yanocare
echo "Ready. Next: deploy/deploy.sh api"
