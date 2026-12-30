# OpenTelemetry Instrumentation in FreshCart AI

> **Status:** manual OpenTelemetry tracing is implemented in the User Service,
> verified under Bun 1.5, and included in the Docker image (disabled by default via
> `TELEMETRY_ENABLED=false`). No collector/Jaeger yet — spans print to console in
> development.

## Actual FreshCart instrumentation

- **Initialization before bootstrap:** `main.ts` calls
  `initializeTracing(validateEnv(process.env).TELEMETRY_ENABLED)` before
  `NestFactory.create(...)`. When enabled, `NodeSDK` starts with:
  - resource attribute `service.name: user-service`;
  - `SimpleSpanProcessor(new ConsoleSpanExporter())` (local development exporter);
  - default W3C TraceContext + Baggage propagators.
  - When `TELEMETRY_ENABLED=false` (default and Docker Compose default) the SDK is
    not started, middleware is a pass-through, and no `traceId`/`spanId` fields are
    added to logs.
- **Manual HTTP tracing:** `createHttpTracingMiddleware()` is registered in `main.ts`
  after correlation middleware and before Helmet/parsers/routes:
  - extracts incoming W3C `traceparent` via `propagation.extract(context.active(), req.headers)`;
  - starts a `SERVER` span named `HTTP <METHOD> <sanitized path>` with attributes
    `http.request.method`, `url.path`, `operation.name`;
  - on response `finish`/`close` (once): records `http.response.status_code` and
    `duration_ms`, sets status `ERROR` for HTTP ≥ 500, and ends the span;
  - downstream code runs inside `context.with(trace.setSpan(parentContext, span), ...)`
    so controller/service/repository spans are children of the request span.
- **Child spans for profile operations:** `traceOperation(name, fn)` wraps:
  - `UsersService.createProfile`, `getProfileForUser`, `getProfiles`,
    `updateProfileForUser`, `deleteProfileForUser`;
  - `UserRepository.create`, `findById`, `findByEmail`, `findByKeycloakId`,
    `findAll`, `update`, `delete`.
  - Each span has `operation.name`, status `OK` on success or `ERROR` on exception;
    exceptions are recorded as a sanitized `exception` event
    (`exception.type`, `exception.message: "Redacted error"`) — no raw messages,
    stacks, tokens, PII or SQL parameters.
  - The global exception filter also adds a sanitized exception event to the active
    request span for unexpected 5xx errors.
- **Pino integration:** the logger `mixin` adds the active span's `traceId` and
  `spanId` alongside the existing `correlationId`; when no span is active the fields
  are omitted. Correlation IDs are unchanged.
- **Graceful shutdown:** `TracingShutdownService` (`OnApplicationShutdown`) calls
  `shutdownTracing()` → `sdk.shutdown()`, flushing spans when Nest shuts down.

## Trace ID vs Span ID vs Correlation ID

| Identifier | Format | Scope | Purpose |
|---|---|---|---|
| `traceId` | 32-hex | One request and every child operation | Connects HTTP request, service and repository spans; propagated via W3C `traceparent`. |
| `spanId` | 16-hex | One operation/span | Identifies an individual span; child spans reference the parent span ID. |
| `correlationId` | validated header/UUID | HTTP request across logs (and Kong) | Log/business correlation via `x-correlation-id`; independent of trace context but emitted together in Pino logs. |

## Implementation files

| File | Role |
|---|---|
| `user-service/src/telemetry/tracing.ts` | SDK init/shutdown, HTTP tracing middleware, `traceOperation`, sanitized exception helpers. |
| `user-service/src/telemetry/tracing-shutdown.service.ts` | Flushes telemetry on Nest graceful shutdown. |
| `user-service/src/main.ts` | Initializes tracing before bootstrap; registers HTTP tracing middleware; startup env validation. |
| `user-service/src/users/users.service.ts`, `drizzle-user.repository.ts` | Child spans around selected service/repository operations. |
| `user-service/src/config/logger.config.ts` | Pino mixin adds `traceId`/`spanId` when a span is active. |
| `user-service/src/common/filters/global-exception.filter.ts` | Records sanitized exception event on active span for 5xx. |
| `user-service/src/config/env.validation.ts`, `app.config.ts` | Validated boolean `TELEMETRY_ENABLED` (default `false`). |
| `docker-compose.yml` | Passes `TELEMETRY_ENABLED` (default `false`) to the container. |

