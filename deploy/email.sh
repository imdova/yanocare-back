#!/usr/bin/env bash
# Turns emails to staff on: email.sh <mailbox> [smtp host]
# Asks for the mailbox password, which is saved in api.env only.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/settings.sh"
user=${1:?mailbox} host=${2:-smtp.hostinger.com}

# A quote or a line break would end the value in api.env.
ask password "Password of $user (stays hidden)" "^[^']{6,}$" hidden

cd "$HERE/.."
if ! SMTP_PASSWORD=$password node --input-type=module -e '
  import { createTransport } from "nodemailer";
  const [host, user] = process.argv.slice(1);
  const auth = { user, pass: process.env.SMTP_PASSWORD };
  await createTransport({ host, port: 465, secure: true, auth }).verify();
' "$host" "$user" 2>/dev/null; then
  echo "The mailbox refused this password. Nothing was changed."
  exit 1
fi

save_settings 'EMAIL_PROVIDER|SMTP_[A-Z]+' <<ENV
EMAIL_PROVIDER=smtp
SMTP_HOST=$host
SMTP_PORT=465
SMTP_USER=$user
SMTP_PASSWORD='$password'
ENV
echo "Done. Emails to staff are on."
