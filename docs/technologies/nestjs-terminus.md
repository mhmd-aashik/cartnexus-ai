# NestJS Terminus Health Checks

> **Status:** `@nestjs/terminus` powers `/health/live` and `/health/ready` in the
> User Service; Docker uses `/health/ready` for its container health check. All
> probes verified, including a simulated PostgreSQL outage and recovery.

## Health endpoints in FreshCart

All health routes are public (`@Public()`), throttling-exempt (`@SkipThrottle()`),
unversioned (`VERSION_NEUTRAL`) and outside the `/api` prefix and Kong routing.

| Route | Implementation | External dependency | Success |
|---|---|---|---|
| `GET /health` | Existing manual liveness-style endpoint (unchanged) | none | `200` `{status, service, timestamp}` |
| `GET /health/live` | `HealthCheckService.check([])` | **none** | `200` `{"status":"ok","info":{},"error":{},"details":{}}` |
| `GET /health/ready` | `HealthCheckService.check([database])` | PostgreSQL `SELECT 1` (2s timeout) | `200` with `database.status = up`; `503` when DB unavailable |

### Readiness dependency verification

`DatabaseHealthIndicator` uses Terminus `HealthIndicatorService.check('database')`:

- executes `DatabaseService.checkConnection()` (`SELECT 1`) inside `.attempt(...)`;
- wraps it in `.withTimeout(2000)` — a bounded 2-second database check timeout;
- failures are replaced with a sanitized message `Database check failed` so
  credentials, hosts, ports and driver errors never appear in the response.

Failure response (HTTP `503`, Terminus payload preserved):

```json
{
  "status": "error",
  "info": {},
  "error": {
    "database": {
      "message": "Database check failed",
      "responseTime": 2,
      "status": "down"
    }
  },
  "details": {
    "database": {
      "message": "Database check failed",
      "responseTime": 2,
      "status": "down"
    }
  }
}
```

The global exception filter detects this Terminus payload and returns it unchanged
instead of converting it to the generic 5xx error body; the correlation ID header
is still set by the middleware.

`DatabaseService` also attaches a `pool.on('error')` handler (logging a sanitized
warn line) so a PostgreSQL outage does not crash the process — liveness stays `200`
while readiness reports `503`.

## Docker integration

- `user-service/Dockerfile` health check now probes readiness:
  `wget -q -O /dev/null "http://127.0.0.1:${PORT:-4001}/health/ready" || exit 1`.
- Docker Compose inherits this image healthcheck for `freshcart-user-service`;
  container reports `healthy` only when PostgreSQL is reachable.
- The existing `/health` endpoint remains available for simple liveness checks and
  backward compatibility.

## Future Kubernetes usage

No Kubernetes manifests exist yet. When added, the User Service can use:

```yaml
livenessProbe:
  httpGet: { path: /health/live, port: 4001 }
readinessProbe:
  httpGet: { path: /health/ready, port: 4001 }
```

- Liveness intentionally avoids external dependencies so a temporary DB outage does
  not cause restart loops.
- Readiness fails during DB unavailability so Kubernetes stops routing traffic to
  the pod until `SELECT 1` succeeds again.

## Implementation files

| File | Role |
|---|---|
| `user-service/src/health/database-health.indicator.ts` | Terminus indicator: `SELECT 1` attempt with 2s timeout and sanitized failure message. |
| `user-service/src/health/health.controller.ts` | `/health`, `/health/live`, `/health/ready` endpoints. |
| `user-service/src/health/health.module.ts` | Imports `TerminusModule` + `DatabaseModule`, provides `DatabaseHealthIndicator`. |
| `user-service/src/main.ts` | Excludes `health/live` and `health/ready` from the global `api` prefix. |
| `user-service/src/common/filters/global-exception.filter.ts` | Preserves Terminus 503 payloads. |
| `user-service/src/database/database.service.ts` | Pool `error` handler prevents crash during DB outage. |
| `user-service/Dockerfile` | Health check targets `/health/ready`. |

## Manual verification results (actual)

Verified with a temporary PostgreSQL container (shared infrastructure untouched):

- With DB available:
  - `GET /health/live` → `200` `{"status":"ok","info":{},"error":{},"details":{}}`
  - `GET /health/ready` → `200`
    `{"status":"ok","info":{"database":{"responseTime":2,"status":"up"}},"error":{},"details":{"database":{"responseTime":2,"status":"up"}}}`
  - `GET /health` → `200` legacy `{status, service, timestamp}` (unchanged)
  - `/api/health/live`, `/api/health/ready` → `404` (no prefix/versioning)
- Temporary PostgreSQL stopped (simulated outage):
  - `GET /health/ready` → `503` in ~0.04s with the sanitized Terminus payload above
  - `GET /health/live` → `200` (unaffected)
  - `GET /health` → `200`
  - Pino logged sanitized `Database pool error: terminating connection due to
    administrator command` (no crash)
- PostgreSQL restarted: `GET /health/ready` recovered to `200` with `database.status: up`.
- Throttling: with `THROTTLE_LIMIT=1`, `/health/live` and `/health/ready` called
  twice each → all `200`; protected route request 2 → `429`.
- Docker: image rebuilt; `Config.Healthcheck` targets `/health/ready`; container
  `freshcart-user-service` healthy; host `health/live`/`health/ready` → `200`;
  through Kong `/health`, `/health/live`, `/health/ready` → `404`.
- `prettier --check`, `oxlint`, `bun run build` pass.

## Limitations

- Readiness only checks PostgreSQL; no Redis/Kafka checks yet (not integrated).
- Timeout is fixed at 2000 ms (not configurable via env).
- No Kubernetes manifests/probe configuration committed yet.
