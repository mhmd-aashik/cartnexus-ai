# Keycloak JWT Authentication in FreshCart AI

> **Status:** auth module, global JWT guard, JWKS verification, audience mapper
> config and ownership checks are implemented and locally verified. Live Keycloak
> PKCE token verification is **pending** because auto mode blocked applying the
> audience mapper (and creating temporary users) in the running Keycloak.

## Authentication flow

1. The customer app requests a token from Keycloak using the existing public
   `freshcart-customer` client with Authorization Code Flow + PKCE (S256).
2. Keycloak issues an RS256-signed access token for realm `freshcart`. The
   `user-service-audience` mapper adds `user-service` to the token's `aud` claim.
3. The app calls the User Service with `Authorization: Bearer <access_token>`.
4. The global `JwtAuthGuard`:
   - skips routes marked `@Public()` (only `GET /health`);
   - extracts the Bearer token (missing/malformed → `401`);
   - verifies it through `JwtVerifierService`.
5. `JwtVerifierService` verifies with `jose` against Keycloak's JWKS:
   - JWKS URL: `<KEYCLOAK_ISSUER>/protocol/openid-connect/certs`
   - one cached `createRemoteJWKSet` resolver per process (keys re-fetched on rotation);
   - signature, **issuer**, **audience**, **expiration** (required claims: `exp`,
     `sub`, `iss`, `aud`), and only `RS256` are accepted.
6. On success the typed `AuthenticatedUser` (`sub`, optional `username`/`email`,
   `roles` from `realm_access.roles`) is attached to the request; `@CurrentUser()`
   exposes it to controllers. Failures return a generic `401`; tokens are never logged.
7. The verified `sub` is the only source of `keycloakId` when creating a profile.
   Customers can read/update only their own profile; `admin` realm-role holders can
   list, view, update, and delete profiles. See `docs/patterns/rbac.md` for the
   permission matrix.

```mermaid
sequenceDiagram
  participant App as Customer App
  participant KC as Keycloak (freshcart)
  participant US as User Service
  App->>KC: Authorization Code + PKCE (client freshcart-customer)
  KC-->>App: Access token (RS256, aud includes user-service, sub)
  App->>US: GET /api/v1/users/:id + Bearer token
  US->>US: JwtAuthGuard extracts token
  US->>KC: Fetch JWKS (cached remote JWK set)
  US->>US: Verify signature, iss, aud, exp, RS256
  US->>US: @CurrentUser → sub; ownership check
  US-->>App: 200 own profile / 403 other profile / 401 invalid
```

## Configuration

Validated environment variables (required, checked at startup):

| Variable | Value | Purpose |
|---|---|---|
| `KEYCLOAK_ISSUER` | `http://localhost:8081/realms/freshcart` | Expected `iss` claim and base for the JWKS URL. |
| `KEYCLOAK_AUDIENCE` | `user-service` | Expected `aud` claim. |
| `KEYCLOAK_JWKS_URL` (optional) | derived from issuer | Internal JWKS URL for container networking (e.g. `http://keycloak:8080/realms/freshcart/protocol/openid-connect/certs`); issuer claim validation still uses the canonical `KEYCLOAK_ISSUER`. |

Issuer and audience validation are always enabled; algorithms are restricted to
`['RS256']`.

### Keycloak realm change (audience mapper)

`infrastructure/keycloak/freshcart-realm.json` now defines a `protocolMappers`
entry named `user-service-audience` (`oidc-audience-mapper`, custom audience
`user-service`, access-token claim enabled) on both `freshcart-customer` and
`freshcart-admin`.

Because the realm was already imported, apply the mapper to the running Keycloak
idempotently with:

```bash
./scripts/configure-keycloak-audience.sh
```

(The script uses `kcadm.sh` inside the Keycloak container with its bootstrap admin
env vars; it was not applied during the task run because auto mode blocked it.)

## Implementation files

