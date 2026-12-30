# User Service Architecture

> **Status:** standalone NestJS application with centralized config, Drizzle/pg
> connection to `user_db`, validated DTOs, and unauthenticated profile CRUD at
> `/api/v1/users` plus `/health`. See `user-profile-api.md`.

## Responsibilities

The User Service is the eventual owner of **customer profile data**:

- display name and customer preferences;
- delivery addresses;
- any profile attributes tied to a customer identity.

It is **not** responsible for authentication or identity. Keycloak owns credentials,
login, sessions, token issuance and roles (`customer`, `admin`). The service never
stores passwords, issues tokens, or manages roles.

## Independent application structure

`user-service/` is a fully independent NestJS project:

- Its own `package.json`, `bun.lock`, `tsconfig.json`, `tsconfig.build.json`,
  `nest-cli.json`, `src/`, `dist/`, `.env` support and `.gitignore`.
- No Nx, no Turborepo, no package workspaces, no root `package.json`, no shared
  runtime packages, and no source imports from other FreshCart services.
- No nested `.git`; the root repository owns Git history.
- Other services and the repository root are untouched by changes here.

| File | Role |
|---|---|
| `src/main.ts` | Bootstrap: Express app via `NestFactory`, port from typed `ConfigService`, global prefix `api`, URI versioning default `1`, graceful shutdown hooks. |
| `src/telemetry/tracing.ts` | Manual OpenTelemetry tracing: SDK init, HTTP SERVER spans (W3C traceparent), `traceOperation` child spans, sanitized exception events. |
| `src/telemetry/tracing-shutdown.service.ts` | Flushes OpenTelemetry on graceful shutdown. |
| `src/common/correlation-id/correlation-id.middleware.ts` | Global `x-correlation-id` middleware (before guards); sets response header and ALS store. |
| `src/common/correlation-id/correlation-id.context.ts` | `AsyncLocalStorage` store + `getCorrelationId()` accessor. |
| `src/common/filters/global-exception.filter.ts` | Global `APP_FILTER`: standardized error JSON, generic 500 message, sanitized error log. |
| `src/app.module.ts` | Root module; `ConfigModule.forRoot`, LoggerModule, ThrottlerModule, feature modules, global guards/filter. |
| `src/config/env.validation.ts` | Pure TypeScript validation/normalization of `NODE_ENV`, `PORT`, `SERVICE_NAME`, `DATABASE_URL`, `KEYCLOAK_ISSUER`, `KEYCLOAK_AUDIENCE`, `LOG_LEVEL`. |
| `src/config/app.config.ts` | `registerAs('app')` typed `AppConfig` (`nodeEnv`, `port`, `serviceName`, `databaseUrl`, `keycloakIssuer`, `keycloakAudience`, `keycloakJwksUrl`, `logLevel`, throttling fields). |
| `src/config/swagger.config.ts` | Development-only Swagger UI (`/docs`) and OpenAPI JSON (`/docs-json`) with Bearer auth scheme. |
| `src/config/logger.config.ts` | Pino configuration: service field, ISO timestamps, correlation IDs, redaction, HTTP serializers, `LOG_LEVEL`. |
| `src/config/security.config.ts` | Helmet options (dev CSP relaxation) and `REQUEST_BODY_LIMIT` (10kb). |
| `src/auth/auth.module.ts` | Global JWT guard (`APP_GUARD`) and `JwtVerifierService`. |
| `src/auth/jwt-auth.guard.ts` | Bearer extraction, `@Public` bypass, 401 handling. |
| `src/auth/jwt-verifier.service.ts` | Cached remote JWKS verification (RS256, issuer, audience, expiry). |
| `src/auth/current-user.decorator.ts`, `authenticated-user.interface.ts`, `public.decorator.ts` | Typed authenticated user and route decorators. |
| `src/auth/role.enum.ts`, `roles.decorator.ts`, `roles.guard.ts` | RBAC: customer/admin roles, `@Roles()`, global `RolesGuard` (after JWT auth). |
| `src/database/database.module.ts` | Dedicated `DatabaseModule` providing `DatabaseService`. |
| `src/database/database.service.ts` | `pg` pool + Drizzle instance, startup connectivity check, pool shutdown. |
| `src/database/schema.ts` | Drizzle schema entry re-exporting `schema/users.schema.ts`. |
| `src/database/schema/users.schema.ts` | `users` table definition (`id`, `keycloak_id`, email, names, phone, timestamps). |
| `drizzle.config.ts` | Drizzle Kit config (dialect, schema path, output dir, `DATABASE_URL`). |
| `src/users/user.repository.ts` | `UserRepository` interface, `USER_REPOSITORY` token, pagination/update types. |
| `src/users/drizzle-user.repository.ts` | Drizzle implementation of the seven repository methods. |
| `src/users/users.service.ts` | Profile business rules (conflicts, not-found, immutable fields, pagination limits). |
| `src/users/users.controller.ts` | REST endpoints `/api/v1/users` (POST/GET/PATCH/DELETE, `ParseUUIDPipe`). |
| `src/users/dto/create-user.dto.ts` | Validated create-profile input (includes temporary client-supplied `keycloakId` for local dev). |
| `src/users/dto/update-user.dto.ts` | Validated update input (mutable fields only). |
| `src/users/dto/pagination.dto.ts` | Validated page/pageSize with explicit numeric conversion. |
| `src/users/users.module.ts` | Registers/exports the repository provider. |
| `src/health/health.module.ts` | Imports `TerminusModule` + `DatabaseModule`, provides the database health indicator. |
| `src/health/database-health.indicator.ts` | Terminus readiness indicator: `SELECT 1` with 2s timeout, sanitized failures. |
| `src/health/health.controller.ts` | `GET /health`, `/health/live` (no dependencies), `/health/ready` (DB check). |
| `src/health/health.controller.ts` | `GET /health`, version-neutral and excluded from the global prefix; reads `serviceName` from typed config. |
| `tsconfig.json` | Strict TypeScript (`strict: true`), decorators + metadata enabled, ESM (`nodenext`). |
| `.env.example` | Template for `NODE_ENV`, `PORT`, `SERVICE_NAME`; copy to `.env` locally (ignored by Git). |

