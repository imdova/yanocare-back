# Shared by the scripts that ask for a private setting on the server.
API_ENV=${API_ENV:-/var/www/yanocare/api.env}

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

# Replaces the settings that match the pattern with the lines from standard input.
save_settings() { # pattern
  local new
  new=$(mktemp "$API_ENV.XXXXXX")
  grep -vE "^($1)=" "$API_ENV" >"$new"
  cat >>"$new"
  chown --reference="$API_ENV" "$new"
  chmod 640 "$new"
  mv "$new" "$API_ENV"
  pm2 startOrReload "$HERE/ecosystem.config.cjs" --only yanocare-api --update-env >/dev/null
}
