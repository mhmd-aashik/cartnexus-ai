# Apache Kafka in FreshCart AI

> **Status:** infrastructure only. Kafka runs locally; no service produces or consumes
> events yet. Everything described under "Planned integrations" is designed, not built.

## Why FreshCart needs Kafka

FreshCart is built from independent microservices that must never import each other's
code. Some steps in a grocery order are naturally asynchronous and span services:
placing an order must reserve stock, take payment, and notify the customer. Calling
those services directly in a chain would make one slow or down service break the whole
checkout and couple their deployments.

Kafka lets the owning service publish a fact ("an order was placed") once, and lets
interested services react on their own time. Events are retained on disk, so a
consumer that is temporarily down can catch up instead of losing work.

## Services that need Kafka

| Service | Role | Planned responsibility |
|---|---|---|
| `order-service` | Producer / consumer | Publishes `order.created`; consumes stock-reservation and payment outcomes to move the order to confirmed or cancelled. |
| `inventory-service` | Consumer / producer | Consumes `order.created` to reserve stock, publishes `inventory.reserved` or `inventory.reservation-failed`. |
| `payment-service` | Consumer / producer | Consumes `order.created` (or reservation success) to charge, publishes `payment.succeeded` or `payment.failed`. |
| `notification-service` | Consumer | Consumes order, payment, and inventory events and sends customer notifications. |

`user-service`, `catalogue-service`, `cart-service`, `ai-service`, and the frontends
are not planned Kafka participants at this stage.

## How services will communicate asynchronously

1. A service performs its own work and writes the business fact as an event to a
   topic.
2. Consumers read the topic independently; the producer does not wait for them.
3. Consumers must be idempotent, because Kafka delivers at least once and events may
   be replayed.
4. Ownership stays clear: only the owning service writes to its own topics. Other
   services read and react; they never write to another service's topic.

### Planned event topics

These topics do not exist yet and will be created explicitly (auto-creation is
disabled) when each service is implemented.

| Topic | Produced by | Consumed by | Purpose |
|---|---|---|---|
| `order.created` | `order-service` | `inventory-service`, `payment-service`, `notification-service` | A customer placed an order. |
| `inventory.reserved` | `inventory-service` | `order-service` | Stock was reserved for the order. |
| `inventory.reservation-failed` | `inventory-service` | `order-service`, `notification-service` | Stock could not be reserved. |
| `payment.succeeded` | `payment-service` | `order-service`, `notification-service` | Payment completed. |
| `payment.failed` | `payment-service` | `order-service`, `notification-service` | Payment was declined. |

## Where Kafka sits in the architecture

```mermaid
flowchart LR
  customer[Customer App] -->|HTTP API| order[order-service]
  order -->|publish order.created| kafka[(Kafka<br/>single KRaft broker)]

  kafka -->|order.created| inventory[inventory-service]
  kafka -->|order.created| payment[payment-service]
  kafka -->|order.created| notify[notification-service]

  inventory -->|publish inventory.reserved /<br/>inventory.reservation-failed| kafka
  payment -->|publish payment.succeeded /<br/>payment.failed| kafka

  kafka -->|reservation + payment outcomes| order
  kafka -->|outcomes| notify

  order -.->|own PostgreSQL db| pg[(PostgreSQL)]
  inventory -.->|own PostgreSQL db| pg
  payment -.->|own PostgreSQL db| pg
```

Solid arrows are planned Kafka flows; dashed arrows are each service's private
database. No arrow crosses between service codebases.

## Internal and external connection addresses

| Client | Bootstrap address | Listener |
|---|---|---|
| Containers on `freshcart_network` (NestJS services) | `kafka:29092` | `PLAINTEXT` |
| Applications running on the host machine | `localhost:9092` | `PLAINTEXT_HOST` |
| KRaft controller quorum (internal) | `kafka:29093` | `CONTROLLER` (not published) |

The two client listeners exist because Kafka advertises addresses that clients must
be able to resolve. Containers resolve `kafka`; host processes resolve `localhost`.
Only `127.0.0.1:9092` is published to the host.

## Configuration files

| Path | Purpose |
|---|---|
| `docker-compose.yml` | `kafka` service: `apache/kafka:4.4.0`, KRaft broker+controller, listeners, fixed `CLUSTER_ID`, replication factor 1, auto-topic creation disabled, health check, volume, `freshcart` network. |
| `docs/technologies/kafka.md` | This document. |

