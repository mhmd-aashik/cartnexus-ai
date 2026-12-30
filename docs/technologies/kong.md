# Kong API Gateway in FreshCart AI

> **Status:** Kong Gateway (DB-less) routes `/api/v1/users` to the User Service.
> Global CORS, 60/min rate limiting and `x-correlation-id` propagation are active and
> verified. Other microservice routes are still planned.

## Responsibilities in FreshCart AI

- **Single entry point** — clients call `http://localhost:8000` instead of each
  service's port.
- **Routing** — `/api/v1/users` and subpaths are forwarded to `user-service:4001`
  with `strip_path: false` so the service receives the full `/api/v1/users...` path.
- **CORS** — only the two approved localhost frontend origins are allowed.
- **Rate limiting** — Kong's open-source rate-limiting plugin caps traffic per IP
  (60 requests/minute, in-memory local policy).
- **Correlation IDs** — Kong's `correlation-id` plugin keeps valid
  `x-correlation-id` headers or generates a UUID, forwards them upstream, and echoes
  the response header.
- **Header forwarding** — `Authorization` (and normal headers) are proxied through;
  authentication/RBAC remain enforced by the User Service (JWT + Roles guards).
- **Internal endpoints stay private** — there is no route for `/health`,
  `/health/live`, `/health/ready`, or `/docs`; through Kong they return `404`.

## Architecture

```mermaid
flowchart LR
  customer["customer-app<br/>localhost:3000"] -->|"http://localhost:8000"| kong
  admin["admin-app<br/>localhost:3001"] -->|"http://localhost:8000"| kong
  kong["Kong 3.9.5 (DB-less)<br/>proxy :8000 · admin :8001 loopback"]
  kong -->|"/api/v1/users* · strip_path false"| us["freshcart-user-service :4001"]
  us -->|"JWT + RBAC"| us
  us -->|"JWKS"| kc["Keycloak freshcart"]
  us --> db[(user_db)]
  kong -.->|"planned later"| others["catalogue/cart/... :4002-4008"]
```

## Routing table

| Service | Kong path | Upstream | Status |
|---|---|---|---|
| `user-service` | `/api/v1/users` (and subpaths) | `http://user-service:4001` (`strip_path: false`) | **Implemented** |
| `catalogue-service` | `/api/v1/catalogue` | `catalogue-service:4002` | Planned |
| `cart-service` | `/api/v1/cart` | `cart-service:4003` | Planned |
| `inventory-service` | `/api/v1/inventory` | `inventory-service:4004` | Planned |
| `order-service` | `/api/v1/orders` | `order-service:4005` | Planned |
| `payment-service` | `/api/v1/payments` | `payment-service:4006` | Planned |
| `notification-service` | `/api/v1/notifications` | `notification-service:4007` | Planned |
| `ai-service` | `/api/v1/ai` | `ai-service:4008` | Planned |

`user-service` is a Docker Compose service on the shared `freshcart` network, so
Kong resolves `user-service:4001` without publishing an extra host port.

## API versioning

Same convention: `/api/v1/...`; breaking changes move to `/api/v2/...`. The current
route path intentionally preserves the version segment upstream (`strip_path: false`).

## Plugins (all open-source)

### CORS

Global `cors` plugin with explicit origins only (no wildcard):
`http://localhost:3000`, `http://localhost:3001`; methods
`GET/POST/PUT/PATCH/DELETE/OPTIONS`; headers `Accept, Authorization, Content-Type`;
`credentials: false`, `max_age: 3600`, `preflight_continue: false`.

### Rate limiting

Global `rate-limiting` plugin: `minute: 60`, `policy: local`, `limit_by: ip`,
`fault_tolerant: true`, `hide_client_headers: false`.

- Limit is configured in `infrastructure/kong/kong.yml` (Kong 3.9.5 DB-less rejects
  env interpolation for numeric plugin fields); edit `minute` and reload Kong.
- Exceeding the limit returns HTTP `429` with Kong's body
  `{"message":"API rate limit exceeded","request_id":"..."}` and
  `RateLimit-Limit`/`RateLimit-Remaining` headers.
- The User Service also has its own Nest throttler (100/min per IP) as defense in
  depth; Kong's 60/min limit triggers first for gateway traffic.

### Correlation ID

Global `correlation-id` plugin: `header_name: x-correlation-id`, `generator: uuid`,
`echo_downstream: true`.

- A non-empty incoming `x-correlation-id` is preserved and forwarded to the service;
  when missing, Kong generates a UUID and sets it on the upstream request.
- The response carries `X-Correlation-Id`; the User Service validates the header,
  stores it in AsyncLocalStorage and logs it with Pino, so Kong and service logs share
  the same ID.
- Note: Kong's plugin accepts any non-empty incoming value; the User Service replaces
  unsafe values (spaces/oversized etc.) for its own context, so in that edge case the
  service log ID differs from the raw echoed header.

## Addresses

