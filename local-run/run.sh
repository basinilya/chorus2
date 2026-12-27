#!/usr/bin/env bash
# Usage:
#   KODI_HTTP=<kodi_http_address> KODI_WEBSOCKET=<kodi_websocket_address> ./run.sh
# Defaults:
#   KODI_HTTP=127.0.0.1:8080
#   KODI_WEBSOCKET=127.0.0.1:9090

set -euo pipefail

KODI_HTTP="${KODI_HTTP:-127.0.0.1:8080}"
KODI_WEBSOCKET="${KODI_WEBSOCKET:-127.0.0.1:9090}"

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "${script_dir}/.." && pwd)"

mkdir -p -- "$script_dir/var"
printf 'server %s;\n' "${KODI_HTTP}" > "$script_dir/var/kodi-http.generated.conf"
printf 'server %s;\n' "${KODI_WEBSOCKET}" > "$script_dir/var/kodi-websocket.generated.conf"

cd -- "${repo_root}"

if ! command -v nginx >/dev/null 2>&1; then
    echo "nginx is not installed; install Ubuntu's nginx package first." >&2
    exit 1
fi

if [[ ! -f "${repo_root}/dist/index.html" ]]; then
    echo "dist/index.html is missing; build the project before launching." >&2
    exit 1
fi

nginx -t -p "${repo_root}/" -c "${script_dir}/nginx.conf"
echo "Serving Chorus at http://127.0.0.1:8081"
echo "Set Chorus Settings > Local > Websockets port to 9091 (host: auto)."
exec nginx -p "${repo_root}/" -c "${script_dir}/nginx.conf" -g 'daemon off;'
