-- Idempotent User Service DB/role provisioning (run via scripts/provision-user-db.sh); never drops or resets data.
-- psql vars: user_db_user (role), user_db_password (password), user_db_name (database).
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'user_db_user', :'user_db_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user_db_user') \gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'user_db_user', :'user_db_password')
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user_db_user') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'user_db_name', :'user_db_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'user_db_name') \gexec

-- Dedicated role owns user_db; PUBLIC access revoked.
SELECT format('ALTER DATABASE %I OWNER TO %I', :'user_db_name', :'user_db_user') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'user_db_name') \gexec
SELECT format('GRANT ALL PRIVILEGES ON DATABASE %I TO %I', :'user_db_name', :'user_db_user') \gexec
