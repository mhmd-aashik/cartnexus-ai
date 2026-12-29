# FreshCart AI — Project Rules

FreshCart AI is an enterprise engineering learning project. These rules apply to every
task, without exception. When a request conflicts with these rules, stop and ask the
developer before proceeding.

## Scope and Architecture

- Strict five-hour development timebox for the project.
- Eight independent NestJS microservices.
- Two independent Next.js frontend applications.
- 30+ enterprise technologies in the learning roadmap.
- Minimal grocery business logic — keep domain functionality deliberately small.
- Planned platform technologies (not yet implemented):
  - Keycloak for authentication.
  - Kong API Gateway.
  - Apache Kafka for messaging.
  - PostgreSQL, Drizzle ORM, and Redis for persistence and caching.
  - OpenRouter-powered AI Service with RAG and tool calling.

## Independent Project Structure

- Each backend service is a completely independent NestJS project.
- Each frontend is a completely independent Next.js project.
- Each application independently manages its own dependencies, lockfile,
  configuration, source code, Dockerfile, and build process.
- Do not use Nx, Turborepo, NestJS monorepo mode, package workspaces, or shared
  runtime packages.
- Do not create a root-level `package.json`.
- Do not import source code across services; services communicate only through
  explicitly defined APIs and events when required.

### Root-Level Directories

| Directory | Role |
|---|---|
| `customer-app/` | Independent Next.js customer frontend. |
| `admin-app/` | Independent Next.js admin frontend. |
| `user-service/` | Independent NestJS user microservice. |
| `catalogue-service/` | Independent NestJS catalogue microservice. |
| `cart-service/` | Independent NestJS cart microservice. |
| `inventory-service/` | Independent NestJS inventory microservice. |
| `order-service/` | Independent NestJS order microservice. |
| `payment-service/` | Independent NestJS payment microservice. |
| `notification-service/` | Independent NestJS notification microservice. |
| `ai-service/` | Independent NestJS AI microservice (OpenRouter, RAG, tool calling). |
| `infrastructure/` | Infrastructure configuration (Docker, gateway, etc.). |
| `docs/` | Project-specific documentation, including technology documentation. |
| `scripts/` | Project utility scripts. |

## Documentation and Code Comments

- Write meaningful educational code comments that explain the why, not just the what.
- Keep technology documentation separate from project documentation: each technology
  gets its own project-specific document.
- Clearly report blockers and incomplete integrations as soon as they are known.
- Never claim an unverified integration is working. Only report what has been verified
  manually.

### Commenting Standard

- Keep comments short: one line wherever possible.
- Keep meaningful architectural and business explanations.
- Remove redundant, obvious, and generic tutorial-style comments.
- Preserve important security warnings in comments.
- Keep detailed explanations in the Markdown documentation, not in code comments.
- Apply the same rules to TypeScript, YAML, Docker Compose, scripts, and all
  configuration files.

## Dependencies

- Install packages only when required by the current implementation.
- Explain why each package is needed before installing it.
- Do not install packages speculatively or in advance of the task that needs them.

## Development Process

- Complete one technology, service, or feature at a time.
- Never implement future tasks without explicit approval from the developer.
- Never execute Git staging, commits, or pushes. The developer commits manually.
- Manual verification after each implementation.
- No Vitest or Playwright in this project.
