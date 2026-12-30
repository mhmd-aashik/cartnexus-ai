# FreshCart AI — User Service

Independent NestJS microservice for FreshCart AI. It will eventually manage
customer profiles, delivery addresses and preferences. Authentication and identity
management remain Keycloak's responsibility; this service never stores passwords or
issues tokens.

## Responsibilities

- **Planned:** customer profile data (name, addresses, preferences) keyed by the
  Keycloak subject (`sub`) claim.
- **Not this service:** credentials, login, sessions, tokens, roles (Keycloak) and
  all other domains (catalogue, cart, inventory, orders, payments, notifications, AI).

No business endpoints are implemented yet. The only endpoint currently exposed is
the infrastructure health check.

## Independent application structure

This directory is a completely standalone NestJS application:

- Own `package.json`, `bun.lock`, `tsconfig.json`, `nest-cli.json` and build output
  (`dist/`); it does not use Nx, Turborepo, workspaces, or a root `package.json`.
- No shared runtime packages and no imports from another FreshCart service.
- No nested Git repository; Git history is owned by the FreshCart root repository.

```
user-service/
├── src/
│   ├── auth/
│   │   ├── auth.module.ts         # global JwtAuthGuard + RolesGuard (APP_GUARD)
│   │   ├── jwt-auth.guard.ts
│   │   ├── jwt-verifier.service.ts
│   │   ├── role.enum.ts           # customer | admin
│   │   ├── roles.decorator.ts     # @Roles()
│   │   ├── roles.guard.ts
│   │   ├── authenticated-user.interface.ts
│   │   ├── current-user.decorator.ts
│   │   └── public.decorator.ts
│   ├── telemetry/
│   │   ├── tracing.ts             # OTel SDK, HTTP span middleware, child span helper
│   │   └── tracing-shutdown.service.ts
│   ├── common/
│   │   ├── correlation-id/
│   │   │   ├── correlation-id.context.ts    # AsyncLocalStorage store + accessor
│   │   │   └── correlation-id.middleware.ts # x-correlation-id handling
│   │   └── filters/
│   │       └── global-exception.filter.ts   # APP_FILTER standardized errors
│   ├── config/
│   │   ├── app.config.ts          # typed 'app' config (registerAs)
│   │   ├── env.validation.ts      # env validation (incl. DATABASE_URL)
│   │   ├── logger.config.ts       # Pino config (level, redaction, correlation)
│   │   ├── security.config.ts     # Helmet options + request body limit
│   │   └── swagger.config.ts      # dev-only Swagger at /docs, /docs-json
│   ├── database/
│   │   ├── database.module.ts     # dedicated DatabaseModule
│   │   ├── database.service.ts    # pg pool + Drizzle, connectivity check
│   │   ├── schema.ts              # re-exports ./schema/users.schema.ts
│   │   └── schema/
│   │       └── users.schema.ts    # users table (customer profile)
│   ├── health/
│   │   ├── health.controller.ts   # GET /health, /health/live, /health/ready
│   │   ├── database-health.indicator.ts # Terminus SELECT 1 readiness check (2s timeout)
│   │   └── health.module.ts
│   ├── users/
│   │   ├── dto/
│   │   │   ├── create-user.dto.ts
│   │   │   ├── update-user.dto.ts
│   │   │   └── pagination.dto.ts
│   │   ├── users.module.ts        # registers controller, service, repository
│   │   ├── users.controller.ts    # REST endpoints (/api/v1/users)
│   │   ├── user.repository.ts     # interface, token, pagination/update types
│   │   ├── drizzle-user.repository.ts
│   │   └── users.service.ts       # profile business rules
│   ├── app.module.ts              # ConfigModule.forRoot + DatabaseModule + UsersModule
│   └── main.ts                    # bootstrap: prefix, versioning, shutdown hooks
├── drizzle/                       # generated SQL migrations (0000_init.sql)
├── drizzle.config.ts              # Drizzle Kit config (migrations)
├── .env.example
├── .gitignore
├── nest-cli.json
├── package.json
├── tsconfig.json
└── tsconfig.build.json
```

## Current dependencies

| Package | Purpose |
|---|---|
| `@nestjs/common` | Nest decorators and core APIs (`Module`, `Controller`, versioning, lifecycle). |
| `@nestjs/config` | Centralized, validated and cached environment configuration (`ConfigModule`, `ConfigService`). |
| `@nestjs/core` | Application bootstrap (`NestFactory`) and runtime. |
| `@nestjs/platform-express` | Express HTTP adapter used by Nest. |
| `@nestjs/swagger` | Dev-only OpenAPI document generation and Swagger UI (`/docs`, `/docs-json`). |
| `@nestjs/terminus` | Health check framework for `/health/live` and `/health/ready` probes. |
| `@nestjs/throttler` | Global in-memory per-IP rate limiting (`ThrottlerModule`, `ThrottlerGuard`). |
| `@opentelemetry/api`, `@opentelemetry/sdk-node`, `@opentelemetry/sdk-trace-node`, `@opentelemetry/resources` | Manual OpenTelemetry tracing, span context propagation and console span export. |
| `class-transformer` | Converts plain request payloads/queries to typed DTO instances (explicit numeric conversion for pagination). |
| `class-validator` | Declarative validation rules on DTO classes, enforced by the global `ValidationPipe`. |
| `drizzle-orm` | Type-safe PostgreSQL ORM/query builder; creates the Drizzle instance. |
| `helmet` | HTTP security headers (CSP, HSTS, nosniff, frameguard, removes X-Powered-By). |
| `jose` | Verifies Keycloak RS256 JWTs against the cached remote JWKS. |
| `nestjs-pino` | NestJS integration for Pino (LoggerModule, Nest logger replacement). |
| `pg` | PostgreSQL driver whose pool Drizzle's node-postgres adapter uses. |
| `pino` | Structured JSON logger (levels, redaction, mixin, ISO timestamps). |
| `pino-http` | HTTP request logging (method, sanitized path, status, response time). |
| `reflect-metadata` | Required by Nest's decorator metadata / dependency injection. |
| `rxjs` | Observable utilities used internally by Nest. |

