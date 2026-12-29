# Kafbat UI in FreshCart AI

> **Status:** infrastructure only. The UI runs and can inspect Kafka, but no
> FreshCart service produces or consumes events yet.

## Responsibilities in FreshCart

Kafbat UI is a read-only dashboard over the local Kafka broker. It exists so we can
**see** asynchronous communication instead of guessing from service logs:

- Which topics exist and how many partitions they have.
- What messages (JSON events) were written to a topic and when.
- Which consumer groups are connected and how far behind they are (consumer lag).

It does not store data, does not run business logic, and is not part of any request
path. Stopping it changes nothing about Kafka or the services.

## Where it sits in the architecture

```mermaid
flowchart LR
  browser[Developer browser] -->|http://localhost:8080| ui[kafka-ui container]
  ui -->|kafka:29092<br/>freshcart_network| kafka[(Kafka broker)]
  services[Order / Inventory /<br/>Payment / Notification] -.->|planned produce/consume| kafka
  kafka -.->|inspected by| ui
```

The UI is a normal client on the internal listener, just like a future service will
be.

## Dashboard access

- URL: <http://localhost:8080>
- Cluster name in the UI: **`freshcart-local`**
- Bound to `127.0.0.1:8080` only — not reachable from other machines.

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `kafka-ui` service: `ghcr.io/kafbat/kafka-ui:v1.5.1`, cluster name, bootstrap server `kafka:29092`, read-only mode, dynamic config disabled, localhost-only port, `depends_on` Kafka `service_healthy`, `freshcart` network. |
| `docs/technologies/kafka-ui.md` | This document. |

No `.env` entries are needed.

### Key configuration decisions

- **Image:** `ghcr.io/kafbat/kafka-ui:v1.5.1` — pinned, supports `linux/arm64`.
- **Internal listener:** `KAFKA_CLUSTERS_0_BOOTSTRAPSERVERS=kafka:29092`; the
  container resolves `kafka` on `freshcart_network`.
- **Read-only mode:** `KAFKA_CLUSTERS_0_READONLY=true` blocks mutating API calls.
- **Dynamic configuration disabled:** `DYNAMIC_CONFIG_ENABLED=false`; Compose is
  the only place clusters are defined.
- **Startup ordering:** waits for Kafka's `service_healthy` condition.
- **Localhost binding:** `127.0.0.1:8080:8080`.

## How to inspect topics, partitions and messages

In the dashboard (cluster `freshcart-local`):

1. **Topics** lists every topic with partition count and replication factor.
2. Open a topic to see its **partitions**, offsets, and retention configuration.
3. Open a partition or use **Messages** to read records, with JSON formatting and
   filtering by offset or timestamp.

The same data is available through its local API (useful without a browser):

```bash
curl http://localhost:8080/api/clusters
curl http://localhost:8080/api/clusters/freshcart-local/topics
```

## How to inspect consumer groups and consumer lag

In the dashboard, open **Consumers** for cluster `freshcart-local`:

- Each consumer group shows its members and the topics/partitions it reads.
- **Lag** is the difference between the partition's latest offset and the group's
  committed offset. Growing lag means a consumer is slower than the producers.
- Per-partition details show which member owns each partition.

This is the first place to look when an order event was published but the expected
reaction (stock reservation, payment, notification) has not happened.

## Debugging order, inventory, payment and notification events

Planned flow to watch once the services exist:

1. A customer places an order → `order-service` publishes `order.created`.
   Check the topic's newest message contains the expected order ID and payload.
2. `inventory-service` consumes it → publishes `inventory.reserved` or
   `inventory.reservation-failed`. Check the consumer group offset advanced and
   that the outcome event appeared.
3. `payment-service` publishes `payment.succeeded` or `payment.failed`.
4. `order-service` consumes the outcomes and moves the order to confirmed or
   cancelled.
5. `notification-service` consumes the same events; lag shows whether customer
   notifications are delayed.
6. If a message never appears, compare producer activity with each consumer group's
   committed offset to find where the chain stopped.

All of this is planned; these topics and groups do not exist yet.

## Security limitations of the local configuration

- **No authentication:** `auth.type` is the image default (`DISABLED`); anyone who
  can reach port 8080 gets the dashboard.
- **Localhost binding is the main control:** because the port is published only on
  `127.0.0.1`, other machines cannot reach it.
- **Read-only is not a security boundary:** it prevents accidental mutations through
  the UI API, but it is a UI feature, not network security.
- **Plaintext Kafka connection:** the UI talks to Kafka over the unauthenticated
  internal listener; acceptable only on the local Docker network.
- **No Schema Registry:** message payloads are shown as raw JSON with no schema
  validation or contract enforcement.
- Not intended for shared or production environments.

## Manual verification

```bash
# Start the UI (its Kafka dependency is already running or will start first)
docker compose up -d kafka-ui

# Container running
docker compose ps kafka-ui

# Dashboard HTTP endpoint
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/

# Cluster connectivity and visible topics via the UI's API
curl -s http://localhost:8080/api/clusters
curl -s http://localhost:8080/api/clusters/freshcart-local/topics

# Kafka and other infrastructure unaffected
docker inspect --format '{{.Name}} {{.State.Status}} {{.State.Health.Status}}' \
  freshcart-kafka freshcart-system-design-postgres freshcart-redis
```

## Current implementation status

- **Implemented:** pinned Kafbat UI 1.5.1 container, cluster `freshcart-local`
  connected to `kafka:29092`, read-only mode, dynamic config disabled, localhost-only
  port 8080, waits for Kafka health, on `freshcart_network`.
- **Verified:** container startup, HTTP dashboard endpoint, API cluster connectivity,
  visible Kafka topics, Kafka/PostgreSQL/Redis unaffected.
- **Not implemented:** browser-based inspection was not performed (no browser was
  opened); no service events, topics, or consumer groups exist yet.
