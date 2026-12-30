# User Service Dockerization

> **Status:** multi-stage Dockerfile built (`freshcart-user-service:local`, 387 MB),
> container running healthy via Compose, DB/JWKS/logging/shutdown verified.

## Docker build stages

Base image: `oven/bun:1.5.0-alpine` (pinned, matches local Bun 1.5.0, amd64 + arm64).

| Stage | Purpose | Key steps |
|---|---|---|
| `build` | Compile NestJS | Copy `package.json` + `bun.lock`; `bun install --frozen-lockfile`; copy `tsconfig*.json`, `nest-cli.json`, `src/`; `bun run build` → `dist/`. |
| `prod-deps` | Production dependencies only | Copy `package.json` + `bun.lock`; `bun install --frozen-lockfile --production` (no `@nestjs/cli`, no `drizzle-kit`). |
| `runtime` | Minimal final image | `oven/bun:1.5.0-alpine`; copy production `node_modules`, `dist/`, `package.json` as `bun:bun`; `USER bun` (uid 1000); `EXPOSE 4001`; `STOPSIGNAL SIGTERM`; healthcheck; `CMD ["bun","dist/main.js"]`. |

- `.dockerignore` excludes `node_modules/`, `dist/`, `.env*`, `drizzle/`,
  `drizzle.config.ts`, README, logs, coverage, `.git`.
- The image contains **no `.env`**, no secrets, no migrations directory and no
  automatic migration step at startup.
- Non-root runtime confirmed: `uid=1000(bun)`.
- Image size: **387 MB** (`docker images freshcart-user-service:local`). Production
  `node_modules` still includes `typescript` because `@nestjs/swagger` declares it as
  an optional peer; dev-only tools (`@nestjs/cli`, `drizzle-kit`) are absent.

## Container & networking (Compose)

Added `user-service` service in `docker-compose.yml`:

| Setting | Value |
|---|---|
| `container_name` | `freshcart-user-service` |
| Build | `context: ./user-service`, `dockerfile: Dockerfile` |
| Image | `freshcart-user-service:local` |
| Host port | `127.0.0.1:4001:4001` (loopback only) |
| Network | existing `freshcart` (`freshcart_network`) |
| Depends on | `postgres` healthy, `keycloak` healthy |
| Shutdown | `init: true`, `stop_grace_period: 10s`, `STOPSIGNAL SIGTERM` |
| Health check | `wget -q -O /dev/null http://127.0.0.1:${PORT:-4001}/health/ready` every 10s (readiness probe) |

### Runtime environment (injected, not baked in)

| Variable | Value in container |
|---|---|
| `NODE_ENV` | `production` (dev-only Swagger disabled in container) |
| `PORT` | `4001` |
| `SERVICE_NAME` | `user-service` |
| `DATABASE_URL` | `postgresql://${USER_DB_USER:-user_service}:${USER_DB_PASSWORD}@postgres:5432/user_db` (host port **5433** remains unchanged for local runs) |
| `KEYCLOAK_ISSUER` | `http://localhost:8081/realms/freshcart` (canonical issuer preserved) |
| `KEYCLOAK_AUDIENCE` | `user-service` |
| `KEYCLOAK_JWKS_URL` | `http://keycloak:8080/realms/freshcart/protocol/openid-connect/certs` (internal network JWKS) |
| `LOG_LEVEL` / `THROTTLE_LIMIT` / `THROTTLE_TTL_SECONDS` | `info` / `100` / `60` defaults, overridable via root `.env` |
| `TELEMETRY_ENABLED` | `false` by default; `true` enables OpenTelemetry console spans (development only) |

`USER_DB_USER` / `USER_DB_PASSWORD` placeholders were added to the root `.env` /
`.env.example` and are required by Compose interpolation; the password must match
the `user_service` role in `user_db`. Issuer and audience validation are never
disabled.

## Implementation files

| File | Role |
|---|---|
| `user-service/Dockerfile` | Three-stage build, non-root runtime, healthcheck, `bun dist/main.js` CMD. |
| `user-service/.dockerignore` | Keeps local env, build output, tests/docs and migrations out of the context. |
| `docker-compose.yml` | `user-service` service definition and runtime env injection. |
| `user-service/src/config/env.validation.ts`, `app.config.ts` | Optional `KEYCLOAK_JWKS_URL` (validated http(s) URL); defaults to `<issuer>/protocol/openid-connect/certs`. |
| `user-service/src/auth/jwt-verifier.service.ts` | JWKS resolver uses `keycloakJwksUrl`; `iss`/`aud` still validated against canonical issuer/audience. |
| `.env.example`, `.env` (root) | `USER_DB_USER`, `USER_DB_PASSWORD` placeholders for Compose. |

## Manual verification results (actual)

- **Build:** `docker compose build user-service` succeeded
  (`freshcart-user-service:local`, 387 MB); runtime user `uid=1000(bun)`; `/app`
  contains only `dist`, `node_modules`, `package.json`.
- **Start:** `docker compose up -d user-service` created `freshcart-user-service`
  on `127.0.0.1:4001->4001/tcp`, reached `healthy` via the Docker healthcheck.
- **PostgreSQL connectivity:** startup log
  `{"context":"DatabaseService","msg":"Database connection established"}` — connected
  through `postgres:5432`; host PostgreSQL still on `127.0.0.1:5433`.
- **Keycloak JWKS/network:** from inside the container,
  `wget http://keycloak:8080/realms/freshcart/protocol/openid-connect/certs` returned
  the realm's JWKS. Without/invalid bearer token: `401` standardized JSON with
  correlation ID (`Missing bearer token.` / `Invalid or expired access token.`).
- **JWT verification in the container:** temporary container run with a local JWKS
  issuer via `KEYCLOAK_ISSUER` + separate `KEYCLOAK_JWKS_URL` (proving the split
  works): valid RS256 token → guard passed (`404` profile missing); expired → `401`;
  wrong audience → `401`; JWKS fetched once. Live Keycloak-issued PKCE token check
  remains pending (audience-mapper script blocker from Step 19).
- **Structured logs & correlation:** request logs are JSON (`level`, ISO `time`,
  `service`, `correlationId`, `req`, `res`, `responseTime`, `msg`);
  `x-correlation-id: docker-trace-001` echoed in response header and logs; `401`
  and health logs carried matching IDs; response security headers present
  (`X-Content-Type-Options: nosniff`, etc.).
- **Graceful shutdown:** `docker compose stop user-service` exited 0 in <1 s;
  container state `exited`, `exitCode=143` (normal SIGTERM termination), no errors;
  restart → `healthy`.
- **Existing infrastructure:** postgres (5433), redis, kafka, kafka-ui, keycloak,
  kong all remained running/healthy on their existing ports.

## Notable notes

- No automatic database migration runs on container start (`CMD` only starts the Bun app).
- Kong routing to this service was added in Step 26 (`/api/v1/users` through
  `http://localhost:8000`); see `docs/technologies/kong.md`.
- Live Keycloak-token end-to-end verification still depends on running
  `./scripts/configure-keycloak-audience.sh`.
