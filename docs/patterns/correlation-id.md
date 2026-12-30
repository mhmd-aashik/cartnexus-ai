# Correlation ID Pattern — User Service

> **Status:** implemented in the User Service and verified (header echo/generation,
> validation, auth-error propagation, concurrent isolation). No logging or Kafka
> integration yet.

## How it works in FreshCart

Every HTTP request gets a correlation ID that identifies one logical request across
the code that handles it:

1. `CorrelationIdMiddleware` runs globally for all routes. It reads the
   `x-correlation-id` request header.
2. The incoming value is accepted only if it matches
   `^[A-Za-z0-9._:-]{1,128}$` (safe printable identifier, capped at 128 chars).
   Missing, malformed, unsafe, or oversized values (spaces, slashes, control
   characters, >128 chars) are replaced with a fresh UUID from `crypto.randomUUID()`.
3. The ID is attached to `req.correlationId`, and the same ID is set on the response
   header `X-Correlation-Id`.
4. `runWithCorrelationId(id, () => next())` stores the ID in a Node
   `AsyncLocalStorage` store for the remainder of the request.
5. Any controller, service, or repository can read the current ID with
   `getCorrelationId()` — no parameter threading required.

```mermaid
sequenceDiagram
  participant C as Client
  participant M as CorrelationIdMiddleware
  participant ALS as AsyncLocalStorage
  participant G as JwtAuthGuard / RolesGuard
  participant H as Controller → Service → Repository

  C->>M: HTTP request (+ optional x-correlation-id)
  M->>M: validate header or randomUUID()
  M->>ALS: run(store = {correlationId})
  M-->>C: response header X-Correlation-Id (also on errors)
  M->>G: next() (within ALS context)
  G->>H: authorized request
  H->>ALS: getCorrelationId()
```

## Ordering and error responses

- The middleware is registered in `main.ts` with `app.use(...)` before Helmet, the
  body parsers, pino-http logging, guards and routes — so even body-limit `413`
  responses carry the correlation ID.
- Because the response header is set before `next()`, `401` (missing/invalid token),
  `403` (RBAC) and `429` (rate limit) responses carry the correlation ID too.
- `GET /health` is public and receives the same header behavior.

## Header propagation

| Direction | Header | Behaviour |
|---|---|---|
| Incoming request | `x-correlation-id` | Reused verbatim if safe; otherwise replaced with a new UUID. |
| Outgoing response | `X-Correlation-Id` | Always the final (validated/generated) ID. |

## Future Kafka integration

Not implemented yet. When the Order/Inventory/Payment/Notification services start
publishing Kafka events, each event will carry the current `getCorrelationId()` as a
Kafka record header (e.g. `x-correlation-id`) so a consumer can continue the same
trace. Consumers will run their handler inside `runWithCorrelationId(...)` using the
header value, making the ID available to their services and repositories without
changing method signatures. Structured logging will likewise read
`getCorrelationId()` when it is added.

## Implementation files

| File | Role |
|---|---|
| `user-service/src/common/correlation-id/correlation-id.middleware.ts` | Reads/validates `x-correlation-id`, generates a UUID when needed, sets request/response fields, wraps `next()` in the ALS context. |
| `user-service/src/common/correlation-id/correlation-id.context.ts` | `AsyncLocalStorage` store, `runWithCorrelationId()`, reusable `getCorrelationId()` accessor. |
| `user-service/src/main.ts` | Global registration via `app.use(...)` before Helmet, body parsers, logging, guards and routes. |

## Manual verification results (actual)

- Request without header: `GET /health` → `200`, response `X-Correlation-Id:
  41e47f23-3bac-4ff4-99ac-9be0f57f3379` (generated UUID).
- Valid header `req-abc.123:xyz_1` → response `X-Correlation-Id: req-abc.123:xyz_1`.
- Invalid header `bad value/evil` → replaced with UUID
  `de09630c-1ca7-4440-977c-c9ba91d300d7`.
- Oversized header (140 chars) → replaced with UUID
  `f9e54bed-cd54-46eb-896c-b2ca63cbef2a`.
- Authentication error (`401` without token):
  - incoming `auth-trace-001` echoed in the `X-Correlation-Id` response header;
  - no header → UUID in the response header.
- Concurrency: 8 simultaneous requests (mix of public `/health` and `401` protected
  route) each with distinct IDs all received their own ID in the response; 5
  simultaneous headerless requests received 5 unique UUIDs.
- AsyncLocalStorage: concurrent async contexts returned their own values
  (`["ctx-1","ctx-2","ctx-3"]`) with no cross-talk; `getCorrelationId()` is
  `undefined` outside a request/context.
- `prettier --check`, `oxlint`, `bun run build` — all pass.
