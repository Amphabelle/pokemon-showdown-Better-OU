#!/usr/bin/env bash
# Run by the better-ou-update systemd timer: installs new versions of the Better OU
# branch (server or client repository) as soon as they are pushed to GitHub
# (nothing to do by hand on the server).
set -euo pipefail
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
STATE=$HOME/.better-ou-deployed
cd "$SERVER_DIR"
exec 9>"$HOME/.better-ou-update.lock"
flock -n 9 || exit 0
git fetch -q origin better-ou
# a new version: of the server or of the client (its own repository)
client=$(git ls-remote https://github.com/Amphabelle/pokemon-showdown-client-bou.git refs/heads/better-ou | cut -f1)
[ -n "$client" ] || exit 1
latest="$(git rev-parse origin/better-ou) $client"
[ "$(cat "$STATE" 2>/dev/null)" = "$latest" ] && exit 0
# Nothing is touched before GitHub has built this version: preparing the update (git reset, npm install)
# every 2 minutes while a build is stuck fills up the memory of a small VM, and restores the repository's
# copy of the sheet's data, which the running server then takes for a change of the sheet
ready=
for repo in pokemon-showdown-Better-OU pokemon-showdown-client-bou; do
	sha=$(curl -fsSL -m 20 "https://github.com/Amphabelle/$repo/releases/download/better-ou-build/sha.txt" 2>/dev/null || true)
	if [ "$sha" = "$latest" ]; then ready=1; fi
done
if [ -z "$ready" ]; then
	echo "Better OU: $latest isn't built yet, trying again later"
	exit 0
fi
echo "Better OU: installing $latest"
git show "origin/better-ou:tools/better-ou/update-server.sh" | BETTER_OU_AUTO=1 PREBUILT_WAIT=1 bash
echo "$latest" > "$STATE"
