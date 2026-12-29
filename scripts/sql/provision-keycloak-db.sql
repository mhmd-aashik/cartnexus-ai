-- Idempotently provisions the dedicated FreshCart Keycloak database and role.
-- Run through scripts/provision-keycloak-db.sh; never drops, truncates or resets
-- anything, so it is safe to run against a PostgreSQL container that already
-- holds data.
--
-- psql variables expected:
--   kc_user      role name from KEYCLOAK_DB_USER
--   kc_password  password from KEYCLOAK_DB_PASSWORD

-- Create the login role only if it does not exist yet.
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'kc_user', :'kc_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'kc_user') \gexec

-- Keep the existing role's password in sync with .env without recreating it.
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'kc_user', :'kc_password')
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'kc_user') \gexec

-- Create the Keycloak-owned database only if it does not exist yet.
SELECT format('CREATE DATABASE %I OWNER %I', 'keycloak_db', :'kc_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'keycloak_db') \gexec

-- Ensure the dedicated role owns the database and is the only non-superuser
-- allowed to connect to it. This does not touch any other database.
ALTER DATABASE keycloak_db OWNER TO :"kc_user";
REVOKE ALL ON DATABASE keycloak_db FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE keycloak_db TO :"kc_user";
