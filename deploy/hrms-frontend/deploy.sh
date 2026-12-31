#!/usr/bin/env bash
set -Eeuo pipefail

RELEASE_ID="${1:?usage: deploy.sh <release-id>}"
BASE_DIR="${BASE_DIR:?Set BASE_DIR}"
PM2_APP_NAME="${PM2_APP_NAME:?Set PM2_APP_NAME}"
APP_ENV="${APP_ENV:?Set APP_ENV}"
APP_HOST="${APP_HOST:?Set APP_HOST}"
APP_PORT="${APP_PORT:?Set APP_PORT}"
HEALTH_URL="${HEALTH_URL:?Set HEALTH_URL}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
RELEASES_DIR="$BASE_DIR/releases"
RELEASE_DIR="$RELEASES_DIR/$RELEASE_ID"
SHARED_DIR="$BASE_DIR/shared"
CURRENT_LINK="$BASE_DIR/current"
PREVIOUS_RELEASE=''
CURRENT_SWITCHED=0

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
show_logs() { pm2 logs "$PM2_APP_NAME" --lines 120 --nostream || true; }
start_release() {
  export BASE_DIR PM2_APP_NAME APP_ENV APP_HOST APP_PORT
  export APP_REVISION="$(basename "$(readlink -f "$CURRENT_LINK")")"
  pm2 startOrReload "$SHARED_DIR/ecosystem.config.js" --only "$PM2_APP_NAME" --update-env
}
wait_for_health() {
  local attempt code
  for attempt in {1..30}; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --connect-timeout 3 --max-time 10 "$HEALTH_URL" || true)"
    if [[ "$code" == 200 ]]; then return 0; fi
    log "Health attempt $attempt/30 returned HTTP $code."
    sleep 2
  done
  return 1
}
rollback() {
  [[ "$CURRENT_SWITCHED" == 1 ]] || return 0
  if [[ -n "$PREVIOUS_RELEASE" && -d "$PREVIOUS_RELEASE" ]]; then
    log "Rolling back to $PREVIOUS_RELEASE"
    ln -sfn "$PREVIOUS_RELEASE" "$CURRENT_LINK.next" || return 1
    mv -Tf "$CURRENT_LINK.next" "$CURRENT_LINK" || return 1
    start_release && wait_for_health && pm2 save
  else
    log "Stopping the failed first deployment."
    local stop_failed=0
    pm2 stop "$PM2_APP_NAME" || stop_failed=1
    rm -f -- "$CURRENT_LINK" || return 1
    pm2 save || return 1
    return "$stop_failed"
  fi
}
on_error() {
  local status=$?
  trap - ERR
  log "Deployment failed at line ${1:-unknown} (status $status)."
  show_logs
  if ! rollback; then log "Automatic application rollback failed. Check the active release and service health."; fi
  exit "$status"
}
trap 'on_error $LINENO' ERR

[[ "$RELEASE_ID" =~ ^[0-9a-fA-F]{40}$ ]] || { log 'Release ID must be a full Git SHA.'; exit 1; }
[[ "$KEEP_RELEASES" =~ ^[0-9]+$ && "$KEEP_RELEASES" -ge 2 ]] || { log 'KEEP_RELEASES must be at least 2.'; exit 1; }
for command in node pm2 curl flock find sort awk readlink; do command -v "$command" >/dev/null || { log "Missing command: $command"; exit 1; }; done
mkdir -p "$RELEASES_DIR" "$SHARED_DIR" "$SHARED_DIR/logs"
exec 9>"$SHARED_DIR/deploy.lock"
flock -n 9 || { log 'Another deployment or rollback is running.'; exit 1; }
[[ ! -e "$CURRENT_LINK" || -L "$CURRENT_LINK" ]] || { log "$CURRENT_LINK is not a symlink."; exit 1; }
[[ -d "$RELEASE_DIR" && ! -L "$RELEASE_DIR" ]] || { log 'The candidate must be an installed release directory.'; exit 1; }
if [[ -L "$CURRENT_LINK" ]]; then
  PREVIOUS_RELEASE="$(readlink -f "$CURRENT_LINK")"
  RELEASES_ROOT="$(readlink -f "$RELEASES_DIR")"
  [[ "$PREVIOUS_RELEASE" == "$RELEASES_ROOT"/* && -f "$PREVIOUS_RELEASE/server.js" ]] || {
    log "Current release is not a usable frontend release in this environment."
    exit 1
  }
fi
for file in "$RELEASE_DIR/server.js" "$RELEASE_DIR/REVISION" "$SHARED_DIR/.env" "$SHARED_DIR/ecosystem.config.js"; do [[ -f "$file" ]] || { log "Missing deployment file: $file"; exit 1; }; done
[[ "$(tr -d '[:space:]' < "$RELEASE_DIR/REVISION")" == "$RELEASE_ID" ]] || { log 'Artifact revision mismatch.'; exit 1; }
ln -sfn "$SHARED_DIR/.env" "$RELEASE_DIR/.env"
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK.next"
mv -Tf "$CURRENT_LINK.next" "$CURRENT_LINK"
CURRENT_SWITCHED=1
start_release
if ! wait_for_health; then
  log 'Health check failed.'
  false # Trigger the ERR trap so the previous release is restored.
fi

log 'Checking rendered pages, JavaScript, CSS, and public assets.'
node "$RELEASE_DIR/deploy/hrms-frontend/check-assets.mjs" "http://127.0.0.1:${APP_PORT}"
if [[ -n "${DEPLOY_PUBLIC_URL:-}" ]]; then
  log 'Checking assets through the public reverse proxy.'
  if ! node "$RELEASE_DIR/deploy/hrms-frontend/check-assets.mjs" "$DEPLOY_PUBLIC_URL"; then
    if [[ "$APP_ENV" == production ]]; then
      log 'WARNING: Public proxy validation failed. The Production Nginx/SSL step will retry after edge configuration.'
    else
      false
    fi
  fi
fi

pm2 save
CURRENT_RELEASE="$(readlink -f "$CURRENT_LINK")"
if [[ -n "$PREVIOUS_RELEASE" && "$PREVIOUS_RELEASE" != "$CURRENT_RELEASE" ]]; then
  printf '%s\n' "$PREVIOUS_RELEASE" > "$SHARED_DIR/previous-release.next"
  mv -f -- "$SHARED_DIR/previous-release.next" "$SHARED_DIR/previous-release"
fi
trap - ERR
find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -nr | awk -v keep="$KEEP_RELEASES" 'NR > keep { sub(/^[^ ]+ /, ""); print }' | while IFS= read -r old; do
  [[ -n "$old" && "$old" != "$CURRENT_RELEASE" && "$old" != "$PREVIOUS_RELEASE" ]] || continue
  log "Removing old release: $old"
  rm -rf -- "$old"
done
log "HRMS frontend deployment completed: $RELEASE_ID"
