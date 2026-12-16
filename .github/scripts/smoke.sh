#!/usr/bin/env bash
set -euo pipefail
component=$1 image=$2 platform=$3
case "$component" in
  backend) port=8000 endpoint=/readyz ;;
  frontend) port=3000 endpoint=/login ;;
  *) exit 2 ;;
esac
pull=missing
if [[ $image == ghcr.io/* ]]; then pull=always; fi
id=$(docker run -d --pull="$pull" --platform "$platform" -p "127.0.0.1::$port" \
  -e JWT_SECRET="$(openssl rand -hex 32)" -e PASSCODE=ci-only \
  -e FRONTEND_ORIGIN=http://localhost:3000 "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT
address=$(docker port "$id" "$port/tcp")
for _ in {1..60}; do
  if curl --max-time 3 -fs "http://$address$endpoint" >/dev/null; then
    exit 0
  fi
  [[ $(docker inspect -f '{{.State.Running}}' "$id") == true ]] || break
  sleep 2
done
docker logs --tail 40 "$id"
exit 1
