# Helmet in FreshCart AI

> **Status:** Helmet security headers are enabled in the User Service and verified;
> the body-size limit and `X-Powered-By` removal are also in place.

## Actual involvement in FreshCart

- `main.ts` applies `helmet(createHelmetOptions(nodeEnv))` with Express
  `app.use(...)` before the body parsers, Nest middleware and routes, so every
  response — `/health`, `/api/v1/users`, Swagger routes, and errors — receives the
  Helmet headers.
- `createHelmetOptions(nodeEnv)` in `src/config/security.config.ts` disables
  Content-Security-Policy **only in development** so the Swagger UI (`/docs`) keeps
  working; production keeps Helmet's default CSP.
- Helmet removes the Express `X-Powered-By` header.
- Request body size is limited to **10kb** (`REQUEST_BODY_LIMIT`) for JSON and
  urlencoded parsers via `app.useBodyParser(...)`. Oversized payloads return a
  standardized `413 Payload Too Large` response through the global exception filter,
  including `X-Correlation-Id`/`correlationId` (correlation middleware runs before
  the parsers).

## Headers observed

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Referrer-Policy` | `no-referrer` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `X-Powered-By` | removed |
| `Content-Security-Policy` | disabled in development (Swagger UI); Helmet default in production |

## Implementation files

| File | Role |
|---|---|
| `user-service/src/config/security.config.ts` | `createHelmetOptions(nodeEnv)` and `REQUEST_BODY_LIMIT = '10kb'`. |
| `user-service/src/main.ts` | `app.use(helmet(...))` and `app.useBodyParser(...)` for JSON/urlencoded limits. |
| `user-service/src/common/filters/global-exception.filter.ts` | Standardized JSON for body-parser 413 errors. |
| `user-service/src/common/correlation-id/correlation-id.middleware.ts` | Registered before parsers so 413 responses keep correlation IDs. |

## Manual verification results (actual)

- `GET /health` response headers included `Cross-Origin-Opener-Policy: same-origin`,
  `Referrer-Policy: no-referrer`, `Strict-Transport-Security:
  max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN`; `X-Powered-By` was absent.
- Development Swagger: `GET /docs` → `200`, `GET /docs-json` → `200` (CSP disabled
  only in development so the UI loads).
- Request body > 10kb (`POST /api/v1/users` with ~12kb JSON) →
  `413 Payload Too Large` with body
  `{"statusCode":413,"error":"Payload Too Large","message":"request entity too large","timestamp":"...","path":"/api/v1/users","correlationId":"body-limit-2"}`
  and response header `X-Correlation-Id: body-limit-2`.
- Small payloads still parse and reach validation/auth normally.
- `prettier --check`, `oxlint`, and `bun run build` pass.

## Limitations

- Helmet adds headers only; TLS itself is terminated by the deployment platform
  (HSTS is effective only over HTTPS).
- CSP is disabled in development for Swagger; production keeps Helmet defaults.
- No custom CSP policy for other HTML content (the service only serves JSON and
  dev-only Swagger UI).
