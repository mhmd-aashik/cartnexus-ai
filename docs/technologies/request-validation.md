# Request Validation in FreshCart AI

> **Status:** DTOs and the global `ValidationPipe` are configured in the User
> Service; no controller exists yet, so HTTP requests do not reach them yet.

## How the libraries are used in FreshCart

- **`class-validator`** — declares validation rules as decorators on DTO classes
  (`@IsEmail`, `@IsNotEmpty`, `@MaxLength`, `@IsInt`, `@Min`, `@Max`, `@Matches`).
- **`class-transformer`** — turns plain request payloads/query strings into typed
  DTO instances; `@Type(() => Number)` explicitly converts pagination query strings
  to numbers before validation.
- **`ValidationPipe`** — registered globally in `user-service/src/main.ts`, so every
  future controller in the User Service validates input the same way:

  | Option | Value | Effect |
  |---|---|---|
  | `whitelist` | `true` | Strips properties that have no validation decorators. |
  | `forbidNonWhitelisted` | `true` | Rejects (HTTP 400) any unknown property instead of silently stripping it. |
  | `transform` | `true` | Returns transformed DTO class instances to controllers. |

```mermaid
flowchart LR
  req["HTTP body / query (plain object)"] --> pipe["Global ValidationPipe"]
  pipe -->|class-transformer| dto["DTO instance<br/>(typed, numbers converted)"]
  dto -->|class-validator| ok{"valid?"}
  ok -->|no| bad["400 Bad Request"]
  ok -->|yes| ctrl["Controller (not implemented yet)"]
```

## DTO files

| File | Fields and rules |
|---|---|
| `user-service/src/users/dto/create-user.dto.ts` | `email` required, valid email, max 255; `firstName` and `lastName` required non-empty strings, max 100; `phone` optional string matching `^\+?[\d\s()-]{7,30}$`. `keycloakId` is a temporary local-development input (non-empty string, max 255) until verified JWT identity replaces it; no `id`. |
| `user-service/src/users/dto/update-user.dto.ts` | `email`, `firstName`, `lastName`, `phone` all optional with the same rules; `phone` may be `null`. No `id`, `keycloakId`, or other identity field — `forbidNonWhitelisted` rejects requests that send them. Keycloak identity will come from a verified token, never client input. |
| `user-service/src/users/dto/pagination.dto.ts` | `page` optional integer `>= 1`, default `1`; `pageSize` optional integer `1..100`, default `20`; both use `@Type(() => Number)` for explicit numeric transformation. |

## Implementation files

| File | Role |
|---|---|
| `user-service/src/users/dto/create-user.dto.ts` | Profile creation input. |
| `user-service/src/users/dto/update-user.dto.ts` | Profile update input (mutable fields only). |
| `user-service/src/users/dto/pagination.dto.ts` | Paginated list query input. |
| `user-service/src/main.ts` | Global `ValidationPipe` configuration. |

The limits match `UsersService` (`page >= 1`, `pageSize` up to 100, default 20), so
DTO validation and service business rules agree.

## Current implementation status

- **Implemented:** three DTOs with class-validator rules and class-transformer
  numeric conversion; global `ValidationPipe` with the three options above.
- **Verified:** TypeScript build, format, lint, application startup; DTO rules
  checked manually with `class-validator`/`class-transformer`.
- **Not implemented:** controllers/routes that bind these DTOs, Swagger docs,
  Keycloak identity source for `keycloakId`.