| File | Role |
|---|---|
| `user-service/src/auth/auth.module.ts` | Provides `JwtVerifierService` and registers `JwtAuthGuard` via `APP_GUARD` globally. |
| `user-service/src/auth/jwt-auth.guard.ts` | Bearer extraction, `@Public` bypass, 401 on missing/invalid token, attaches `request.user`. |
| `user-service/src/auth/jwt-verifier.service.ts` | Cached remote JWKS resolver; verifies signature/issuer/audience/exp, algorithms `RS256`. |
| `user-service/src/auth/authenticated-user.interface.ts` | Typed `AuthenticatedUser`. |
| `user-service/src/auth/current-user.decorator.ts` | `@CurrentUser()` parameter decorator. |
| `user-service/src/auth/public.decorator.ts` | `@Public()` metadata decorator. |
| `user-service/src/config/env.validation.ts`, `app.config.ts` | Validated `KEYCLOAK_ISSUER` / `KEYCLOAK_AUDIENCE` + typed config. |
| `user-service/src/health/health.controller.ts` | Marked `@Public()`; stays unauthenticated. |
| `user-service/src/users/users.controller.ts` | Uses `@CurrentUser`; no client `keycloakId`; list/delete removed. |
| `user-service/src/users/users.service.ts` | `getOwnProfile` / `updateOwnProfile` ownership checks (`403`). |
| `user-service/src/users/dto/create-user.dto.ts` | Temporary `keycloakId` field removed. |
| `user-service/src/config/swagger.config.ts` | Bearer auth scheme documented (dev-only Swagger). |
| `infrastructure/keycloak/freshcart-realm.json` | Audience mapper on both frontend clients. |
| `scripts/configure-keycloak-audience.sh` | Idempotent mapper application to live Keycloak. |

## Manual verification

```bash
# 1. Apply audience mapper (needs Keycloak admin)
./scripts/configure-keycloak-audience.sh

# 2. Obtain a token for a realm user via PKCE (browser or scripted) and call the API
curl -i http://localhost:4001/health                                   # 200, no token
curl -i http://localhost:4001/api/v1/users/<uuid>                      # 401, no token
curl -i -H "Authorization: Bearer <access_token>" \
  http://localhost:4001/api/v1/users/<own-profile-uuid>                # 200
curl -i -H "Authorization: Bearer <access_token>" \
  http://localhost:4001/api/v1/users/<other-user-profile-uuid>         # 403
```

### Verification results so far

- `prettier --check`, `oxlint`, `bun run build` — all pass.
- Without token: `GET /api/v1/users/<uuid>` → `401 Missing bearer token.`
- Invalid token / `Basic` scheme: `401`; list and delete routes removed → `404`.
- `GET /health` without token → `200` (public).
- Swagger (development): `/docs` and `/docs-json` → `200`; security scheme
  `bearer` present; `CreateUserDto` no longer has `keycloakId`.
- End-to-end JWT guard checks against a temporary local JWKS issuer:
  - valid RS256 token (issuer + `aud=user-service` + unexpired) → guard passed
    (`404` from profile lookup, i.e. authenticated);
  - expired token → `401`;
  - wrong issuer → `401`;
  - wrong audience → `401`;
  - wrong algorithm (HS256) → `401`;
  - JWKS endpoint was fetched once across repeated verifications (resolver cached).

### Pending live Keycloak verification

- Apply the audience mapper, then obtain a real access token through the
  `freshcart-customer` PKCE flow for a temporary realm user and confirm
  own-profile access (`201`/`200`/`200`), cross-user rejection (`403`), and cleanup.
  This was blocked by auto mode (Keycloak admin writes).

## Security notes

- No passwords or client secrets are stored or accepted by the User Service.
- Access tokens are never logged; both missing and invalid tokens get generic 401s.
- `KEYCLOAK_ISSUER` and `KEYCLOAK_AUDIENCE` are validated at startup and always
  enforced during verification.
- Customers can only read/update their own profile; admins (`admin` realm role) can
  list, view, update, and delete profiles (see `docs/patterns/rbac.md`).
- Swagger remains available only in development and now documents the Bearer scheme.
