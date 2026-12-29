# PostgreSQL in FreshCart AI

## Why FreshCart needs PostgreSQL

FreshCart AI is a set of independent microservices. Each one that must remember data
across requests needs a reliable, transactional relational store. PostgreSQL provides
that with ACID transactions, strong constraints, and a mature ecosystem (including
Drizzle ORM, which FreshCart will use later). A relational database fits grocery data —
products, carts, stock, orders, payments — where consistency matters.

## Which services will use it

Each backend service will own persistence only if it needs it. Planned ownership:

| Service | Planned data it would own |
|---|---|
| `user-service` | Customer profile records (identity itself stays in Keycloak) |
| `catalogue-service` | Products and categories |
| `cart-service` | Carts and cart items |
| `inventory-service` | Stock levels and reservations |
| `order-service` | Orders and order items |
| `payment-service` | Payment records |
| `notification-service` | Notification history, if persistence is required |
| `ai-service` | AI-specific stored data, if persistence is required |

These are plans, not implemented schemas. No service databases exist yet.

## How database ownership is separated

- FreshCart does **not** create a single shared application database.
- The current compose file creates only the local cluster superuser and the standard
  `postgres` maintenance database. No service database or schema is created yet.
- When a microservice is implemented, a database and a dedicated role with credentials
  limited to that database will be created for it. Its credentials live in that
  service's own configuration, not in a shared file.

## Why services must not access another service's database

Each microservice is an independent project with its own deployment, schema, and
migrations. If one service read or wrote another's tables:

- it would break when the owning service evolves its schema;
- business rules owned by that service would be bypassed;
- deployments would silently couple together.

Services exchange data only through explicitly defined APIs and events.

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | PostgreSQL 18.7 service, named volume, dedicated network, `pg_isready` health check, localhost-only port binding. |
| `.env.example` | Safe example values for the credentials the compose file reads. |
| `.env` (local only, untracked) | Real local credentials. Never commit this file. |

### Key configuration decisions

- Image `postgres:18.7`, pinned and multi-architecture (includes `linux/arm64`).
- Container name `freshcart-postgres`, matching the `freshcart-*` naming convention
  used by the other containers. The Compose service name remains `postgres`, so
  containers on `freshcart_network` still resolve this database as `postgres:5432`
  (for example Keycloak's `KC_DB_URL`).
- Port published as `127.0.0.1:5433:5432` — reachable from the host only over
  loopback. Host port 5433 is kept from the earlier conflict fix (it was chosen to
  avoid a second FreshCart checkout's PostgreSQL on 5432); inside `freshcart_network`
  other containers still reach this database as `postgres:5432`.
- Superuser/database from `.env`: user `freshcart_admin`, initial database `postgres`
  (the standard maintenance database, not an application database).
- Named volume `freshcart_postgres_data` mounted at `/var/lib/postgresql`, the data
  root used by PostgreSQL 18 images (version 17 and earlier used
  `/var/lib/postgresql/data`).
- Dedicated bridge network `freshcart_network`; services will connect as
  `postgres:5432` on it.
- Health check runs `pg_isready` against the configured user and database.

## Manual verification

```bash
# Start only PostgreSQL
docker compose up -d postgres

# Container running and health status
docker compose ps
docker inspect --format '{{.State.Health.Status}}' freshcart-postgres

# Connectivity
docker compose exec postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
docker compose exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT version();"

# Volume mount and data path
docker volume inspect freshcart_postgres_data
docker compose exec postgres printenv PGDATA
docker inspect --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}' freshcart-postgres

# Stop without deleting the volume
docker compose down
```

## Current implementation status

- PostgreSQL 18.7 container `freshcart-postgres` running and healthy on
  `127.0.0.1:5433`, verified manually: `pg_isready` accepting connections, server
  version `18.7`, timezone `Asia/Dubai`, superuser `freshcart_admin`, volume
  `freshcart_postgres_data`. Databases: `postgres`, `keycloak_db` (provisioned for
  Keycloak, see `keycloak.md`), `template0`, `template1`.
- Renamed from `freshcart-system-design-postgres` by recreating only this container;
  all existing data was preserved in `freshcart_postgres_data` and Keycloak's
  database connectivity stayed healthy.
- No business-service databases, schemas, or tables created.
- No microservice is connected to PostgreSQL yet.
