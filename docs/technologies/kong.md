# Kong API Gateway in FreshCart AI

> **Status:** Kong Gateway (DB-less) is running with CORS and rate-limiting plugins
> loaded. No routes exist yet because no microservices exist yet; every proxy request
> therefore returns 404 by design.

## Kong's responsibilities in FreshCart AI

Kong sits at the edge between the two Next.js apps and the eight independent NestJS
services:

- **Single entry point** — clients call one base URL (`http://localhost:8000`)
  instead of knowing each service's host and port.
- **CORS** — browser origins are allowed or rejected in one place.
- **Rate limiting** — floods and runaway clients are throttled before they reach a
  backend.
- **Future authentication enforcement** — once implemented, Kong will validate
  Keycloak-issued JWTs before forwarding requests.
- **Planned routing** — URL prefixes will be mapped to the owning service.
- **Logging** — proxy/admin access and error logs are written to container output for
  `docker compose logs kong`.

Kong does **not** contain business logic and does **not** replace service-level
authorization: a route match only proves the request reached the right upstream, not
that the caller is allowed to perform the action.

## Architecture

```mermaid
flowchart LR
  subgraph clients["Local browsers"]
    customer["customer-app<br/>localhost:3000"]
    admin["admin-app<br/>localhost:3001"]
  end

  customer -->|"http://localhost:8000"| kong
  admin -->|"http://localhost:8000"| kong

  kong["Kong Gateway 3.9.5 (DB-less)<br/>proxy :8000 · admin :8001<br/>both bound to 127.0.0.1"]

  kong -.->|"planned /api/v1/users"| user["user-service :4001"]
  kong -.->|"planned /api/v1/catalogue"| catalogue["catalogue-service :4002"]
  kong -.->|"planned /api/v1/cart"| cart["cart-service :4003"]
  kong -.->|"planned /api/v1/inventory"| inventory["inventory-service :4004"]
  kong -.->|"planned /api/v1/orders"| order["order-service :4005"]
  kong -.->|"planned /api/v1/payments"| payment["payment-service :4006"]
  kong -.->|"planned /api/v1/notifications"| notification["notification-service :4007"]
  kong -.->|"planned /api/v1/ai"| ai["ai-service :4008"]

  kong -.->|"planned JWT verification"| keycloak["Keycloak<br/>localhost:8081"]

  note["Solid arrow: implemented relay target (none yet).<br/>Dashed arrows: planned."]
```

## Planned service routing table

No services, routes, or backend containers exist yet. The planned convention is one
loopback-safe host port per service, `4001`–`4008`, reachable only on
`freshcart_network`:

| Service | Planned service port | Planned Kong path prefix | Planned upstream |
|---|---|---|---|
| `user-service` | 4001 | `/api/v1/users` | `user-service:4001` |
| `catalogue-service` | 4002 | `/api/v1/catalogue` | `catalogue-service:4002` |
| `cart-service` | 4003 | `/api/v1/cart` | `cart-service:4003` |
| `inventory-service` | 4004 | `/api/v1/inventory` | `inventory-service:4004` |
| `order-service` | 4005 | `/api/v1/orders` | `order-service:4005` |
| `payment-service` | 4006 | `/api/v1/payments` | `payment-service:4006` |
| `notification-service` | 4007 | `/api/v1/notifications` | `notification-service:4007` |
| `ai-service` | 4008 | `/api/v1/ai` | `ai-service:4008` |

These routes are **not** configured in `kong.yml`; adding a route to a
non-existent upstream would produce 502/503 errors and hide configuration mistakes.

## API versioning strategy

- The version lives in the URL path: `/api/v1/<resource>`.
- Clients (frontends, other services) address resources through Kong using this
  prefix, never through a service port directly.
- A breaking change is introduced as a new prefix (`/api/v2/...`) routed to the new
  contract, while `/api/v1/...` stays available until clients migrate.
- Non-breaking additions stay within the same version.
- Versioning is a client-facing contract; the service's internal port numbers
  (`4001`–`4008`) are deployment details and carry no version.

## Rate-limiting configuration

- Plugin: open-source `rate-limiting` from Kong, applied globally (no specific route
  yet, so it covers every future route).
- Policy: `local` — counters live in Kong's memory, appropriate for one gateway node.
- Key: client IP (`limit_by: ip`); all local traffic arrives from `127.0.0.1`, so it
  shares one budget.
- Limit: `minute: 300` (300 requests per minute per IP) — a generous local
  development default.
- `fault_tolerant: true`, `hide_client_headers: false` so `RateLimit-*` response
  headers are visible for debugging.
- **Configurability:** the values live only in `infrastructure/kong/kong.yml`. Change
  `minute` there and restart Kong (`docker compose restart kong`). Kong 3.9.5's
  declarative parser rejects `$(ENV)` and vault expressions for numeric plugin
  fields, so an environment-variable override is not practical in DB-less mode.

## CORS configuration

Global open-source `cors` plugin with explicit origins:

- Allowed origins: `http://localhost:3000` (customer app) and
  `http://localhost:3001` (admin app). No wildcard origin is used.
