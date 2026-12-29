#!/bin/sh
# Idempotently provisions keycloak_db and the `keycloak` role; never drops or resets data.
# Requires KEYCLOAK_DB_USER and KEYCLOAK_DB_PASSWORD in the untracked root .env.
set -eu

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

: "${KEYCLOAK_DB_USER:?Set KEYCLOAK_DB_USER in .env}"
: "${KEYCLOAK_DB_PASSWORD:?Set KEYCLOAK_DB_PASSWORD in .env}"

# Credentials are passed as container env vars to stay out of host shell history.
docker compose exec -T \
  -e KEYCLOAK_PROVISION_USER="$KEYCLOAK_DB_USER" \
  -e KEYCLOAK_PROVISION_PASSWORD="$KEYCLOAK_DB_PASSWORD" \
  postgres sh -c '
    psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
      --set=ON_ERROR_STOP=1 \
      --set=kc_user="$KEYCLOAK_PROVISION_USER" \
      --set=kc_password="$KEYCLOAK_PROVISION_PASSWORD"
  ' < scripts/sql/provision-keycloak-db.sql
