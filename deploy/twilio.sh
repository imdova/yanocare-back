#!/usr/bin/env bash
# Turns text messages on: twilio.sh <account sid> <sender>
# Asks for the test numbers and the API key. The key is saved in api.env only.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/settings.sh"
account=${1:?account sid} sender=${2:?sender}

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

save_settings 'SMS_PROVIDER|SMS_TEST_NUMBERS|TWILIO_[A-Z_]+' <<ENV
SMS_PROVIDER=twilio
SMS_TEST_NUMBERS=+2${numbers//,/,+2}
TWILIO_ACCOUNT_SID=$account
TWILIO_KEY_SID=$key
TWILIO_KEY_SECRET=$secret
TWILIO_SENDER=$sender
ENV
echo "Done. Text messages are on for the test numbers."
