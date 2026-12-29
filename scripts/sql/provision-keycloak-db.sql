-- Idempotent Keycloak DB/role provisioning (run via scripts/provision-keycloak-db.sh); never drops or resets data.
-- psql vars: kc_user (role name), kc_password (role password).
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'kc_user', :'kc_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'kc_user') \gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'kc_user', :'kc_password')
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'kc_user') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', 'keycloak_db', :'kc_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'keycloak_db') \gexec

-- Dedicated role owns keycloak_db; PUBLIC access revoked.
ALTER DATABASE keycloak_db OWNER TO :"kc_user";
REVOKE ALL ON DATABASE keycloak_db FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE keycloak_db TO :"kc_user";
