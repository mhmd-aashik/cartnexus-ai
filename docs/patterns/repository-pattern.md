# Repository Pattern — User Service

> **Status:** repository interface, Drizzle implementation, and NestJS DI wiring are
> implemented. No business service or HTTP endpoint consumes it yet.

## Why FreshCart uses this pattern

The User Service talks to its own `user_db` database. Without a boundary, Drizzle
query code and SQL details would spread through controllers and services, making the
schema hard to change and business rules hard to follow. All database access for the
`users` table goes through one repository, so:

- Drizzle ORM and SQL stay inside a single implementation file;
- the rest of the service depends on a small typed `UserRepository` interface;
- database constraints (unique `email` and `keycloak_id`) remain the source of truth
  and their errors propagate instead of being hidden;
- the persistence choice can change without rewriting business logic.

## How it separates database access from business logic

- Business code will inject the `USER_REPOSITORY` token and call typed methods
  (`create`, `findById`, …); it never imports Drizzle or builds queries.
- `DrizzleUserRepository` implements the interface using `DatabaseService.db` (the
  shared pg pool + Drizzle instance) and the `users` schema.
- `UsersModule` binds the token to the implementation:
  `{ provide: USER_REPOSITORY, useClass: DrizzleUserRepository }`, and exports it.
- Inputs and outputs use schema-derived types (`NewUser`, `User`) plus narrow
  pagination and update types, so TypeScript checks every call.

```mermaid
flowchart LR
  caller["Future UsersService / controller<br/>(not implemented)"]
  iface["UserRepository interface<br/>(USER_REPOSITORY token)"]
  impl["DrizzleUserRepository"]
  db]["user_db.users"]
  base["DatabaseService<br/>pg Pool + Drizzle"]

  caller -->|"inject USER_REPOSITORY"| iface
  iface -.->|useClass| impl
  impl -->|queries| db
  impl -->|uses| base
```

## Implementation files

| File | Role |
|---|---|
| `user-service/src/users/user.repository.ts` | `UserRepository` interface, `USER_REPOSITORY` injection token, `PaginationParams`, `PaginatedUsers`, `UpdateUserInput`. |
| `user-service/src/users/drizzle-user.repository.ts` | Drizzle ORM implementation of all repository methods; sets `updatedAt` on update. |
| `user-service/src/users/users.module.ts` | `UsersModule`: registers and exports the repository provider. |
| `user-service/src/app.module.ts` | Imports `UsersModule`. |
| `user-service/src/database/schema/users.schema.ts` | `users` table and `User` / `NewUser` types used by the interface. |

### Repository methods

| Method | Behaviour |
|---|---|
| `create(input)` | Inserts a row with `NewUser` values and returns the created `User`. |
| `findById(id)` | Returns the user by UUID or `null`. |
| `findByEmail(email)` | Returns the user by unique email or `null`. |
| `findByKeycloakId(keycloakId)` | Returns the user by the unique Keycloak subject or `null`. |
| `findAll({ page, pageSize })` | Returns paginated items (newest first) plus total count. |
| `update(id, input)` | Updates allowed profile fields and sets `updatedAt = new Date()`; returns updated user or `null`. |
| `delete(id)` | Deletes by id; returns whether a row was removed. |

`keycloakId` is intentionally not part of `UpdateUserInput`: rebinding a profile to a
different identity is not a profile edit.

## Current implementation status

- **Implemented:** `UsersModule`, `UserRepository` interface + token, Drizzle
  implementation of all seven methods, DI registration in `AppModule`.
- **Verified:** TypeScript compilation, lint/format, and NestJS application
  initialization (all modules including `UsersModule` initialize at startup).
- **Not implemented:** `UsersService` business logic, controllers/HTTP endpoints,
  Keycloak integration, automated tests.