## Current dependencies and their purpose

| Dependency | Type | Purpose |
|---|---|---|
| `@nestjs/common` | runtime | Nest decorators, controller/module infrastructure, versioning API. |
| `@nestjs/config` | runtime | Centralized, validated, cached configuration via `ConfigModule`/`ConfigService`. |
| `@nestjs/core` | runtime | `NestFactory`, application context and lifecycle. |
| `@nestjs/platform-express` | runtime | Express adapter for HTTP. |
| `drizzle-orm` | runtime | PostgreSQL ORM/query builder. |
| `pg` | runtime | PostgreSQL driver used by Drizzle's node-postgres adapter. |
| `reflect-metadata` | runtime | Decorator metadata required by Nest's DI. |
| `rxjs` | runtime | Reactive utilities used by Nest internals. |
| `@nestjs/cli` | dev | `nest build`, `nest start`, `--watch`. |
| `@nestjs/schematics` | dev | Schematic support used by the Nest CLI. |
| `typescript` | dev | Compiler used by `nest build` and type checking. |
| `@types/node`, `@types/express` | dev | Type definitions. |
| `oxlint`, `oxlint-tsgolint` | dev | Fast linting (`bun run lint`). |
| `prettier` | dev | Formatting (`bun run format`). |

Deliberately **not installed:** Jest, Vitest, Playwright, Supertest or any testing
package; Drizzle/PostgreSQL/Redis/Kafka clients; Swagger; authentication libraries.
No test files exist.

## Startup commands

Run inside `user-service/`:

| Command | Action |
|---|---|
| `bun install` | Install dependencies from `package.json` into local `node_modules/` and `bun.lock`. |
| `bun run dev` | `nest start --watch` — development with recompilation. |
| `bun run start` | `nest start` — compile and run once. |
| `bun run build` | `nest build` — TypeScript compile to `dist/`. |
| `bun run start:prod` | `bun dist/main.js` — run the compiled production build on Bun. |

**Bun + decorator metadata:** `start:prod` uses Bun as the runtime. This was verified
by running the compiled app and by checking that TypeScript's emitted
`design:paramtypes` metadata is readable under Bun (`Reflect.getMetadata` returned
the injected class), so Nest dependency injection behaves the same on Bun. Bun is
used as the package manager everywhere and as the production runtime; the Nest CLI
`dev`/`start`/`build` commands remain the standard Nest tooling.

