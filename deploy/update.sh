#!/bin/sh
# Pulls the app image of the latest release and restarts the app when a newer one arrived
# (docs/hosting.md, "Automatic updates"). Quiet when nothing changed, so it can run from cron.
# The image tag comes from IMAGE_TAG in .env (default latest). Uses Docker, or Podman when
# Docker is missing; DD_ENGINE=podman forces Podman.
set -eu
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"
cd "$(dirname "$0")/.."

engine="${DD_ENGINE:-}"
if [ -z "$engine" ]; then
  if command -v docker >/dev/null 2>&1; then engine=docker; else engine=podman; fi
fi

tag="$(sed -n 's/^IMAGE_TAG=//p' .env 2>/dev/null | tail -n 1 | tr -d '"'"'"' \r')"
image="ghcr.io/xtimpact/dummy-detection:${tag:-latest}"

before="$($engine image inspect --format '{{.Id}}' "$image" 2>/dev/null || true)"
$engine pull -q "$image" >/dev/null
after="$($engine image inspect --format '{{.Id}}' "$image")"
# nothing new: leave the app alone (also when someone stopped it on purpose)
if [ "$before" = "$after" ]; then exit 0; fi

$engine compose up -d --force-recreate app >/dev/null
$engine image prune -f >/dev/null 2>&1 || true
echo "$(date '+%F %T') app now runs $image ($(echo "$after" | sed 's/^sha256://' | cut -c1-12))"
