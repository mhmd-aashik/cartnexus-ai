# User Database Schema

> **Status:** `users` table schema and initial SQL migration generated with Drizzle
> Kit. The migration has **not** been applied to any database.

## Why Keycloak identity is stored separately from the customer profile

Keycloak is FreshCart's identity provider: it owns credentials, login, sessions,
tokens, and roles (`customer`, `admin`). The `user_db.users` table owns only the
grocery-domain profile. The two are linked by `keycloak_id`, Keycloak's immutable
subject (`sub`) claim.

Keeping them separate means:

- credentials, password hashes, sessions and tokens never exist in `user_db`;
- the profile schema does not depend on Keycloak's internal tables (no cross-database
  joins or shared migrations);
- identity lifecycle (account deletion, password reset, role change) is handled in
  Keycloak without touching profile tables;
- profile data can evolve independently of authentication.

The `users` row stores `keycloak_id` as a plain external reference string, not a
credential. If a Keycloak user is removed, an orphaned profile can be handled
deliberately later (cleanup rule not yet implemented).

## Table: `users`

| Column | Type | Null | Key / default | Why it exists in FreshCart |
|---|---|---|---|---|
| `id` | `uuid` | no | PK, `gen_random_uuid()` | Internal stable identifier for the profile; lets other tables reference a profile without exposing email or Keycloak IDs. |
| `keycloak_id` | `varchar(255)` | no | UNIQUE | Keycloak `sub` claim linking this profile to the authenticated user; one profile per Keycloak identity. Not a password or token. |
| `email` | `varchar(255)` | no | UNIQUE | Customer contact email used by the profile; unique so two profiles cannot claim the same address. Keycloak remains authoritative for login email. |
| `first_name` | `varchar(100)` | no | | Customer's first name for display and greetings. |
| `last_name` | `varchar(100)` | no | | Customer's last name for display and receipts. |
| `phone` | `varchar(30)` | yes | | Optional contact number for delivery/notifications; nullable because it is not required. |
| `created_at` | `timestamptz` | no | default `now()` | When the profile was created (audit). |
| `updated_at` | `timestamptz` | no | default `now()` | When the profile was last changed; must be set by the application on updates (no DB trigger). |

Both unique constraints create indexes on `keycloak_id` and `email`; no additional
indexes exist yet.

## Files implementing the schema

| File | Role |
|---|---|
| `user-service/src/database/schema/users.schema.ts` | Defines the `users` `pgTable` and exports `User` / `NewUser` types. |
| `user-service/src/database/schema.ts` | Schema entry point re-exporting `users.schema.ts` for Drizzle Kit and future imports. |
| `user-service/drizzle.config.ts` | Drizzle Kit config (`dialect: postgresql`, schema entry, `out: ./drizzle`, `DATABASE_URL`). |
| `user-service/drizzle/0000_init.sql` | Generated initial migration (plus `meta/0000_snapshot.json` and `meta/_journal.json`). |

## Migrations

The initial migration was generated offline with:

```bash
cd user-service
bunx drizzle-kit generate --name init
```

It emits:

```sql
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"keycloak_id" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"first_name" varchar(100) NOT NULL,
	"last_name" varchar(100) NOT NULL,
	"phone" varchar(30),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_keycloak_id_unique" UNIQUE("keycloak_id"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
```

The migration is intentionally **not executed** during this step. When it is time to
apply it: provision `user_db`/`user_service` if not already done
(`scripts/provision-user-db.sh`), then run `bunx drizzle-kit migrate` from
`user-service/` with a valid `DATABASE_URL`.

## Current status

- **Implemented:** `users` Drizzle schema with types, schema re-export, Drizzle Kit
  discovery, initial migration SQL generated.
- **Not applied:** no table exists in `user_db` yet; no CRUD endpoints or
  authentication logic.
