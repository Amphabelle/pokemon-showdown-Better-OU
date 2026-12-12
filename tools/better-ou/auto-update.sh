#!/usr/bin/env bash
# Run by the better-ou-update systemd timer: installs new versions of the Better OU
# branch as soon as they are pushed to GitHub (nothing to do by hand on the server).
set -euo pipefail
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
STATE=$HOME/.better-ou-deployed
cd "$SERVER_DIR"
exec 9>"$HOME/.better-ou-update.lock"
flock -n 9 || exit 0
git fetch -q origin better-ou
latest=$(git rev-parse origin/better-ou)
[ "$(cat "$STATE" 2>/dev/null)" = "$latest" ] && exit 0
echo "Better OU: installing $latest"
git show "origin/better-ou:tools/better-ou/update-server.sh" | BETTER_OU_AUTO=1 PREBUILT_WAIT=1 bash
echo "$latest" > "$STATE"
