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
  - description notes that authentication is **not implemented yet** (no security
    scheme or auth decorators are added).
- Swagger UI is served at **`/docs`** and the JSON at **`/docs-json`** (outside the
  `/api` prefix and API versioning).

## Documented endpoints

| Method | Path | Documented parameters | Documented responses |
|---|---|---|---|
| `POST` | `/api/v1/users` | `CreateUserDto` body | `201`, `400`, `409` |
| `GET` | `/api/v1/users` | `page`, `pageSize` query | `200`, `400` |
| `GET` | `/api/v1/users/{id}` | UUID path `id` | `200`, `400`, `404` |
| `PATCH` | `/api/v1/users/{id}` | UUID path `id`, `UpdateUserDto` body | `200`, `400`, `404`, `409` |
| `DELETE` | `/api/v1/users/{id}` | UUID path `id` | `204`, `400`, `404` |
| `GET` | `/health` | — | `200` (with example response) |

DTO properties carry `@ApiProperty` / `@ApiPropertyOptional` descriptions, examples
and constraints:

- `CreateUserDto`: `keycloakId` (temporary local-dev field), `email` (email, max
  255), `firstName`/`lastName` (required, max 100), `phone` (optional, max 30).
- `UpdateUserDto`: `email`, `firstName`, `lastName`, `phone` all optional; no
  identity fields.
- `PaginationDto`: query parameters documented with type number, `page` min 1
  default 1, `pageSize` min 1 max 100 default 20.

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

- Development startup: `GET /docs` → `200` (Swagger UI HTML); `GET /docs-json` → `200`.
- OpenAPI JSON: `info.title = "FreshCart User Service"`, `info.version = "1.0"`,
  paths `['/api/v1/users', '/api/v1/users/{id}', '/health']`.
- No security scheme or global security requirement is present
  (`securitySchemes: []`), matching the fact that authentication is not implemented.
- `PaginationDto` is documented as query parameters: `page` (`minimum: 1`,
  `default: 1`), `pageSize` (`minimum: 1`, `maximum: 100`, `default: 20`).
- Response codes per operation match the table above.
- Production (`NODE_ENV=production`, port 4002): `/docs` → `404`, `/docs-json` →
  `404`; existing API (`/api/v1/users`) and `/health` still respond `200`.
- `prettier --check` clean, `oxlint` exit 0, `bun run build` exit 0.

## Limitations

- Swagger is intentionally unavailable outside `development`.
- Response bodies for user endpoints are described but do not yet have response DTO
  schemas (the `users` table type is not decorated); `/health` has an example only.
- Authentication is not documented as available because no auth is implemented.
- Only the User Service exposes Swagger; other services are not initialized yet.
