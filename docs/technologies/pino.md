# Pino Structured Logging in FreshCart AI

> **Status:** Pino is the User Service logger (HTTP logs, Nest application logs,
> business/database error logs) emitting JSON to stdout. Verified for structure,
> correlation IDs, redaction, filtering, and concurrency.

## Actual FreshCart integration

- **`nestjs-pino` `LoggerModule.forRootAsync`** is configured in `AppModule` using
  `createLoggerParams(configService)` from `src/config/logger.config.ts`.
- **Nest application logger replacement:** `main.ts` creates the app with
  `bufferLogs: true` and calls `app.useLogger(app.get(Logger))` (nestjs-pino), so
  Nest framework logs and `Logger` calls inside services go through Pino.
- **HTTP request logging:** nestjs-pino/pino-http logs one line per completed request
  (success, 4xx at `warn`, 5xx/errors at `error`).
- **Single request/correlation ID:** the existing `CorrelationIdMiddleware` resolves
  the ID (validating `x-correlation-id` or generating a UUID). `pino-http`'s
  `genReqId` calls the same exported `resolveCorrelationId(req)`, so whichever
  middleware runs first creates the ID and the other reuses it — no second ID is
  generated. Correlation middleware is registered in `main.ts` before pino-http,
  body parsers, guards and routes.
- **Correlation in all logs:**
  - Pino `mixin` reads `getCorrelationId()` from the AsyncLocalStorage context, so
    Nest/application logs emitted during a request carry `correlationId`;
  - pino-http `customProps` copies `req.correlationId` onto the HTTP request log
    (works regardless of middleware ordering).
- **Redaction & sanitization:**
  - Request serializer logs only `req.id`, `req.method`, and a sanitized path
    (query/hash stripped, UUID path segments replaced with `:id`).
  - Response serializer logs only `res.statusCode`; pino-http adds `responseTime` (ms).
  - Request and response bodies are never logged.
  - Pino `redact` censors authorization/cookie/set-cookie headers, password, token,
    accessToken, refreshToken, and PII keys (email, phone, firstName, lastName,
    keycloakId) with `[REDACTED]`.
- **Meaningful business/database logs:**
  - `UsersService` logs `warn` on profile conflicts and denied profile access
    (messages contain no personal data).
  - `DatabaseService` logs `error` (`DatabaseService` context) when the startup
    connectivity check fails, then aborts startup; successful connection logs `info`.
  - `GlobalExceptionFilter` logs unexpected 5xx errors once through Pino with a
    sanitized root-cause summary (no SQL/params/stack); clients get a generic message.
- **Configurable level:** validated `LOG_LEVEL` env variable.

## Log structure

| Field | Source |
|---|---|
| `level` | String label (`fatal`/`error`/`warn`/`info`/`debug`/`trace`) via `formatters.level`. |
| `time` | ISO-8601 timestamp (`pino.stdTimeFunctions.isoTime`). |
| `service` | `SERVICE_NAME` (default `user-service`) from `AppConfig`. |
| `correlationId` | Request correlation ID (top-level) whenever in a request/HTTP log. |
| `traceId`, `spanId` | Active OpenTelemetry span identifiers, included when `TELEMETRY_ENABLED=true` (see `opentelemetry.md`). |
| `context` | Nest logger context for application logs (e.g. `UsersService`, `DatabaseService`). |
| `req` | `{ id, method, path }` — `id` equals `correlationId`, `path` sanitized. |
| `res` | `{ statusCode }`. |
| `responseTime` | Request duration in milliseconds (pino-http). |
| `msg` | Human-readable message (e.g. `request completed`). |
| `err` | Error details when present. |

Example request log:

```json
{"level":"warn","time":"2026-12-30T15:14:03.062Z","service":"user-service","correlationId":"biz-conflict-A","req":{"id":"biz-conflict-A","method":"POST","path":"/api/v1/users"},"res":{"statusCode":409},"responseTime":1,"msg":"request completed"}
```

Example business log (same request context):

```json
{"level":"warn","time":"2026-12-30T15:14:03.061Z","service":"user-service","correlationId":"biz-conflict-A","context":"UsersService","req":{"id":"biz-conflict-A","method":"POST","path":"/api/v1/users"},"msg":"Profile conflict: email or Keycloak ID already exists."}
```

