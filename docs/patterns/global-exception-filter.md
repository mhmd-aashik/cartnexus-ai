# Global Exception Filter — User Service

> **Status:** implemented via `APP_FILTER` and manually verified for 400, 401, 403,
> 404, 409 and 500 responses, correlation IDs, logging and data-leak protection.

## Error handling flow

```mermaid
flowchart LR
  req[HTTP request] --> cid["CorrelationIdMiddleware<br/>ALS + X-Correlation-Id"]
  cid --> chain["JwtAuthGuard → RolesGuard → ValidationPipe → Controller → Service/Repository"]
  chain -->|"throws HttpException or unexpected error"| filter["GlobalExceptionFilter (APP_FILTER)"]
  filter -->|"status >= 500"| log["Nest Logger → Pino error log<br/>sanitized root cause + correlationId"]
  filter -->|"all errors"| res["JSON response<br/>statusCode, error, message, timestamp, path, correlationId"]
  filter -.->|"status code preserved"| res
```

- `GlobalExceptionFilter` is registered globally with
  `{ provide: APP_FILTER, useClass: GlobalExceptionFilter }` in `AppModule`, so it
  replaces Nest's default exception handling for every route.
- `HttpException` status codes are preserved; any other thrown value/error becomes
  `500 Internal Server Error`.
- The correlation ID comes from the existing `AsyncLocalStorage` context
  (`getCorrelationId()`, fallback `request.correlationId`) and matches the
  `X-Correlation-Id` response header.
- The path is `request.path` (query strings are not included).

## Standard error response

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "A user profile with this email or Keycloak ID already exists.",
  "timestamp": "2026-12-30T15:22:49.665Z",
  "path": "/api/v1/users",
  "correlationId": "err-409"
}
```

| Field | Source |
|---|---|
| `statusCode` | `HttpException.getStatus()` or `500` for unexpected errors. |
| `error` | Status label from the HttpException response, or Node `STATUS_CODES[status]`. |
| `message` | Preserved HttpException message (string **or array** for DTO validation), or `"Internal server error"` for 5xx. |
| `timestamp` | ISO-8601 creation time. |
| `path` | Request path without query string. |
| `correlationId` | Existing request correlation ID. |

## Logging and duplicate avoidance

- **4xx:** the filter itself does not log; the single pino-http request log records
  the status at `warn` level, and existing business warnings (conflict/access denied)
  remain the business event logs.
- **5xx:** the filter writes exactly one sanitized `error` log through the Nest
  `Logger` → Pino pipeline, with the same `correlationId`. The pino-http middleware
  emits its single request summary (`request errored`, `level: error`, status 500).
  Because `APP_FILTER` replaces Nest's default handler, no additional Nest exception
  log is produced (verified: one `Unhandled exception` entry per 500).
- **Sanitized server log:** for unexpected errors the filter unwraps Drizzle's
  `DrizzleQueryError` to its driver `cause` and logs only the root error name, code
  and message (e.g. `error [22001]: value too long for type character varying(255)`).
  SQL text, bind parameters, personal data and stack traces are not logged.

## Data-leak protection

- Clients receive `"Internal server error"` for any status ≥ 500, regardless of the
  internal exception message.
- Exception: Terminus health-check `503` payloads (`status/info/error/details`) are
  passed through unchanged so readiness semantics are preserved (see
  `docs/technologies/nestjs-terminus.md`).
- Stack traces, database credentials, tokens, and SQL details are never included in
  responses.
- DTO validation messages from `ValidationPipe` are preserved as an array.
- Existing authentication (401), RBAC/ownership (403), not-found (404), conflict
  (409) and validation (400) behaviors and status codes are unchanged.

## Implementation files

| File | Role |
|---|---|
| `user-service/src/common/filters/global-exception.filter.ts` | `@Catch()` filter: status/message resolution, standardized body, sanitized 5xx logging. |
| `user-service/src/app.module.ts` | Registers filter via `APP_FILTER`. |
| `user-service/src/common/correlation-id/correlation-id.context.ts` | `getCorrelationId()` used for the response `correlationId`. |
| `user-service/src/config/logger.config.ts` | Pino config: correlation mixin, redaction, HTTP serializers/levels. |

## Manual verification results (actual)

Verified against the compiled service and real database using a temporary local
JWKS issuer for authenticated requests (temp harness removed, profiles cleaned up):

| Case | HTTP | Response body highlights |
|---|---|---|
| 400 invalid UUID | 400 | `error: "Bad Request"`, `message: "Validation failed (uuid is expected)"` |
| 400 invalid DTO | 400 | `message` preserved as array: `["property isAdmin should not exist","email must be an email","firstName should not be empty","lastName should not be empty"]` |
| 401 no token | 401 | `error: "Unauthorized"`, `message: "Missing bearer token."` |
| 403 other profile | 403 | `error: "Forbidden"`, `message: "You can only access your own profile."` |
| 404 missing profile | 404 | `error: "Not Found"`, profile not found message |
| 409 duplicate | 409 | `error: "Conflict"`, duplicate profile message |
| 500 unexpected (DB error) | 500 | `error: "Internal Server Error"`, `message: "Internal server error"` |

- Every response had `statusCode`, `error`, `message`, ISO `timestamp`, `path`, and
  `correlationId`; `correlationId` equalled the `X-Correlation-Id` response header.
- 500 response contained none of `varchar`, `keycloak_id`, `SQL`, `stack`, the email,
  or the long subject value.
- Logs: one `Unhandled exception` error entry for `err-500` with sanitized root cause
  `error [22001]: value too long for type character varying(255)` and no SQL/params;
  every request log had `correlationId`; no line contained a duplicate
  `correlationId` key; `request errored` logged once for `err-500`.
- Final list `total: 0` after cleanup.
- `prettier --check` clean, `oxlint` exit 0, `bun run build` exit 0.
