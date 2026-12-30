# Role-Based Access Control (RBAC) — User Service

> **Status:** implemented and verified end-to-end against the real `user_db` using
> a temporary local JWKS issuer with customer, admin, and no-role tokens. Tokens
> were cleaned up afterwards (list total back to 0).

## Permission matrix

Roles come only from the verified Keycloak token (`realm_access.roles`); unknown
roles are ignored.

| Endpoint | No token | Customer (own profile) | Customer (other profile) | Admin |
|---|---|---|---|---|
| `GET /health` | `200` | `200` | `200` | `200` |
| `POST /api/v1/users` | `401` | `201` (own profile) | n/a | `201` (own profile) |
| `GET /api/v1/users` | `401` | `403` | `403` | `200` paginated list |
| `GET /api/v1/users/:id` | `401` | `200` | `403` | `200` |
| `PATCH /api/v1/users/:id` | `401` | `200` | `403` | `200` |
| `DELETE /api/v1/users/:id` | `401` | `403` | `403` | `204` |

A valid token carrying neither `customer` nor `admin` receives `403` on `/users`
routes. Requests without a token receive `401`.

## Authorization flow

```mermaid
flowchart LR
  req[HTTP request] --> jwt["JwtAuthGuard (global, first)<br/>verifies Bearer JWT via JWKS"]
  jwt -->|"missing/invalid"| e401["401"]
  jwt -->|"valid: request.user = {sub, roles, ...}"| roles["RolesGuard (global, second)<br/>reads @Roles() + user.roles"]
  roles -->|"role not allowed"| e403["403"]
  roles -->|"allowed"| svc["UsersService<br/>ownership: admin OR profile.keycloakId === sub"]
  svc -->|"other customer's profile"| e403b["403"]
  svc --> db[(user_db.users)]
```

- **Authentication before authorization:** `APP_GUARD` providers are registered in
  `AuthModule` in order — `JwtAuthGuard` then `RolesGuard`. `RolesGuard` also throws
  `401` if no authenticated user were present, and only reads `request.user`, which
  is set from the verified JWT.
- **Roles source:** `JwtVerifierService` extracts `realm_access.roles` from the
  verified token into `AuthenticatedUser.roles`. Request bodies or custom headers
  are never trusted for roles or identity.
- **Decorators:** `@Roles(...)` sets metadata (`ROLES_KEY`). `RolesGuard` reads it
  with `Reflector.getAllAndOverride` (method overrides class). `UsersController`
  requires `customer` or `admin` at class level; list and delete override with
  `@Roles(Role.Admin)`.
- **Ownership:** `UsersService.assertCanAccess` allows admins to manage any profile
  and customers only profiles where `profile.keycloakId === actor.sub`.
- **Health:** `@Public()` skips `JwtAuthGuard`; no `@Roles` metadata means
  `RolesGuard` allows it.

## Implementation files

| File | Role |
|---|---|
| `user-service/src/auth/role.enum.ts` | `Role` enum: `Customer = 'customer'`, `Admin = 'admin'`. |
| `user-service/src/auth/roles.decorator.ts` | `@Roles(...roles)` metadata decorator and `ROLES_KEY`. |
| `user-service/src/auth/roles.guard.ts` | `RolesGuard` using `Reflector`; 401 without user, 403 without required role. |
| `user-service/src/auth/auth.module.ts` | Registers `JwtAuthGuard` then `RolesGuard` as global `APP_GUARD`s. |
| `user-service/src/auth/jwt-verifier.service.ts` | Extracts `realm_access.roles` from verified tokens. |
| `user-service/src/users/users.controller.ts` | `@Roles` usage; admin-only list/delete; own/admin read/update. |
| `user-service/src/users/users.service.ts` | `getProfileForUser`, `updateProfileForUser`, `deleteProfileForUser`, `assertCanAccess`. |
| `user-service/src/config/swagger.config.ts` | Swagger description mentions roles; `@ApiBearerAuth()` marks protected routes. |

## Manual verification results (actual)

Verified by running the compiled service against `user_db` with a temporary local
JWKS issuer (tokens signed with a test RS256 key; env overrides for
`KEYCLOAK_ISSUER`/`KEYCLOAK_AUDIENCE`). Live Keycloak PKCE tokens remain pending
(see `keycloak-jwt.md`).

| Check | Result |
|---|---|
| Health without token | `200` |
| Create without token | `401` |
| Customer A creates own profile | `201` |
| Customer A reads own profile | `200` |
| Customer B creates own profile | `201` |
| Customer A reads Customer B's profile | `403` |
| Customer A patches Customer B's profile | `403` |
| Customer A lists profiles (admin endpoint) | `403` |
| Customer A deletes own profile | `403` |
| Customer A deletes Customer B's profile | `403` |
| Token with no roles creates profile | `403` |
| Token with no roles lists profiles | `403` |
| Admin lists profiles | `200`, `total: 2` |
| Admin reads Customer A's profile | `200` |
| Admin patches Customer B's profile | `200`, firstName `AdminUpdated` |
| Admin deletes Customer B's profile | `204`; subsequent lookup `404` |
| Admin deletes second profile | `204`; final list `total: 0` |

`prettier --check`, `oxlint`, and `bun run build` all pass.