## API versioning convention

- Global prefix: `/api`.
- URI-based versioning, default version `1`.
- Future business routes are therefore reachable at `/api/v1/<resource>`.
- A breaking change can later ship as `/api/v2/<resource>` without breaking existing
  frontend clients.
- The prefix and default version are configured in `src/main.ts`.

## Health endpoint

| | |
|---|---|
| Method / path | `GET /health` |
| Prefix | Excluded from `/api` (`setGlobalPrefix` `exclude`) |
| Versioning | `VERSION_NEUTRAL` — no `/v1` segment |
| Response | `{ "status": "ok", "service": "user-service", "timestamp": "<ISO-8601>" }` |

Health is infrastructure, not a business API: probes must keep working when the
customer API version changes, and it should never expose business data.

## Graceful shutdown

`app.enableShutdownHooks()` is enabled in `src/main.ts`. When the process receives
`SIGTERM`/`SIGINT`, Nest runs lifecycle hooks (`onModuleDestroy`, `onApplicationShutdown`,
etc.) so the service stops accepting new work, in-flight requests finish, and
resources such as a future database connection pool close cleanly instead of being
cut off mid-request.

## Planned integrations (not implemented)

| Integration | Plan | Current state |
|---|---|---|
| PostgreSQL + Drizzle ORM | Own `user_db` database and dedicated role for customer profiles; schema and migrations owned by this service. | Connection + `users` schema and initial migration generated; migration not applied. |
| Keycloak | Verify Keycloak-issued JWTs on protected endpoints; key profiles by the `sub` claim; realm roles `customer`/`admin` enforced in the service where business rules require. | Nothing configured; no guards or clients installed. |
| Kong | Route `/api/v1/users` (planned) through the gateway to this service's port 4001. | No route exists in `infrastructure/kong/kong.yml`. |

## Implementation status

**Implemented**

- Standalone NestJS 12 application (ESM, Express adapter) initialized with Bun and
  no nested Git repository.
- Strict TypeScript configuration; sample controller/service and test setup removed.
- Global `ConfigModule` (`@nestjs/config`) with caching and TypeScript validation of
  `NODE_ENV`, `PORT` (default `4001`), `SERVICE_NAME` (default `user-service`), and
  `DATABASE_URL`; invalid values fail startup. Typed `app` config consumed via
  `ConfigService`.
- Dedicated `DatabaseModule`/`DatabaseService` with `pg` pool and Drizzle instance;
  startup pings `user_db` and aborts on failure; pool closes on shutdown;
  `drizzle.config.ts` configured for future migrations.
- Global prefix `api` and URI versioning default `1`.
- Dedicated `HealthModule`/`HealthController` serving `GET /health`, excluded from
  prefix and versioning.
- Graceful shutdown hooks.
- `.env.example`, service `.gitignore`, `README.md`, and these architecture notes.
- Verified: `bun install`, `bun run build`, `bun run start:prod` on Bun, `GET /health`
  response, `PORT` override, invalid `PORT`/`NODE_ENV` startup failures, decorator
  metadata under Bun, lint and format check.

**Not implemented**

- Customer profile, address or preference endpoints.
- Authentication/JWT guards, tables/schema, CRUD endpoints, migrations, Kong route, Dockerfile.
- Any automated tests (none are to be created in this project).

## Manual verification

```bash
cd user-service

# Dependencies and compile checks
bun install
bun run format
bun run lint
bun run build

# Production start with Bun (default port 4001)
bun run start:prod
curl -s http://localhost:4001/health
# expect: {"status":"ok","service":"user-service","timestamp":"..."}

# Health is outside prefix/versioning, no business routes exist
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/api/v1/health   # 404
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/                 # 404

# Custom port
PORT=4100 bun run start
curl -s http://localhost:4100/health

# Invalid configuration fails startup (exit code 1)
PORT=abc bun run start:prod; echo "exit=$?"
NODE_ENV=staging bun run start:prod; echo "exit=$?"

# Confirm no test tooling or test files
grep -Ei 'jest|vitest|playwright|supertest' package.json || echo "no test dependencies"
find src -name '*spec*' -o -name '*.test.*'
```

See `docs/technologies/nestjs-config.md` for configuration architecture details.