## Correlation ID flow

```mermaid
flowchart LR
  req[HTTP request] --> cid["CorrelationIdMiddleware<br/>resolveCorrelationId(), X-Correlation-Id, ALS.run"]
  cid --> pino["pino-http middleware<br/>genReqId reuses req.correlationId"]
  pino --> app["Guards → Controller → Service → Repository<br/>getCorrelationId() via ALS"]
  app --> logs["Pino JSON logs to stdout<br/>service + level + time + correlationId"]
  pino --> logs
```

## Configuration

| Variable | Default | Accepted values | Used by |
|---|---|---|---|
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` | Pino `level` |

Invalid `LOG_LEVEL` values abort startup during env validation. Logs go to stdout as
newline-delimited JSON (no `pino-pretty` configured).

## Implementation files

| File | Role |
|---|---|
| `user-service/src/config/logger.config.ts` | `createLoggerParams()`: level, base `service`, ISO timestamp, level formatter, genReqId, mixin, customProps, redaction, serializers, custom log levels. |
| `user-service/src/app.module.ts` | `LoggerModule.forRootAsync`, throttler and global guard/filter wiring. |
| `user-service/src/main.ts` | `bufferLogs` + `app.useLogger(app.get(Logger))`. |
| `user-service/src/common/correlation-id/correlation-id.middleware.ts` | Shared `resolveCorrelationId()` used by middleware and `genReqId`. |
| `user-service/src/common/correlation-id/correlation-id.context.ts` | `getCorrelationId()` ALS accessor used by Pino mixin. |
| `user-service/src/users/users.service.ts` | Business warning logs (conflict, access denied). |
| `user-service/src/database/database.service.ts` | Database connection error/info logs. |
| `user-service/src/config/env.validation.ts` / `app.config.ts` | `LOG_LEVEL` validation and typed config. |

## Manual verification results (actual)

- **Structured JSON:** 27 lines from the basic run and 33 from the business run
  parsed as JSON (only Bun's own shell banner/termination lines were non-JSON).
  Sample startup line: `{"level":"info","time":"2026-12-30T15:13:42.656Z","service":"user-service","context":"NestFactory","msg":"Starting Nest application..."}`.
- **Correlation matches response header:**
  - `x-correlation-id: log-trace-001` → response `X-Correlation-Id: log-trace-001`
    and request log `correlationId: log-trace-001`, `req.id: log-trace-001`.
  - invalid header `invalid value/evil` → response UUID
    `d34a18d3-70ed-4137-8696-6ec5584e2b18` and log line carried the same ID.
- **Successful and failed request logs:** `GET /health` logged `level: info`,
  `res.statusCode: 200`, `responseTime`; `401` logged `level: warn`
  (`log-auth-401`, path `/api/v1/users/:id`); `409`/`403` requests logged at `warn`;
  business logs carried the same correlation ID with `context: UsersService`.
- **No duplicate request logs:** each `correlationId` had exactly one
  `request completed` line.
- **Sensitive information:** searched logs for the sent bearer token
  (`secret-token-123`), query token (`querysecret`), email/name/body values
  (`pii@example.com`, `supersecret`, `SecretFirst`, `SecretLast`) — none appeared.
  UUID path IDs are sanitized to `:id`; query strings are stripped.
- **Concurrent requests:** two simultaneous requests (`conc-1` → 200, `conc-2` →
  403) each produced logs with their own correlation ID; response headers matched.
- **Database error log:** invalid credentials produced exactly one error line:
  `{"level":"error","service":"user-service","context":"DatabaseService","msg":"Database connection failed: password authentication failed for user \"user_service\""}`
  and startup exited with code 1. (Bun additionally prints its own plain crash
  report after the process exits.)
- **`LOG_LEVEL`:** `LOG_LEVEL=warn` emitted only the `401` warn request log (the
  `/health` info log was suppressed); `LOG_LEVEL=verbose` failed startup with
  `Invalid LOG_LEVEL "verbose"...` (exit 1).
- `prettier --check`, `oxlint`, `bun run build` — all pass.

## Limitations

- No `pino-pretty`, log shipping, Elasticsearch/OpenSearch, Fluent Bit, or Logstash.
- No body logging (intentional) and no per-user audit log yet.
- Logs are stdout only; rotation/collection belongs to the runtime platform.
