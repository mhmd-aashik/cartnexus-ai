# Keycloak in FreshCart AI

> **Status:** infrastructure configured, started, and manually verified: dedicated
> `keycloak_db` database/role provisioned, Keycloak 26.8.4 healthy, realm
> `freshcart`, roles and both PKCE clients imported. No frontend or service uses it
> yet. See "Current implementation status" at the end.

## Keycloak's responsibilities in FreshCart

Keycloak is the single identity and access management provider for FreshCart. It owns:

- **Authentication** — login, credentials, sessions, and the OpenID Connect endpoints.
- **Token issuance** — signed JWT access tokens and refresh tokens for the frontends.
- **Authorization data** — realm roles `customer` and `admin`, carried in tokens.
- **Administration** — the admin console and Admin REST API.

It does **not** own grocery data (profiles, orders, carts). Those stay in each
service's own PostgreSQL database.

## Authentication and authorization architecture

Two independent public frontends authenticate against one realm (`freshcart`) using
two separate OpenID Connect clients:

| App | Client ID | Port | Allowed role |
|---|---|---|---|
| Customer App | `freshcart-customer` | `localhost:3000` | `customer` |
| Admin App | `freshcart-admin` | `localhost:3001` | `admin` |

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as customer-app / admin-app
    participant KC as Keycloak :8081 (realm freshcart)
    participant Kong as Kong API Gateway (planned)
    participant Svc as NestJS microservice (planned)

    User->>App: Opens a protected view
    App->>KC: Authorization request (client_id, redirect_uri, PKCE code_challenge S256)
    KC->>User: Login page
    User->>KC: Credentials
    KC-->>App: Redirect to localhost:3000 or :3001 with authorization code
    App->>KC: Token request (code + code_verifier)
    KC-->>App: Access token (JWT) + refresh token
    App->>Kong: API request with Authorization: Bearer access token
    Kong->>KC: Fetch JWKS public keys (cached)
    Kong->>Kong: Verify signature, issuer, expiry, roles
    Kong->>Svc: Forward request with verified identity
    Svc-->>App: Response
    Note over App,KC: When the access token expires
    App->>KC: Refresh token grant
    KC-->>App: New access token (and rotated refresh token)
```

## Realm, client and role configuration

Configuration is imported at startup from
`infrastructure/keycloak/freshcart-realm.json`.

- **Realm:** `freshcart`, enabled, `sslRequired: external` (HTTP allowed for localhost).
- **Realm roles:**
  - `customer` — access to customer shopping features.
  - `admin` — access to admin features.
  - No default roles are configured, so a newly registered user does **not** receive
    `admin` (or any role) automatically. Role assignment is decided when registration
    is implemented.
- **Clients:** `freshcart-customer` and `freshcart-admin` are both:
  - OpenID Connect, **public clients** (no client secret; safe for browser apps);
  - **Standard (Authorization Code) Flow enabled**;
  - **Implicit flow disabled**;
  - **Direct access grants disabled** (no password grant);
  - **PKCE enforced with `S256`** (`pkce.code.challenge.method` attribute);
  - restricted to their own localhost redirect URIs (`http://localhost:3000/*` and
    `http://localhost:3001/*`) and web origins.

> **Review required:** these client settings (redirect URIs, web origins, public-client
> status, PKCE requirements, and whether any client should become confidential) are
> placeholders for the planned frontends and **must be reviewed when frontend
> authentication is implemented**. The current redirect URIs use a path wildcard on
> the localhost port; they should be narrowed to the exact callback paths once those
> routes exist.

The realm file contains no users, passwords, private keys, or client secrets.

## Planned JWT authentication flow

1. The browser app generates a PKCE `code_verifier` and sends its `S256` challenge
   with the authorization request to Keycloak.
2. The user authenticates in Keycloak; Keycloak redirects back with a one-time
   authorization code.
3. The app exchanges the code and `code_verifier` at the token endpoint
   (`/realms/freshcart/protocol/openid-connect/token`) for tokens.
