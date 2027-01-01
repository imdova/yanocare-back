#!/usr/bin/env bash
# Turns text messages on: twilio.sh <account sid> <sender>
# Asks for the test numbers and the API key. The key is saved in api.env only.
set -euo pipefail

API_ENV=${API_ENV:-/var/www/yanocare/api.env}
HERE=$(cd "$(dirname "$0")" && pwd)
account=${1:?account sid} sender=${2:?sender}

ask() { # name, question, pattern, hidden
  local value
  while true; do
    read -r ${4:+-s} -p "$2: " value
    [ -z "${4:-}" ] || echo
    value=${value//[[:space:]]/}
    if [[ $value =~ $3 ]]; then break; fi
    echo "Not correct, try again."
  done
  printf -v "$1" '%s' "$value"
}

ask numbers "Mobile numbers for testing, like 01012345678, with a comma between them" '^01[0125][0-9]{8}(,01[0125][0-9]{8})*$'
ask key "API key SID (starts with SK)" '^SK[0-9a-fA-F]{32}$'
ask secret "API key secret (stays hidden)" '^[A-Za-z0-9]{20,}$' hidden

# Through standard input, so the key never shows in the list of programs.
status=$(printf 'user = "%s:%s"\n' "$key" "$secret" | curl -sS -K - -o /dev/null -w '%{http_code}' \
  "https://api.twilio.com/2010-04-01/Accounts/$account/Messages.json?PageSize=1")
if [ "$status" != 200 ]; then
  echo "Twilio refused this key (status $status). Nothing was changed."
  exit 1
fi

new=$(mktemp "$API_ENV.XXXXXX")
trap 'rm -f "$new"' EXIT
grep -vE '^(SMS_PROVIDER|SMS_TEST_NUMBERS|TWILIO_[A-Z_]+)=' "$API_ENV" >"$new"
cat >>"$new" <<ENV
SMS_PROVIDER=twilio
SMS_TEST_NUMBERS=+2${numbers//,/,+2}
TWILIO_ACCOUNT_SID=$account
TWILIO_KEY_SID=$key
TWILIO_KEY_SECRET=$secret
TWILIO_SENDER=$sender
ENV
chown --reference="$API_ENV" "$new"
chmod 640 "$new"
mv "$new" "$API_ENV"
pm2 startOrReload "$HERE/ecosystem.config.cjs" --only yanocare-api --update-env >/dev/null
echo "Done. Text messages are on for the test numbers."
