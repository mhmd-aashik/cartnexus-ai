#!/bin/sh
# Idempotently provisions the User Service database and role from user-service/.env DATABASE_URL.
set -eu

if [ -f user-service/.env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./user-service/.env
  set +a
fi

: "${DATABASE_URL:?Set DATABASE_URL in user-service/.env}"

eval "$(python3 - <<'PY'
import os, shlex, urllib.parse

url = urllib.parse.urlsplit(os.environ["DATABASE_URL"])
print("DB_USER=" + shlex.quote(urllib.parse.unquote(url.username or "")))
print("DB_PASSWORD=" + shlex.quote(urllib.parse.unquote(url.password or "")))
print("DB_NAME=" + shlex.quote(url.path.lstrip("/")))
PY
)"

: "${DB_USER:?DATABASE_URL must include a user}"
: "${DB_PASSWORD:?DATABASE_URL must include a password}"
: "${DB_NAME:?DATABASE_URL must include a database name}"

# Reject unsafe identifiers before interpolating them into SQL.
case "$DB_USER$DB_NAME" in
  *[!a-z0-9_]* | '')
    echo "Database user/name must match [a-z0-9_]+" >&2
    exit 1
    ;;
esac

docker compose exec -T \
  -e USER_DB_USER="$DB_USER" \
  -e USER_DB_PASSWORD="$DB_PASSWORD" \
  -e USER_DB_NAME="$DB_NAME" \
  postgres sh -c '
    psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
      --set=ON_ERROR_STOP=1 \
      --set=user_db_user="$USER_DB_USER" \
      --set=user_db_password="$USER_DB_PASSWORD" \
      --set=user_db_name="$USER_DB_NAME"
  ' < scripts/sql/provision-user-db.sql