4. The app calls FreshCart APIs with `Authorization: Bearer <access token>`.
5. The API gateway (later Kong) verifies the JWT against Keycloak's JWKS endpoint,
   checks issuer, expiry, and required realm role, then forwards the request.
6. Each microservice independently trusts the verified token claims; it does not
   call Keycloak per request.

All of steps 1–6 are planned; no frontend or service authentication code exists yet.

## Access token and refresh token responsibilities

- **Access token (JWT):** short-lived, sent with every API request. Carries the
  user's subject (`sub`), issuer, audience/azp, expiry, and realm roles. Services use
  it for authorization. It is not encrypted, so it must never contain secrets.
- **Refresh token:** longer-lived, stays with the client (browser), and is sent only
  to Keycloak's token endpoint to obtain a new access token. It is never sent to
  FreshCart APIs and is rotated/revoked by Keycloak.

## Separation between Keycloak and the User Service

| Concern | Owner |
|---|---|
| Credentials, login, sessions, tokens, roles | Keycloak |
| Customer profile data (name, addresses, preferences) | `user-service` |

`user-service` will store a profile keyed by Keycloak's `sub` claim. It never stores
passwords, never issues tokens, and never calls Keycloak's database. If a profile is
needed in a token, that is a deliberate claim-mapping decision made later.

## Future Kong integration

Kong is not configured yet. When it is added, the plan is for Kong to sit in front of
the microservices and:

- expose Keycloak's OIDC discovery/JWKS through its configuration (or validate tokens
  with a JWT/OIDC plugin);
- reject requests with missing, expired, or invalid tokens before they reach a
  service;
- optionally pass verified claims (subject, roles) downstream via headers.

Details (plugin choice, claim forwarding, service-to-service auth) are deferred to
the Kong task.

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `keycloak` service: `quay.io/keycloak/keycloak:26.8.4`, `start-dev --import-realm`, DB connection to `postgres:5432/keycloak_db`, bootstrap admin env vars, health check on management port 9000, localhost-only port 8081. |
| `infrastructure/keycloak/freshcart-realm.json` | Importable realm definition: realm `freshcart`, roles `customer`/`admin`, clients `freshcart-customer`/`freshcart-admin` with PKCE S256. No secrets. |
| `scripts/provision-keycloak-db.sh` | Idempotent provisioning: creates the `keycloak` role and `keycloak_db` database on the existing PostgreSQL container, without deleting data. |
| `scripts/sql/provision-keycloak-db.sql` | SQL executed by the provisioning script (`CREATE ROLE`/`CREATE DATABASE` only when missing, ownership and `PUBLIC` access revoked). |
| `.env.example` | Example `KEYCLOAK_ADMIN_USERNAME`, `KEYCLOAK_ADMIN_PASSWORD`, `KEYCLOAK_DB_USER`, `KEYCLOAK_DB_PASSWORD`. |

### Key configuration decisions

- **Image:** official `quay.io/keycloak/keycloak:26.8.4`, pinned, supports `linux/arm64`.
- **Dev mode:** command is `start-dev`, which listens on HTTP 8080 inside the
  container (published as `127.0.0.1:8081:8080` to avoid Kafka UI on 8080).
- **Database:** `KC_DB=postgres`, `KC_DB_URL=jdbc:postgresql://postgres:5432/keycloak_db`,
  using the dedicated `keycloak` role. Keycloak connects over the internal
  `freshcart_network`, not through the host port.
- **Bootstrap admin:** `KC_BOOTSTRAP_ADMIN_USERNAME` / `KC_BOOTSTRAP_ADMIN_PASSWORD`
  from `.env`; applied only on the first initialization.
- **Health check:** bash `/dev/tcp` GET to `127.0.0.1:9000/health/ready` expecting
  `200 OK` for the management interface (`KC_HEALTH_ENABLED=true`); the image has no
  curl/wget.
- **Startup order:** `depends_on: postgres: condition: service_healthy`.
- **Realm import:** the JSON file is mounted read-only at
  `/opt/keycloak/data/import/freshcart-realm.json` and loaded by `--import-realm`.

