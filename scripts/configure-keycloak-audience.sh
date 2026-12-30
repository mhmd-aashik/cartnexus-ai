#!/bin/sh
# Adds/updates the `user-service` audience mapper on freshcart Keycloak clients (idempotent).
set -eu

kcadm() {
  docker compose exec -T keycloak sh -c '
    K=/opt/keycloak/bin/kcadm.sh
    $K config credentials --server http://localhost:8080 --realm master \
      --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null
    exec $K "$@"
  ' sh "$@"
}

ensure_mapper() {
  client_id="$1"
  cid=$(kcadm get clients -r freshcart -q clientId="$client_id" --fields id --format csv --noquotes)
  mid=$(kcadm get "clients/$cid/protocol-mappers/models" -r freshcart --fields id,name --format csv --noquotes \
    | awk -F, '$2 == "user-service-audience" { print $1 }')

  if [ -n "$mid" ]; then
    kcadm update "clients/$cid/protocol-mappers/models/$mid" -r freshcart \
      -s name=user-service-audience -s protocol=openid-connect \
      -s protocolMapper=oidc-audience-mapper \
      -s 'config."included.custom.audience"=user-service' \
      -s 'config."access.token.claim"=true' \
      -s 'config."id.token.claim"=false' \
      -s 'config."introspection.token.claim"=true'
  else
    kcadm create "clients/$cid/protocol-mappers/models" -r freshcart \
      -s name=user-service-audience -s protocol=openid-connect \
      -s protocolMapper=oidc-audience-mapper \
      -s 'config."included.custom.audience"=user-service' \
      -s 'config."access.token.claim"=true' \
      -s 'config."id.token.claim"=false' \
      -s 'config."introspection.token.claim"=true'
  fi
}

ensure_mapper freshcart-customer
ensure_mapper freshcart-admin
