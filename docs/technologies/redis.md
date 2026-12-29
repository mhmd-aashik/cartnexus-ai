# Redis in FreshCart AI

## Redis responsibilities within FreshCart

Redis provides fast, low-latency access to data that is temporary, frequently read,
or acceptable to rebuild. It is **not** the system of record: PostgreSQL holds
durable transactional data, while Redis holds caches, session-like state, and short
-lived context. If a value exists only in Redis and cannot be regenerated, it is in
the wrong store.

## Planned service integrations

These integrations are planned only — none are implemented yet.

| Service | Planned use | Key namespace |
|---|---|---|
| `catalogue-service` | Cache product catalogue read results to reduce PostgreSQL load. | `catalogue:` |
| `cart-service` | Store active shopping carts keyed by customer/session. | `cart:` |
| `ai-service` | Hold temporary conversation context between AI requests. | `ai:` |
| Kong API Gateway (if required) | Distributed rate-limiting counters. | `gateway:` |

### Key namespace isolation

All services share one Redis instance. Each service must prefix every key with its
own namespace and must never read, modify, or delete another service's keys. Redis has
no per-key access control or schema boundary, so the namespace convention is what
keeps services independent.

## Configuration paths

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `redis` service: `redis:8.12.2-alpine`, localhost-only port `6379`, `requirepass` authentication, AOF persistence, named volume, health check, shared `freshcart` network. |
| `.env.example` | Example `REDIS_PASSWORD` alongside the PostgreSQL variables. |
| `.env` (local only, untracked) | Real local credentials. Never commit this file. |

The Redis container joins the existing `freshcart_network` and is reachable from
other FreshCart containers as `redis:6379`.

## Persistence configuration

- `--appendonly yes` enables append-only file logging.
- `--appendfsync everysec` flushes the AOF to disk about once per second — a balance
  between durability and performance suitable for local development.
- AOF files are stored under `/data/appendonlydir` (Redis 7+ layout) inside the
  container and mounted on the named volume `freshcart_redis_data` at `/data`.
- Data therefore survives container restarts and recreation. Removing the volume
  (`docker compose down -v`) erases Redis state.

## Security considerations

- Password authentication is enabled with `requirepass`, supplied through the
  untracked `.env` file; no password is hardcoded in the compose file.
- Port `6379` is published only as `127.0.0.1:6379`, so it is not exposed to the LAN.
- The health check authenticates via `REDISCLI_AUTH` so the password is not placed
  in `redis-cli` process arguments.
- Redis credentials are local-development credentials only and must be replaced
  with unique values in each developer's `.env`.

## What happens when Redis becomes unavailable

Redis is not the system of record, so the platform should degrade rather than lose
durable data. The planned behaviour per consumer (none implemented yet):

- `catalogue-service`: cache misses fall back to PostgreSQL; latency and database
  load increase.
- `cart-service`: cart reads/writes fail while Redis is down. The service must
  return a clear error rather than pretend the cart is empty.
- `ai-service`: temporary conversation context is lost; requests either start a new
  context or fail gracefully.
- Rate limiting at the gateway: depends on the rate-limit policy chosen when that is
  implemented.

## Manual verification

```bash
# Start only Redis
docker compose up -d redis

# Status and health
docker compose ps
docker inspect --format '{{.State.Health.Status}}' freshcart-redis

# Authentication: unauthenticated PING must be rejected
docker compose exec redis redis-cli PING

# Authenticated PING must return PONG
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli PING'

# Temporary key lifecycle
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli SET freshcart:verify:temp "hello" EX 60'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli GET freshcart:verify:temp'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli TTL freshcart:verify:temp'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli DEL freshcart:verify:temp'

# AOF configuration and volume
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli CONFIG GET appendonly'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli CONFIG GET appendfsync'
docker volume inspect freshcart_redis_data
```

## Current implementation status

- Redis 8.12.2 container configured, started, and manually verified locally.
- No service connects to Redis yet; no caching or key usage is implemented.
- PostgreSQL configuration left untouched in `docker-compose.yml`.