## Manual verification

```bash
# 1. Provision the dedicated PostgreSQL role and database (idempotent, data-safe)
./scripts/provision-keycloak-db.sh

# Verify role and database
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\du keycloak"'
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\l keycloak_db"'
docker compose exec -T postgres sh -c 'PGPASSWORD="$1" psql -U keycloak -d keycloak_db -c "SELECT current_database(), current_user;"' _ "$KEYCLOAK_DB_PASSWORD"

# 2. Start Keycloak (starts its PostgreSQL dependency if needed)
docker compose up -d keycloak
docker compose ps
docker inspect --format '{{.State.Health.Status}}' freshcart-keycloak

# 3. Admin console is reachable
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8081/admin/

# 4. Realm exists
curl -s http://localhost:8081/realms/freshcart | python3 -m json.tool

# 5. OpenID Connect discovery document
curl -s http://localhost:8081/realms/freshcart/.well-known/openid-configuration | python3 -m json.tool

# 6. Roles and clients through the Admin REST API
TOKEN=$(curl -s -X POST http://localhost:8081/realms/master/protocol/openid-connect/token \
  -d client_id=admin-cli -d grant_type=password \
  -d username="$KEYCLOAK_ADMIN_USERNAME" -d password="$KEYCLOAK_ADMIN_PASSWORD" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8081/admin/realms/freshcart/roles | python3 -m json.tool
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8081/admin/realms/freshcart/clients | python3 -m json.tool
```

## Production security limitations

The local setup is deliberately minimal and unsuitable for production:

- **`start-dev` only:** plain HTTP, relaxed hostname/TLS checks, no startup
  optimization, and dev defaults. Production must run `start` (or optimized mode)
  behind TLS with an explicit hostname.
- **No TLS:** traffic between browser/app and Keycloak is unencrypted on localhost.
- **Bootstrap admin credentials in `.env`:** production requires a real secret store
  and rotation; the bootstrap admin should be replaced/disabled after setup.
- **Single instance, no clustering/HA:** no shared cache or session tuning.
- **No email, SMTP, password policy or MFA** is configured in the realm.
- **Wildcard localhost redirect URIs:** convenient for development, too broad for
  production; must be exact HTTPS URLs per client.
- **Public clients:** appropriate for browser SPAs with PKCE; any confidential client
  (backend service) would need its own secret handling.
- **Admin REST API reachable over HTTP** on localhost; no reverse proxy hardening or
  rate limiting (Kong integration pending).
- **No database connection encryption** (`sslmode`) between Keycloak and PostgreSQL.

## Current implementation status

- **Implemented (files):** pinned Keycloak 26.8.4 compose service with dev mode,
  localhost host port 8081, dedicated DB connection, health check, PostgreSQL
  dependency and `freshcart` network; importable realm JSON with roles `customer`
  and `admin` and PKCE public clients `freshcart-customer`/`freshcart-admin`;
  idempotent DB provisioning script; `.env.example` entries.
- **Verified:** `scripts/provision-keycloak-db.sh` created role `keycloak` and
  database `keycloak_db` (owned by `keycloak`, `PUBLIC` access revoked); Keycloak
  started `healthy` on `127.0.0.1:8081->8080` with timezone `Asia/Dubai`; realm
  `freshcart` imported (`Realm 'freshcart' imported`) and served at
  `/realms/freshcart`; `/admin/` redirects to `/admin/master/console/` (HTTP 200);
  discovery document returns issuer `http://localhost:8081/realms/freshcart` with
  `code_challenge_methods_supported: ['plain', 'S256']`; the Keycloak database
  contains realm roles `customer` and `admin` and clients `freshcart-customer` and
  `freshcart-admin` (public, standard flow enabled, implicit and direct access
  grants disabled, `pkce.code.challenge.method=S256`).
- **Not implemented:** Kong integration, frontend login/registration, JWT validation
  in services, any custom themes, per-service client credentials.
