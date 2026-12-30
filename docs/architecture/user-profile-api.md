# User Profile REST API

> **Status:** CRUD endpoints implemented for local development and verified with
> curl. The API is unauthenticated and intentionally not exposed through Kong.

## Endpoints

All routes use the global prefix and URI versioning: `/api/v1/users`.

| Method | Path | Success | Body / query | Purpose |
|---|---|---|---|---|
| `POST` | `/api/v1/users` | `201 Created` | `CreateUserDto` JSON | Create a profile. |
| `GET` | `/api/v1/users` | `200 OK` | `page`, `pageSize` query | Paginated profile list (`{ items, total, page, pageSize }`). |
| `GET` | `/api/v1/users/:id` | `200 OK` | UUID path param | Fetch one profile. |
| `PATCH` | `/api/v1/users/:id` | `200 OK` | `UpdateUserDto` JSON | Update mutable profile fields. |
| `DELETE` | `/api/v1/users/:id` | `204 No Content` | UUID path param | Delete a profile. |

Error responses: `400` for invalid DTO/query/UUID, `404` for a missing profile,
`409` for duplicate email or Keycloak ID.

`CreateUserDto` currently includes a **temporary** `keycloakId` field supplied by the
client for local development. It must be removed once verified JWT identity replaces
it (see security limitations). `UpdateUserDto` has no identity fields.

## Request flow

```mermaid
flowchart LR
  client[curl / client] --> pipe["Global ValidationPipe<br/>whitelist + forbidNonWhitelisted + transform"]
  pipe --> ctrl["UsersController<br/>ParseUUIDPipe on :id"]
  ctrl --> svc["UsersService<br/>(business rules)"]
  svc --> repo["USER_REPOSITORY<br/>DrizzleUserRepository"]
  repo --> db[("user_db.users")]
```

- The controller stays thin: it maps DTOs to service calls and converts no data
  beyond passing inputs. All validation happens in pipes/DTOs; all queries stay in
  the repository.

## Example requests

```bash
BASE=http://localhost:4001/api/v1/users

# Create
curl -i -X POST "$BASE" -H 'Content-Type: application/json' -d '{
  "keycloakId": "11111111-1111-4111-8111-111111111111",
  "email": "customer@example.com",
  "firstName": "Customer",
  "lastName": "One",
  "phone": "+971 50 123 4567"
}'

# Get by id
curl -i "$BASE/<uuid>"

# List (pagination)
curl -i "$BASE?page=1&pageSize=20"

# Update
curl -i -X PATCH "$BASE/<uuid>" -H 'Content-Type: application/json' \
  -d '{"firstName":"Updated","phone":"+971501234568"}'

# Delete
curl -i -X DELETE "$BASE/<uuid>"
```

## Verification results (actual)

Verified against the running production build on `http://localhost:4001`:

- **Create:** `POST /api/v1/users` → `201` with the created row (`id` UUID,
  `keycloakId`, `email`, names, `phone`, `createdAt`, `updatedAt`).
- **Retrieve:** `GET /api/v1/users/<id>` → `200` returning the same row.
- **Pagination:** `GET /api/v1/users?page=1&pageSize=10` → `200`
  `{"items":[...],"total":1,"page":1,"pageSize":10}`.
- **Update:** `PATCH /api/v1/users/<id>` with `{firstName, phone}` → `200`, name
  changed and `updatedAt` advanced (`11:25:55.553Z` → `11:25:55.695Z`).
- **Duplicate rejection:** a second create with the same `keycloakId`/email, a create
  with only the duplicate email, and a PATCH setting another row's email to an
  existing email each returned `409` `"A user profile with this email or Keycloak ID
  already exists."` (After the first run surfaced a 500 caused by Drizzle wrapping
  the pg error, `isUniqueViolation` was fixed to inspect the error's `cause` chain.)
- **Invalid UUID:** `GET /api/v1/users/not-a-uuid` → `400`
  `"Validation failed (uuid is expected)"`.
- **Invalid request:** `POST` with bad email, empty `firstName`, and extra `isAdmin`
  field → `400` listing `"property isAdmin should not exist"`, `"email must be an
  email"`, `"firstName should not be empty"`.
- **Missing profile:** `GET /api/v1/users/<random-uuid>` → `404` not found; `GET`
  after `DELETE` → `404`.
- **Delete:** `DELETE /api/v1/users/<id>` → `204 No Content`.
- **Cleanup:** after verification the paginated list returned
  `{"items":[],"total":0,"page":1,"pageSize":10}` (all temporary records removed).

## Current security limitations

- **No authentication or authorization:** every endpoint is open to anyone who can
  reach the process; any caller can read, update, or delete any profile.
- **Client-supplied Keycloak identity (temporary):** `CreateUserDto.keycloakId` is
  trusted from the request body for local development. It is spoofable and must not
  reach production; the real `keycloakId` must come from a verified Keycloak JWT.
- **No ownership checks:** there is no notion of "current user" yet, so nobody can
  be restricted to their own profile.
- **Not exposed through Kong:** `infrastructure/kong/kong.yml` has no route to this
  service, and unauthenticated routes must not be added until auth is in place.
- **Loopback HTTP only:** the service listens on localhost:4001 with no TLS; no
  gateway-level rate limiting or CORS applies to direct calls.
- **No sensitive-data masking or audit logging**; request logging/telemetry is
  still default Nest output.

## Files

| File | Role |
|---|---|
| `user-service/src/users/users.controller.ts` | REST endpoints, `ParseUUIDPipe`, status codes; delegates to `UsersService`. |
| `user-service/src/users/users.module.ts` | Registers `UsersController`. |
| `user-service/src/users/dto/*.dto.ts` | Request validation rules. |
| `user-service/src/users/users.service.ts` | Business rules, conflict/not-found mapping. |
