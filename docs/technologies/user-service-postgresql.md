# User Service PostgreSQL Database

> **Status:** database module, Drizzle configuration and provisioning scripts are
> implemented and build cleanly. Database provisioning and runtime connection
> verification are pending (see "Current implementation status").

## Why `user_db` belongs exclusively to the User Service

FreshCart gives every microservice its own database and role, and `user_db` is the
User Service's private store. Only the User Service connects to it with its own
`DATABASE_URL`; no other service imports this configuration or uses these
credentials. Keeping the database exclusive prevents one service from reading or
writing another service's data and lets the User Service evolve its schema and
migrations independently. When customer profile features arrive, `user_db` will hold
that data; Keycloak remains the owner of identity and credentials.

## How the connection is used

- `DATABASE_URL` (required, validated at startup) targets
  `postgresql://user_service:<password>@localhost:5433/user_db`: the host-mapped
  PostgreSQL port for this project (container port remains 5432).
- `ConfigModule` validates the URL and exposes it through the typed `app`
  configuration (`AppConfig.databaseUrl`).
- `DatabaseService` creates a `pg` `Pool` (5s connection timeout) and a Drizzle
  instance (`drizzle(pool)`). On module init it runs `SELECT 1`; a failure aborts
  startup with a clear `Database connection failed: ...` error. Its pool is closed
  in `onModuleDestroy` during graceful shutdown.
- The `users` schema and initial migration (`drizzle/0000_init.sql`) are generated
  but not applied; no queries or CRUD yet (see `docs/architecture/user-database-schema.md`).

## Files implementing it

| File | Role |
|---|---|
| `user-service/src/config/env.validation.ts` | Requires and validates `DATABASE_URL` as a `postgresql://` URL with host and database name. |
| `user-service/src/config/app.config.ts` | Maps validated env to `AppConfig.databaseUrl`. |
| `user-service/src/database/database.module.ts` | Dedicated `DatabaseModule` providing/exporting `DatabaseService`. |
| `user-service/src/database/database.service.ts` | Creates the `pg` pool and Drizzle instance, runs the startup connectivity check, ends the pool on shutdown. |
| `user-service/src/database/schema.ts` | Drizzle schema entry re-exporting `schema/users.schema.ts`. |
| `user-service/src/database/schema/users.schema.ts` | `users` profile table definition. |
| `user-service/drizzle.config.ts` | Drizzle Kit configuration (`dialect: postgresql`, schema path, output dir, `dbCredentials.url` from `DATABASE_URL`). |
| `user-service/.env.example` | Shows the `DATABASE_URL` template for `user_db`. |
| `scripts/provision-user-db.sh` + `scripts/sql/provision-user-db.sql` | Idempotently create the dedicated `user_service` role and `user_db` database from `user-service/.env` without dropping data. |

## Database setup

- Dedicated role `user_service` owns `user_db`; `PUBLIC` access is revoked.
- Existing databases and volumes are untouched by the provisioning script.
- Connection settings are independent of every other service; no credentials are
  shared or placed in the root `.env`.

## Drizzle Kit

`drizzle.config.ts` points at `src/database/schema.ts` and outputs migrations to
`drizzle/`. The `drizzle-kit` CLI package is intentionally not installed (only
`drizzle-orm`, `pg`, and `@types/pg` were permitted); add `drizzle-kit` when
migrations/tables begin.

## Manual verification

```bash
# Provision role + database (idempotent, data-safe)
./scripts/provision-user-db.sh

# Verify database, owner and existing databases
docker compose exec -T postgres psql -U freshcart_admin -d postgres -tAc "SELECT datname FROM pg_database ORDER BY datname;"
docker compose exec -T postgres psql -U freshcart_admin -d postgres -tAc "SELECT d.datname, pg_get_userbyid(d.datdba) FROM pg_database d WHERE d.datname='user_db';"

# Start the service (loads user-service/.env DATABASE_URL); expect log "Database connection established"
cd user-service && bun run start:prod
curl -s http://localhost:4001/health

# Invalid credentials/URL must fail startup clearly
DATABASE_URL=postgresql://user_service:wrong@localhost:5433/user_db bun run start:prod
DATABASE_URL=not-a-url bun run start:prod

# Build
bun run build
```

## Current implementation status

- **Implemented:** `DATABASE_URL` validation and typed config, `DatabaseModule` /
  `DatabaseService` (pg pool + Drizzle, startup connectivity check, shutdown
  cleanup), Drizzle Kit config, idempotent provisioning script/SQL.
- **Verified:** format, lint, and production build pass.
- **Pending:** provisioning `user_db` and testing live connection / invalid
  connection failure (the provisioning script was blocked by auto mode during the
  task run).
- **Not implemented:** tables/schema, CRUD endpoints, migrations, authentication.
