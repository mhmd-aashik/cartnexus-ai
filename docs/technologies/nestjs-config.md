# NestJS Config in FreshCart AI

> **Status:** implemented and manually verified in `user-service` only. No other
> microservice is initialized or configured.

## Why this module exists

Each FreshCart microservice is an independent application with its own deployment
lifecycle and environment. The User Service therefore owns its configuration:
it has its own `.env` for local development and its own defaults, and it does not
read a shared root configuration file. Sharing configuration across services would
couple deployments — a change for one service could silently affect another.

Centralizing configuration in `ConfigModule` instead of scattering `process.env`
reads gives one validated, typed, cached source of truth for the whole service.

## Configuration architecture

- **`ConfigModule.forRoot()`** is imported once in `AppModule` with:
  - `isGlobal: true` — `ConfigService` can be injected anywhere without re-importing;
  - `cache: true` — values are processed once and cached instead of re-read on every
    `get()`;
  - `validate: validateEnv` — every supported variable is checked during startup;
  - `load: [appConfig]` — registers the typed `app` configuration namespace.
- **`env.validation.ts`** contains the pure TypeScript validator (`validateEnv`).
  It accepts a raw env object and returns a normalized, typed object, throwing on
  any invalid value.
- **`app.config.ts`** uses `registerAs('app', …)` to build a typed `AppConfig`
  (`nodeEnv`, `port`, `serviceName`) under the `app` namespace.
- **Consumers** inject `ConfigService` with a typed generic:
  - `main.ts` reads `app.port` for `app.listen(...)`;
  - `HealthController` reads `app.serviceName` for the `service` field of `/health`.
  No `process.env` access remains in application code outside the config files.

## Environment validation flow

```mermaid
flowchart TD
  A["Process environment<br/>+ user-service/.env (loaded by ConfigModule)"] --> B["ConfigModule.forRoot({ validate, load, cache, isGlobal })"]
  B --> C["validateEnv(raw)"]
  C -->|invalid value| D["throw Error → bootstrap rejects<br/>process exits non-zero, no port opened"]
  C -->|valid| E["Normalized EnvironmentVariables<br/>NODE_ENV, PORT (number), SERVICE_NAME"]
  E --> F["app.config.ts registerAs('app')<br/>→ AppConfig"]
  F --> G["ConfigService (cached, global)"]
  G --> H["main.ts: app.listen(port)"]
  G --> I["HealthController: GET /health service field"]
```

1. `ConfigModule.forRoot()` loads values from the process environment and (for local
   development) `user-service/.env`. Process environment values take precedence over
   the `.env` file.
2. `validateEnv` runs before `app.config.ts`'s factory and before any module starts.
3. Each variable is validated and normalized:
   - `PORT`: only digits, parsed to a number, must be an integer `1`–`65535`;
     rejects `abc`, `12.5`, `0`, `70000`, empty strings.
   - `NODE_ENV`: must be exactly `development`, `production`, or `test`.
   - `SERVICE_NAME`: must be a non-empty string.
4. Unset variables fall back to defaults (`development`, `4001`, `user-service`).
5. A validation error is thrown synchronously inside `NestFactory.create(...)`, so
   the process exits with a non-zero code during startup. The service never starts
   listening with an invalid configuration.

## Configuration files

| Path | Role |
|---|---|
| `user-service/src/config/env.validation.ts` | Pure validation and normalization of `NODE_ENV`, `PORT`, `SERVICE_NAME`. |
| `user-service/src/config/app.config.ts` | `registerAs('app')` factory producing the typed `AppConfig`. |
| `user-service/src/app.module.ts` | `ConfigModule.forRoot` wiring (`isGlobal`, `cache`, `validate`, `load`). |
| `user-service/src/main.ts` | Typed `ConfigService` access for the listen port. |
| `user-service/src/health/health.controller.ts` | Typed `ConfigService` access for `SERVICE_NAME`. |
| `user-service/.env.example` | Example values (tracked template). |
| `user-service/.env` (local only) | Real local values; excluded by `user-service/.gitignore` and the root `.gitignore`. |

## Supported environment variables

| Variable | Required | Default | Accepted values |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `production`, `test` |
| `PORT` | No | `4001` | integer string `1`–`65535` |
| `SERVICE_NAME` | No | `user-service` | non-empty string |
| `DATABASE_URL` | Yes | — | `postgresql://` URL with host and database name (User Service `user_db` on `localhost:5433`) |

No Kafka, Redis, or authentication variables are introduced yet.

## Docker and Kubernetes readiness

The service reads configuration from environment variables through `ConfigModule`.
Local development supplies them via `.env`; Docker Compose (`environment:`) and
Kubernetes (`env:` / ConfigMaps / Secrets) inject the same variables without code or
image changes. `.env` files are a local convenience and are never committed or baked
into an image.

## Manual verification

```bash
cd user-service
bun run build

# 1. Valid environment: starts and serves /health
NODE_ENV=development PORT=4001 SERVICE_NAME=user-service bun run start:prod
curl -s http://localhost:4001/health
# {"status":"ok","service":"user-service","timestamp":"..."}

# 2. Invalid PORT: startup fails (exit 1, "Invalid PORT ...")
PORT=abc bun run start:prod; echo "exit=$?"

# 3. Invalid NODE_ENV: startup fails (exit 1, "Invalid NODE_ENV ...")
NODE_ENV=staging bun run start:prod; echo "exit=$?"

# 4. Out-of-range PORT also fails
PORT=70000 bun run start:prod; echo "exit=$?"
```

## Current implementation status

- **Implemented:** global cached `ConfigModule`, TypeScript validator, typed `app`
  config namespace, `ConfigService` usage in bootstrap and health controller,
  updated `.env.example` with `NODE_ENV`, `PORT`, `SERVICE_NAME`, and `DATABASE_URL`.
- **Verified manually:** valid start returns `/health` HTTP 200 with
  `{"status":"ok","service":"user-service",...}`; `/api/v1/health` and `/` return
  404; `PORT=abc`, `PORT=70000`, `NODE_ENV=staging`, and empty `SERVICE_NAME` each
  exit with code 1 before binding a port; production build succeeds; format/lint pass.
- **Not implemented:** configuration in any other service; database, Kafka, Redis,
  or auth environment variables; `test` environment behaviour differences.
