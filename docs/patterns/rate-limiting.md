# Rate Limiting — User Service

> **Status:** global in-memory rate limiting via `@nestjs/throttler` is configured,
> validated, and verified with a temporary low threshold; defaults restored.

## Actual configuration in FreshCart

- **Module:** `ThrottlerModule.forRootAsync` in `AppModule` reads the typed `app`
  config:
  - `limit`: `THROTTLE_LIMIT` (default **100** requests)
  - `ttl`: `THROTTLE_TTL_SECONDS * 1000` (default **60** seconds)
  - `errorMessage`: `Too many requests. Please try again later.`
  - Storage: the default **in-memory** throttler storage (no Redis yet).
- **Guard:** `ThrottlerGuard` is registered globally with `APP_GUARD` in `AppModule`.
  Verified behavior: it runs before JWT authentication, so unauthenticated floods
  are also throttled (third request 401, fourth 429 with limit 3).
- **Health exclusion:** `HealthController` is decorated with `@SkipThrottle()`, so
  `/health` is never throttled.
- **Client identification:** the guard uses Express `req.ip`. Express `trust proxy`
  remains at its default (`false`), so arbitrary `X-Forwarded-For` headers are
  ignored (verified: different forwarded IPs still hit the same limit).
- **429 response:** `ThrottlerException` (HTTP 429) flows through
  `GlobalExceptionFilter`, producing the standard body with `statusCode: 429`,
  `error: "Too Many Requests"`, the custom message, `timestamp`, `path`, and
  `correlationId` matching `X-Correlation-Id`; the pino-http request log records
  the 429 at `warn` with the same correlation ID.

## Environment variables (validated)

| Variable | Default | Validation |
|---|---|---|
| `THROTTLE_LIMIT` | `100` | positive integer |
| `THROTTLE_TTL_SECONDS` | `60` | positive integer |

Invalid values (e.g. `THROTTLE_LIMIT=abc`) fail startup during env validation:
`Invalid THROTTLE_LIMIT "abc". Expected a positive integer.`

## Implementation files

| File | Role |
|---|---|
| `user-service/src/app.module.ts` | `ThrottlerModule.forRootAsync` and global `ThrottlerGuard` (`APP_GUARD`). |
| `user-service/src/health/health.controller.ts` | `@SkipThrottle()` on the public health endpoint. |
| `user-service/src/config/env.validation.ts`, `app.config.ts` | Validation and typed config for `THROTTLE_LIMIT` / `THROTTLE_TTL_SECONDS`. |
| `user-service/src/common/filters/global-exception.filter.ts` | Standardized 429 response body + correlation ID. |

## Standardized 429 example

```json
{
  "statusCode": 429,
  "error": "Too Many Requests",
  "message": "Too many requests. Please try again later.",
  "timestamp": "2026-12-30T15:31:27.698Z",
  "path": "/api/v1/users/00000000-0000-4000-8000-000000000000",
  "correlationId": "rl2-429"
}
```

## Manual verification results (actual)

Started with temporary overrides `THROTTLE_LIMIT=3 THROTTLE_TTL_SECONDS=60`:

- Protected route `GET /api/v1/users/:id` (no token, same IP):
  requests 1–3 → `401`, requests 4–5 → `429` (limit enforced before auth).
- 429 response carried `X-Correlation-Id: rl2-429` and body `correlationId:
  "rl2-429"` with the standardized shape above.
- Pino logs showed `rl2-4`/`rl2-429` request logs at `warn` with status 429 and the
  matching correlation ID.
- `X-Forwarded-For: 203.0.113.10` and `:11` on subsequent requests → still `429`
  (forwarded headers not trusted).
- `/health` with the same low limit: 5 consecutive requests → all `200`
  (`@SkipThrottle()` works).
- Defaults restored: restarted with no overrides; 5 requests to the protected route
  → all `401` (no 429 at 5 requests under limit 100).
- Invalid `THROTTLE_LIMIT=abc` → startup exit 1 with `Invalid THROTTLE_LIMIT "abc"...`.
- `prettier --check`, `oxlint`, `bun run build` pass.

## Limitations

- In-memory storage is per process: counters reset on restart and are not shared
  across multiple instances. Distributed limiting (e.g. Redis via Kong or a
  throttler storage) is a separate task.
- Limits are global/per-IP; per-route or per-role overrides are not configured yet.
- `req.ip` is the direct socket address unless a trusted reverse proxy is configured
  later (intentionally not trusting client-supplied forwarded headers now).
