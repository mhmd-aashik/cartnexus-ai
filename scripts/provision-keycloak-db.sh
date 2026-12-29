#!/bin/sh
# Idempotently provisions the dedicated Keycloak database (`keycloak_db`) and its
# login role (`keycloak`) inside the FreshCart PostgreSQL container.
#
# Safe to re-run at any time: it only creates what is missing, syncs the role
# password to .env, and never deletes or resets existing PostgreSQL data.
#
# Usage (from the repository root):
#   ./scripts/provision-keycloak-db.sh
#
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

# psql runs inside the postgres container with the superuser already configured
# there. The provisioning variables are passed as environment variables so they
# do not appear in the host shell history or psql command line.
docker compose exec -T \
  -e KEYCLOAK_PROVISION_USER="$KEYCLOAK_DB_USER" \
  -e KEYCLOAK_PROVISION_PASSWORD="$KEYCLOAK_DB_PASSWORD" \
  postgres sh -c '
    psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
      --set=ON_ERROR_STOP=1 \
      --set=kc_user="$KEYCLOAK_PROVISION_USER" \
      --set=kc_password="$KEYCLOAK_PROVISION_PASSWORD"
  ' < scripts/sql/provision-keycloak-db.sql