Dev/build tooling: `@nestjs/cli` (build/start), `@nestjs/schematics` (CLI code
generation), `typescript` (compilation), `@types/node`, `@types/express`,
`drizzle-kit` (SQL migrations), `oxlint` + `oxlint-tsgolint` (linting), `prettier`
(formatting).

No testing frameworks or test files are installed.

## Commands

Run from `user-service/`:

```bash
bun install          # install dependencies
bun run dev          # development: nest start --watch (recompiles on change)
bun run start        # start once without watch
bun run build        # TypeScript compilation to dist/ via nest build
bun run start:prod   # production start: bun dist/main.js
bun run lint         # oxlint --type-aware src/
bun run format       # prettier --write "src/**/*.ts"
```

`start:prod` runs the compiled output with **Bun**. Verification confirmed Bun
1.5 executes the compiled decorator metadata correctly (`design:paramtypes`
present), so Nest dependency injection works on the Bun runtime.

## Configuration

Configuration is centralized through `@nestjs/config` (`ConfigModule.forRoot` is
global and cached) and validated at startup by TypeScript code — no validation
libraries. Application code reads it through typed `ConfigService`, not `process.env`.

| Variable | Default | Validation |
|---|---|---|
| `NODE_ENV` | `development` | must be `development`, `production`, or `test` |
| `PORT` | `4001` | integer `1`–`65535` |
| `SERVICE_NAME` | `user-service` | non-empty string; returned by `GET /health` |
| `DATABASE_URL` | required | `postgresql://` URL with host and database name (this service's `user_db` on `localhost:5433`) |
| `KEYCLOAK_ISSUER` | required | `http(s)` URL; expected token `iss` and base for JWKS (`http://localhost:8081/realms/freshcart`) |
| `KEYCLOAK_AUDIENCE` | required | non-empty string; expected token `aud` (`user-service`) |
| `KEYCLOAK_JWKS_URL` | optional | `http(s)` URL; defaults to `<KEYCLOAK_ISSUER>/protocol/openid-connect/certs` (Docker uses the internal `http://keycloak:8080/...` URL) |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `THROTTLE_LIMIT` | `100` | positive integer (requests per window per IP) |
| `THROTTLE_TTL_SECONDS` | `60` | positive integer (window length in seconds) |
| `TELEMETRY_ENABLED` | `false` | `true` or `false`; enables OpenTelemetry spans via `ConsoleSpanExporter` (development) |

- Invalid values throw during bootstrap and the process exits non-zero before
  listening.
- Copy `.env.example` to `.env` for local overrides. `.env` files are excluded from
  Git by both the root and the service `.gitignore`; `.env.example` is the template.
- TypeScript strict mode is enabled in `tsconfig.json` (`"strict": true`).
- See `docs/technologies/nestjs-config.md` for the full configuration architecture.

## API conventions

- Global prefix: `api`.
- URI versioning with default version `1` → business routes will be served under
  `/api/v1/...` (a future breaking API can move to `/api/v2/...`).
- Health endpoint: `GET /health`, deliberately excluded from both the global prefix
  and API versioning so it stays stable for probes.

Response:

```json
{
  "status": "ok",
  "service": "user-service",
  "timestamp": "2026-12-29T20:24:02.907Z"
}
```

## Planned integrations (not implemented)

- **PostgreSQL + Drizzle ORM (connection implemented):** the service connects to its
  own `user_db` database through `DatabaseModule`/`DatabaseService` using
  `DATABASE_URL`; the `users` schema and initial migration are generated but not
  applied, and no CRUD endpoints exist yet. See
  `docs/technologies/user-service-postgresql.md` and
  `docs/architecture/user-database-schema.md`.
- **Keycloak:** the service will verify Keycloak-issued JWTs and use the subject
  claim to key profiles. No auth code, guards, or Keycloak client exists yet.
- **Kong:** a route such as `/api/v1/users` → `user-service:4001` will be added to
  `infrastructure/kong/kong.yml` when endpoints exist. No route is configured.

## Manual verification

```bash
# From user-service/
bun install
bun run build
bun run start:prod

# In another terminal
curl -s http://localhost:4001/health
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/api/v1/health   # 404
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/                 # 404

# Invalid configuration must fail startup (exit code 1)
PORT=abc bun run start:prod; echo "exit=$?"           # Invalid PORT ...
NODE_ENV=staging bun run start:prod; echo "exit=$?"   # Invalid NODE_ENV ...
```

See `docs/architecture/user-service.md` and `docs/technologies/nestjs-config.md`
for the architecture and configuration notes.