No `.env` entries are needed: the local broker uses plaintext listeners and no
credentials.

### Key configuration decisions

- **Image:** `apache/kafka:4.4.0` — official Apache Kafka image, pinned, supports
  `linux/arm64`.
- **KRaft only:** `KAFKA_PROCESS_ROLES=broker,controller`, no ZooKeeper container.
- **Combined roles locally:** one node acts as both broker and controller.
- **Stable cluster ID:** `CLUSTER_ID=PQhiRj2dR5er1wlXrU3E0Q` so the metadata log on
  the volume is accepted across restarts.
- **Single-broker replication:** internal topics use replication factor 1 and min ISR 1.
- **Auto topic creation disabled:** `KAFKA_AUTO_CREATE_TOPICS_ENABLE=false`; topics
  are created deliberately.
- **Persistent storage:** named volume `freshcart_kafka_data` mounted at
  `/var/lib/kafka/data` (the image's declared data volume) via `KAFKA_LOG_DIRS`.
- **Health check:** `/opt/kafka/bin/kafka-broker-api-versions.sh` against
  `localhost:9092`.

## Limitations of the local single-broker configuration

- **No fault tolerance:** one broker means no replicas. If it stops, Kafka is
  unavailable; disk loss loses the event log.
- **Replication factor 1:** data exists on one node only; this would be unsafe in
  production, where at least three brokers and replication factor 3 are expected.
- **Combined broker and controller:** a real deployment separates these roles and runs
  a controller quorum of at least three nodes.
- **Plaintext, unauthenticated listeners:** acceptable only because the external port
  is bound to localhost; production needs TLS and authentication/authorization.
- **No Schema Registry:** event payloads have no central contract enforcement yet.
- **No monitoring or UI:** only CLI tools inside the container are available.
- **Single host:** broker and clients share one machine, so network partitions and
  real multi-node behaviour cannot be tested.

## What happens when Kafka becomes unavailable

- Consumers stop receiving new events. Because events are retained on the volume,
  they catch up once the broker returns, provided their offsets are committed.
- Producers fail to publish. Planned behaviour:
  - `order-service` should not silently accept an order whose `order.created` event
    was never published; the request should fail clearly or use an outbox that
    retries later (design decision deferred to service implementation).
  - `inventory-service` and `payment-service` simply stop processing until Kafka is
    back; no stock or money state changes in the meantime.
  - `notification-service` notifications are delayed, not lost, once the broker
    returns.
- PostgreSQL and Redis are unaffected; synchronous reads/writes through those stores
  continue normally.

## Manual verification

```bash
# Start only Kafka
docker compose up -d kafka

# Startup and health
docker compose ps
docker inspect --format '{{.State.Health.Status}}' freshcart-kafka

# Broker and KRaft metadata quorum
docker compose exec kafka /opt/kafka/bin/kafka-metadata-quorum.sh \
  --bootstrap-server localhost:9092 describe --status
docker compose exec kafka /opt/kafka/bin/kafka-metadata-quorum.sh \
  --bootstrap-server localhost:9092 describe --replication

# Create a temporary topic
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 --create \
  --topic freshcart.infrastructure.verify --partitions 1 --replication-factor 1

# Publish a sample JSON message
docker compose exec -T kafka sh -c \
  'echo "{\"event\":\"verification\",\"ok\":true}" | /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic freshcart.infrastructure.verify'

# Consume the message
docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh \
  --bootstrap-server localhost:9092 --topic freshcart.infrastructure.verify \
  --from-beginning --max-messages 1 --timeout-ms 10000

# Topic and partition information
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 --describe --topic freshcart.infrastructure.verify

# Delete the temporary topic
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server localhost:9092 --delete --topic freshcart.infrastructure.verify

# Confirm PostgreSQL and Redis are unaffected
docker inspect --format '{{.Name}} {{.State.Status}} {{.State.Health.Status}}' freshcart-system-design-postgres freshcart-redis
```

## Current implementation status

- **Implemented:** single-broker Kafka 4.4.0 in KRaft mode, persistent volume,
  health check, host-only external listener, disabled auto topic creation, dedicated
  `freshcart` network.
- **Not implemented:** any topic provisioning beyond temporary verification, any
  producer/consumer code, Schema Registry, Kafka Connect, Kafka UI, authentication.
