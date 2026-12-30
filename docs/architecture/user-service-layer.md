# User Service Layer

> **Status:** `UsersService` is implemented and registered in `UsersModule`, and used
> by `UsersController` (`/api/v1/users`). See `user-profile-api.md`.

## Responsibility

`UsersService` holds the User Service's business rules for customer profiles. It
does not touch Drizzle or SQL; every database operation goes through the injected
`UserRepository` (token `USER_REPOSITORY`).

- create a profile (`createProfile`)
- fetch by id (`getProfileById`) or Keycloak subject (`getProfileByKeycloakId`)
- list profiles with validated pagination (`getProfiles`)
- update mutable profile fields (`updateProfile`)
- delete a profile (`deleteProfile`)

## Interaction with the repository

```mermaid
flowchart LR
  controller["Future UsersController<br/>(not implemented)"]
  service["UsersService"]
  token["USER_REPOSITORY"]
  repo["DrizzleUserRepository"]
  db[(user_db.users)]

  controller -.->|"injects"| service
  service -->|"method calls"| token
  token -.->|useClass| repo
  repo -->|queries| db
```

- `UsersService` is `@Injectable()` and receives the repository via
  `@Inject(USER_REPOSITORY)`.
- `UsersModule` provides both the repository binding and `UsersService`, and exports
  both so a future controller can inject the service.
- The service returns schema-typed `User` / `PaginatedUsers` values and never
  exposes database errors directly.

## Business rules

| Rule | Implementation |
|---|---|
| Duplicate email or Keycloak ID | The database unique constraints remain authoritative. PostgreSQL unique-violation `23505` is caught and converted to `ConflictException` (HTTP 409) in `createProfile` and `updateProfile`. |
| Missing profile | `NotFoundException` (HTTP 404) for unknown id/Keycloak ID on reads, `null` update result, or failed delete. |
| Immutable identity fields | `updateProfile` rejects inputs containing `id` or `keycloakId` with `BadRequestException`; the typed `UpdateUserInput` already excludes them, and the runtime check also blocks untyped/extra fields. |
| Pagination limits | `getProfiles` defaults `page=1`, `pageSize=20`; rejects non-integers, `page < 1`, and `pageSize` outside `1..100` with `BadRequestException`. |
| `updatedAt` | Set by the repository during `update`. |

## Files

| File | Role |
|---|---|
| `user-service/src/users/users.service.ts` | Business rules and orchestration over the repository. |
| `user-service/src/users/user.repository.ts` | Repository interface, token, pagination/update types. |
| `user-service/src/users/drizzle-user.repository.ts` | Drizzle implementation (all SQL lives here). |
| `user-service/src/users/users.module.ts` | Registers and exports `UsersService` and `USER_REPOSITORY`. |

## Current implementation status

- **Implemented:** `UsersService` with all six methods, conflict/not-found/validation handling, module registration.
- **Verified:** TypeScript build, lint/format, NestJS dependency initialization.
- **Not implemented:** verified Keycloak identity (temporary client `keycloakId` still accepted by the API), automated tests.