| Endpoint | Address | Exposure |
|---|---|---|
| Proxy (API traffic) | `http://localhost:8000` | localhost only |
| Admin API | `http://localhost:8001` | localhost only — never public |

## Keycloak / Authorization

Kong currently only forwards `Authorization: Bearer <token>`; it does not validate
JWTs itself. The User Service verifies the Keycloak JWT (RS256, issuer, audience,
expiry, cached JWKS) and enforces customer/admin RBAC. `/health` and Swagger are not
routed through Kong.

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `kong` service: `kong:3.9.5`, DB-less, config mounted read-only, ports `127.0.0.1:8000/8001`, `kong health` check, `freshcart` network. |
| `infrastructure/kong/kong.yml` | Declarative config: `user-service` upstream/route, global `cors`, `rate-limiting` (60/min), `correlation-id` plugins. |

### Key configuration decisions

- **Route:** `paths: [/api/v1/users]`, `strip_path: false`.
- **Rate limit:** 60 requests per minute per client IP, local in-memory policy.
- **Correlation:** header `x-correlation-id`, UUID generator, echoed downstream.
- **Kong version:** `kong:3.9.5` pinned open-source image (arm64 supported).
- **Health check:** `kong health`; **logging:** access/error to stdout/stderr, `info`.

## Adding a new microservice route later

1. Ensure the service exists on `freshcart` network.
2. Add an entry under `services:` in `infrastructure/kong/kong.yml` (see the
   `user-service` block; keep `strip_path: false` for `/api/v1/...` paths).
3. Validate before reloading:
   `docker run --rm -e KONG_DATABASE=off --entrypoint kong -v "$PWD/infrastructure/kong/kong.yml:/tmp/kong.yml:ro" kong:3.9.5 config parse /tmp/kong.yml`
4. Restart `kong` and confirm via `curl -s http://localhost:8001/services`.

## Manual verification results (actual)

- **Config validation & load:** `kong config parse` → `parse successful`;
  `docker compose restart kong` → healthy; Admin API showed
  service `user-service` (`host=user-service`, `port=4001`), route `user-service-v1`
  (`paths=['/api/v1/users']`, `strip_path=false`), plugins `cors` (3000/3001),
  `rate-limiting` (`60`, `local`), `correlation-id` (`x-correlation-id`, `uuid`,
  `echo_downstream=true`).
- **Proxy reach:** `GET http://localhost:8000/api/v1/users/<uuid>` without a token →
  `401` JSON from User Service (`Missing bearer token.`) with `X-Correlation-Id`;
  Helmet headers passed through.
- **Unknown/internal routes:** `/health` → `404`, `/docs` → `404`,
  `/api/v1/unknown` → `404` via Kong.
- **CORS preflight:** `OPTIONS /api/v1/users` with
  `Origin: http://localhost:3000` → `200` with
  `Access-Control-Allow-Origin: http://localhost:3000`, allowed headers
  `Accept,Authorization,Content-Type`, allowed methods
  `GET,POST,PUT,PATCH,DELETE,OPTIONS`. `Origin: http://evil.example` → no
  `Access-Control-Allow-Origin`.
- **Authenticated through Kong** (tokens signed with a temporary local JWKS override
  pointing the User Service at test keys while keeping the canonical issuer/audience
  claims; service restored to Keycloak JWKS afterwards):
  unauth `401`; customer create own `201`; get own `200`; customer B create `201`;
  customer A get B `403`; customer A admin-list `403`; admin list `200` `total: 2`;
  admin get `200`; admin patch `200`; admin deletes `204`; final list `total: 0`.
- **Correlation IDs:** incoming `x-correlation-id: kong-trace-001` preserved in
  response header and present in User Service Pino logs (`correlationId:
  kong-trace-001`); headerless request received Kong-generated UUID
  `31fceab8-…`, echoed in response and matched in service logs.
- **Rate limiting:** burst of 90 requests through Kong → 48 × `401`, then 42 × `429`;
  first 429 had `RateLimit-Limit: 60`, `RateLimit-Remaining: 0`,
  `X-Correlation-Id: rl-kong-48`, body `{"message":"API rate limit exceeded", ...}`.
- **Infrastructure:** postgres, redis, kafka, kafka-ui, keycloak, kong and
  user-service all running/healthy.

## DB-less mode limitations

- Whole-config reloads: changes edit `kong.yml` and restart Kong; Admin API writes are
  not persisted.
- Local in-memory rate-limit counters are per node and reset on restart; no Redis
  policy yet.
- No Kong-side JWT verification/authorization plugins yet (handled in User Service).
- No schema migrations; config format may need review on Kong upgrades.

## Current implementation status

- **Implemented:** DB-less Kong 3.9.5 OSS, `user-service` service/route
  (`/api/v1/users`, `strip_path: false`), global CORS, global rate-limiting (60/min
  local), global correlation-id plugin, localhost-only proxy/admin, `kong health`.
- **Verified:** see manual verification results above.
- **Not implemented:** routes for other services, Kong JWT/RBAC plugins, Redis-backed
  distributed rate limiting, Kong Manager/TLS.