- Allowed methods: `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
- Allowed request headers: `Accept, Authorization, Content-Type`.
- `credentials: false` (PKCE public clients use bearer tokens, not cookies),
  `max_age: 3600`, `preflight_continue: false`.
- These origins must stay aligned with Keycloak client settings and be re-reviewed
  when frontend authentication is implemented.

## Future Keycloak authentication integration

Planned, not configured:

- A Kong plugin (for example the open-source JWT/OIDC validation capability) will
  verify Keycloak access tokens on protected routes using Keycloak's JWKS.
- Role checks will distinguish the `customer` and `admin` realm roles, e.g. only
  `admin` may reach admin-facing routes and only `customer` may call cart/order
  routes intended for shoppers.
- Kong will forward the verified `sub` and roles to services (or services will
  re-validate the JWT against Keycloak's JWKS) — choice deferred to the auth task.
- The Admin API must remain unreachable to frontends regardless of authentication.

## Proxy and Admin API addresses

| Endpoint | Address | Exposure |
|---|---|---|
| Proxy (API traffic) | `http://localhost:8000` | localhost only |
| Admin API | `http://localhost:8001` | localhost only — never public |

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `kong` service: `kong:3.9.5`, `KONG_DATABASE=off`, declarative config mount, proxy 8000 / admin 8001 on loopback, logging envs, `kong health` health check, `freshcart` network. |
| `infrastructure/kong/kong.yml` | Declarative config: `_format_version: "3.0"`, empty services/routes, global CORS and rate-limiting plugins. |
| `docs/technologies/kong.md` | This document. |

### Key configuration decisions

- **Image:** official open-source `kong:3.9.5` (latest OSS release), pinned,
  supports `linux/arm64`. No enterprise plugins or images.
- **DB-less:** `KONG_DATABASE=off`, config file mounted read-only at
  `/kong/declarative/kong.yml`.
- **Listeners:** `KONG_PROXY_LISTEN=0.0.0.0:8000`,
  `KONG_ADMIN_LISTEN=0.0.0.0:8001` inside the container; published as
  `127.0.0.1:8000:8000` and `127.0.0.1:8001:8001`.
- **Logging:** proxy and admin access logs to `/dev/stdout`, error logs to
  `/dev/stderr`, `KONG_LOG_LEVEL=info`.
- **Health check:** `kong health` (Kong's own CLI probe).
- **Network:** joined existing `freshcart_network`.

## How to add a new microservice route later

1. Confirm the service container is running and reachable on `freshcart_network`.
2. Add the service and route to `infrastructure/kong/kong.yml`, for example:

   ```yaml
   services:
     - name: user-service
       url: http://user-service:4001
       routes:
         - name: user-service-v1
           paths:
             - /api/v1/users
           strip_path: true
   ```

3. Validate the file: `docker compose exec kong kong config parse /kong/declarative/kong.yml`
   (or run a throwaway `kong config parse` container).
4. Reload Kong: `docker compose restart kong` (or `docker exec freshcart-kong kong reload`).
5. Verify: `curl -s http://localhost:8001/config` shows the service/route, and
   `curl -i http://localhost:8000/api/v1/users/...` reaches the upstream.

Remove `services: []` / `routes: []` placeholders when the first real entries are added.

## Manual verification

```bash
# Validate the declarative configuration
docker compose exec kong kong config parse /kong/declarative/kong.yml

# Start only Kong
docker compose up -d kong
docker compose ps kong
docker inspect --format '{{.State.Health.Status}}' freshcart-kong

# Admin API responds and shows loaded configuration/plugins
curl -s http://localhost:8001/status | python3 -m json.tool
curl -s http://localhost:8001/config | python3 -m json.tool
curl -s http://localhost:8001/plugins | python3 -m json.tool

# Proxy responds: 404 is expected until a route exists
curl -i http://localhost:8000/

# Other infrastructure unaffected
docker inspect --format '{{.Name}} {{.State.Status}} {{.State.Health.Status}}' \
  freshcart-system-design-postgres freshcart-redis freshcart-kafka freshcart-kafka-ui 2>/dev/null || true
```

## DB-less mode limitations

- **Whole-config reloads:** entities cannot be created or edited through the Admin
  API; every change edits `kong.yml` and reloads the full configuration.
- **No Admin API writes:** admin endpoints are effectively read-only for persistent
  changes — changes vanish on restart or are rejected.
- **No Kong database:** no persistence of Admin API state, no Kong Manager/UI
  entities, and no consumer credentials stored in Kong.
- **Single-file ownership:** large teams editing one YAML can merge-conflict;
  splitting into multiple declarative files is not automatic here.
- **Local rate limiting only:** `local` counters are per-node and reset on restart;
  multi-node setups would need a shared policy (`redis`) and its credentials.
- **No free-form secret references for plugin numbers:** as noted, rate limits
  cannot be injected via environment variables in this file.
- **No schema migrations:** plugin/entity upgrades may require manual review of the
  declarative format when upgrading Kong versions.

## Current implementation status

- **Implemented:** Kong 3.9.5 OSS in DB-less mode, declarative file mounted read-only,
  proxy `127.0.0.1:8000`, Admin API `127.0.0.1:8001`, `kong health` health check,
  `info` logging to container output, global CORS plugin for the two localhost
  frontends, global open-source rate-limiting plugin (300/min per IP, `local`).
- **Verified:** `kong config parse` returned `parse successful`; container reached
  `healthy`; Admin API `/status`, `/config` and `/plugins` responded and showed the
  two plugins (CORS origins `localhost:3000`/`:3001`; rate limiting `minute: 300`,
  `policy: local`, `limit_by: ip`); proxy `GET /` returned Kong's
  `404 no Route matched with those values`; existing containers unaffected.
- **Not verified (no upstream exists):** end-to-end routing, CORS headers and rate
  limiting behaviour cannot be exercised without a matching upstream route and are
  not claimed as working.
- **Not implemented:** any route or service, Keycloak JWT integration, Kong Manager,
  TLS termination, Kong database mode, custom plugins.
