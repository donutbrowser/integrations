#!/bin/sh
# Runs the end-to-end test in one version of n8n. Needs Docker on Linux, and a build of the package.
# Usage: run.sh VERSION PORT [DONUT_URL DONUT_TOKEN]
# With FROM_NPM=1 it installs the published package through n8n itself, in place of the build.
set -eu
cd "$(dirname "$0")/.."
version=$1 port=$2 name=donutbrowser-n8n-$2
shift 2
folder=$(mktemp -d)
if [ -z "${FROM_NPM:-}" ]; then
  package=$folder/nodes/node_modules/n8n-nodes-donutbrowser
  mkdir -p "$package"
  cp -r dist package.json "$package/"
  echo '{"name":"installed-nodes","private":true,"dependencies":{"n8n-nodes-donutbrowser":"*"}}' >"$folder/nodes/package.json"
fi
chmod -R a+rwX "$folder"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$folder"' EXIT
# The process runs as the owner of the folder.
docker run -d --network host --name "$name" -u "$(id -u):$(id -g)" -e HOME=/home/node -e N8N_PORT="$port" -e N8N_LISTEN_ADDRESS=127.0.0.1 -e N8N_RUNNERS_BROKER_PORT="$((port + 1000))" -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false -e N8N_SECURE_COOKIE=false -e N8N_UNVERIFIED_PACKAGES_ENABLED=true -v "$folder:/home/node/.n8n" "docker.n8n.io/n8nio/n8n:$version" >/dev/null
for _ in $(seq 90); do
  curl -s -m 2 "http://127.0.0.1:$port/rest/settings" | grep -q '"data"' && break
  sleep 1
done
node test/e2e.mjs "http://127.0.0.1:$port" "$@" || { [ -z "${SHOW_LOGS:-}" ] || docker logs "$name" 2>&1 | tail -40; exit 1; }
