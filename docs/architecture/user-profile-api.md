# User Profile REST API

> **Status:** authenticated CRUD with RBAC: customers manage only their own profile;
> admins can list, view, update, and delete profiles. `/health` is public.

## Endpoints

All user routes are under `/api/v1/users` and require
`Authorization: Bearer <access_token>` (see `docs/technologies/keycloak-jwt.md`).
The profile's `keycloakId` comes from the verified `sub` claim, never the request body.

| Method | Path | Success | Access | Body / query | Purpose |
|---|---|---|---|---|---|
| `POST` | `/api/v1/users` | `201` | customer, admin | `CreateUserDto` | Create the caller's profile. |
| `GET` | `/api/v1/users` | `200` | admin only | `page`, `pageSize` | Paginated list of all profiles. |
| `GET` | `/api/v1/users/:id` | `200` | own profile or admin | UUID path param | Read a profile. |
| `PATCH` | `/api/v1/users/:id` | `200` | own profile or admin | `UpdateUserDto` | Update a profile. |
| `DELETE` | `/api/v1/users/:id` | `204` | admin only | UUID path param | Delete a profile. |

Errors: `400` invalid DTO/UUID, `401` missing/invalid/expired token, `403`
insufficient role or another customer's profile, `404` profile not found, `409`
duplicate email. See `docs/patterns/rbac.md` for the full permission matrix.

## Request flow

```mermaid
flowchart LR
  client[Client with Bearer token] --> guard["Global JwtAuthGuard<br/>JWKS + RS256 verification"]
  guard --> pipe["Global ValidationPipe"]
  pipe --> ctrl["UsersController<br/>@CurrentUser + ParseUUIDPipe"]
  ctrl --> svc["UsersService<br/>ownership checks"]
  svc --> repo["USER_REPOSITORY"]
  repo --> db[("user_db.users")]
```

`/health` is marked `@Public()` and bypasses the guard.

## Example requests

```bash
BASE=http://localhost:4001/api/v1/users
TOKEN='<Keycloak access token>'

# Create the caller's profile (keycloakId inferred from token `sub`)
curl -i -X POST "$BASE" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{
  "email": "customer@example.com",
  "firstName": "Customer",
  "lastName": "One",
  "phone": "+971 50 123 4567"
}'

# Read own profile
curl -i -H "Authorization: Bearer $TOKEN" "$BASE/<uuid>"

# Update own profile
curl -i -X PATCH "$BASE/<uuid>" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"firstName":"Updated"}'

# Public health
curl -i http://localhost:4001/health
```

## Verification results

- Earlier (pre-auth, Step 17) basic CRUD behaviour was verified with curl: create
  `201`, read `200`, pagination `200`, update `200` with `updatedAt` advanced,
  invalid UUID `400`, invalid payload `400`, missing profile `404`, duplicates `409`,
  delete `204`, and all temporary records cleaned up.
- After auth changes (current step): missing token → `401`, invalid token → `401`,
  `Basic` scheme → `401`, public `/health` → `200`, list/delete routes →
  `404`, and JWT guard checks for valid/expired/wrong-issuer/wrong-audience/wrong-alg
  tokens against a temporary local JWKS issuer (see `keycloak-jwt.md`).
- Pending: live Keycloak PKCE-token end-to-end checks (own profile success and
  cross-user `403`), blocked by auto mode on Keycloak admin operations.

## Current security limitations

- **RBAC implemented** for customer vs admin using verified JWT realm roles; no
  finer-grained permissions or admin UI yet.
- Customers cannot access other customers' profiles or admin endpoints (`403`).
- Keycloak audience mapper must be applied to the live realm
  (`./scripts/configure-keycloak-audience.sh`) before Keycloak-issued tokens are
  accepted (token `aud` must include `user-service`).
- Endpoints are still **not exposed through Kong** and listen on localhost HTTP only;
  gateway routing/rate limiting is a later task.
- No audit logging or sensitive-field masking.

## Files

| File | Role |
|---|---|
| `user-service/src/users/users.controller.ts` | Endpoints, `@CurrentUser`, `ParseUUIDPipe`; thin delegation. |
| `user-service/src/users/users.service.ts` | Business rules + own-profile ownership checks (`getOwnProfile`, `updateOwnProfile`). |
| `user-service/src/users/dto/*.dto.ts` | Request validation. |
| `user-service/src/auth/*` | JWT guard, verifier, decorators (see `keycloak-jwt.md`). |