## Dependencies and Bun compatibility

Installed (only): `@opentelemetry/api@1.10.0`, `@opentelemetry/sdk-node@0.303.0`,
`@opentelemetry/sdk-trace-node@2.12.2`, `@opentelemetry/resources@3.2.0`.

Verified compatible with Bun 1.5.0: the SDK starts, `AsyncLocalStorage`-based context
propagation keeps nested spans in the same trace under concurrent requests, and
`ConsoleSpanExporter` writes spans without runtime errors.

## Manual verification results (actual)

- **Request spans in console (Bun):** console exporter printed spans with
  `resource.attributes["service.name"] = "user-service"`, e.g.
  `name: "HTTP GET /health"`, `attributes: { http.request.method: GET, url.path:
  /health, http.response.status_code: 200, duration_ms: 7.55 }`, `status.code: 0`.
- **W3C traceparent extraction:** request with
  `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01` produced a
  span with `traceId: 4bf92f35…4736` and `parentSpanContext.spanId: 00f067aa0ba902b7`.
- **Pino trace IDs:** the matching request log contained
  `"traceId":"4bf92f35…4736","spanId":"c9acb7c258f6c10d"` (equal to the exported
  request span `id`), alongside `correlationId: otel-basic-1`.
- **Child spans share parent trace:** authenticated flow with trace
  `1111…1111`: `HTTP POST /api/v1/users` → `UsersService.createProfile` →
  `UserRepository.create` all had `traceId 1111…`; GET flow
  `2222…` had `HTTP GET /api/v1/users/:id` → `UsersService.getProfileForUser` →
  `UserRepository.findById`. Child spans carried the request span as parent.
- **Failed request span status:** forced 500 (oversized JWT `sub` → DB error, trace
  `3333…`): `HTTP POST /api/v1/users` and children had `status.code: 2 (ERROR)`;
  `HTTP POST` span recorded a sanitized exception event with
  `"exception.message": "Redacted error"`. Log/span output contained no SQL, email,
  or long `sub` value.
- **Concurrent requests:** two simultaneous `/health/live` calls with
  `traceparent` IDs `4444…` and `5555…` produced two distinct request spans and Pino
  request logs whose `traceId` matched their own trace and whose `spanId`s differed.
- **Graceful shutdown:** with telemetry enabled, `SIGTERM` shut the app down while
  the pending span for trace `6666…` was flushed to console (2 references: span +
  parent context); container-style exit code 143 (normal SIGTERM).
- **Flag behavior:** `TELEMETRY_ENABLED=false` → no console spans and no
  `traceId`/`spanId` in Pino logs, `correlationId` still present;
  `TELEMETRY_ENABLED=yes` fails startup with
  `Invalid TELEMETRY_ENABLED "yes". Expected "true" or "false".`
- **Docker startup:** image rebuilt with tracing code; `freshcart-user-service`
  healthy with `TELEMETRY_ENABLED=false`; `/health/live` and `/health/ready` → `200`;
  all other containers healthy.
- `prettier --check`, `oxlint`, `bun run build` pass.

## Limitations

- No automatic instrumentation packages (HTTP/Express/pg auto-instrumentation) yet —
  tracing is fully manual.
- No OTLP exporter, Collector, Jaeger, Prometheus or Grafana; only
  `ConsoleSpanExporter` for development.
- Telemetry is off by default; enabling it in production would currently print spans
  to stdout (needs a real exporter before production use).
- No sampling configuration, metrics or log export; trace context must be forwarded
  by callers (Kong passes `traceparent` through unchanged).
