# Swagger / OpenAPI in FreshCart AI

> **Status:** interactive Swagger UI at `/docs` and OpenAPI JSON at `/docs-json` are
> enabled in the User Service for `NODE_ENV=development` only, and have been verified.

## How Swagger is used in FreshCart

The User Service generates an OpenAPI 3 document from its controllers, DTOs and
Swagger decorators using `@nestjs/swagger`. It gives developers a browsable API
contract during local work without affecting production traffic:

- `setupSwagger(app, nodeEnv)` in `src/config/swagger.config.ts` returns immediately
  unless `NODE_ENV === 'development'`.
- `main.ts` reads the validated `nodeEnv` from `ConfigService` and calls
  `setupSwagger` before `app.listen()`.
- The document is built with `DocumentBuilder`:
  - title: **FreshCart User Service**
  - version: **1.0**
  - a Bearer (`http`/`bearer`, JWT) security scheme documents Keycloak access
    tokens (applied to `/users` routes via `@ApiBearerAuth()`; `/health` stays public).
- Swagger UI is served at **`/docs`** and the JSON at **`/docs-json`** (outside the
  `/api` prefix and API versioning).

## Documented endpoints

| Method | Path | Documented parameters | Documented responses |
|---|---|---|---|
| `POST` | `/api/v1/users` | `CreateUserDto` body | `201`, `400`, `401`, `403`, `409` |
| `GET` | `/api/v1/users` | `page`, `pageSize` query | `200`, `400`, `401`, `403` (admin only) |
| `GET` | `/api/v1/users/{id}` | UUID path `id` | `200`, `400`, `401`, `403`, `404` |
| `PATCH` | `/api/v1/users/{id}` | UUID path `id`, `UpdateUserDto` body | `200`, `400`, `401`, `403`, `404`, `409` |
| `DELETE` | `/api/v1/users/{id}` | UUID path `id` | `204`, `400`, `401`, `403`, `404` (admin only) |
| `GET` | `/health` | — | `200` (with example response) |

DTO properties carry `@ApiProperty` / `@ApiPropertyOptional` descriptions, examples
and constraints:

- `CreateUserDto`: `email` (email, max 255), `firstName`/`lastName` (required, max
  100), `phone` (optional, max 30); no identity fields.
- `UpdateUserDto`: `email`, `firstName`, `lastName`, `phone` all optional; no
  identity fields.
- `PaginationDto`: query parameters `page` (min 1, default 1) and `pageSize`
  (min 1, max 100, default 20) for the admin listing endpoint.

## Configuration files

| File | Role |
|---|---|
| `user-service/src/config/swagger.config.ts` | Builds the OpenAPI document and mounts `/docs` + `/docs-json`; development-only guard. |
| `user-service/src/main.ts` | Calls `setupSwagger(app, nodeEnv)`. |
| `user-service/src/users/users.controller.ts` | `@ApiTags`, `@ApiOperation`, `@ApiParam`, `@Api*Response` decorators. |
| `user-service/src/health/health.controller.ts` | Health endpoint Swagger decorators. |
| `user-service/src/users/dto/*.dto.ts` | `@ApiProperty` / `@ApiPropertyOptional` metadata. |

## Manual verification

```bash
# Development (default NODE_ENV=development)
cd user-service && bun run start:prod

curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/docs          # 200 HTML
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4001/docs-json     # 200 JSON
curl -s http://localhost:4001/docs-json | python3 -m json.tool | head

# Production: Swagger is not registered
NODE_ENV=production PORT=4002 bun run start:prod
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4002/docs          # 404
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4002/docs-json     # 404
curl -s -o /dev/null -w '%{http_code}\n' 'http://localhost:4002/api/v1/users' # 200
```

### Actual verification results

- Development startup: `GET /docs` without a token → `200` (Swagger UI is not behind
  the global JWT guard); `GET /docs-json` → `200`.
- OpenAPI JSON: `info.title = "FreshCart User Service"`, `info.version = "1.0"`;
  paths `['/api/v1/users', '/api/v1/users/{id}', '/health']`.
- `components.securitySchemes` contains `bearer`; `/api/v1/users` operations declare
  `security: [{ bearer: [] }]`.
- `CreateUserDto` schema properties: `email`, `firstName`, `lastName`, `phone`.
- Description states `/health` is public and `/users` endpoints require a
  Keycloak-issued bearer token.
- Production (`NODE_ENV=production`): `/docs` and `/docs-json` → `404`; the API and
  `/health` remain available (as verified in Step 18; guard remains dev-only).
- `prettier --check` clean, `oxlint` exit 0, `bun run build` exit 0.

## Limitations

- Swagger is intentionally unavailable outside `development`.
- Response bodies for user endpoints are described but do not yet have response DTO
  schemas (the `users` table type is not decorated); `/health` has an example only.
- Auth is documented as an HTTP Bearer/JWT scheme; it does not describe Keycloak
  scopes or role requirements in detail (RBAC not implemented yet).
- Only the User Service exposes Swagger; other services are not initialized yet.
