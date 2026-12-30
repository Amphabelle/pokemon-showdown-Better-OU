#!/usr/bin/env bash
# Builds the Better OU server and its client (teambuilder, replay site) into
#   OUT_DIR/better-ou-build.tar.gz and OUT_DIR/sha.txt ("SERVER_COMMIT CLIENT_COMMIT")
# Run by the "Better OU build" workflow of both repositories (server and client):
# servers then download the archive whose sha.txt matches the two commits they want
# (tools/better-ou/update-server.sh).
#   bash tools/better-ou/build-release.sh SERVER_DIR CLIENT_DIR OUT_DIR
set -euo pipefail
SERVER_DIR=$(realpath "$1")
CLIENT_DIR=$(realpath "$2")
OUT_DIR=$(realpath "$3")

cd "$SERVER_DIR"
npm ci --no-audit --no-fund
node build
node tools/better-ou/sync-sheet.js || echo "Sheet unavailable, using the repository's copy"
node tools/better-ou/sync-twin-gambit.js || echo "Twin Gambit sheet unavailable, using the repository's copy"
node tools/better-ou/compile-boosts.js

# the client reads the Better OU / Pokerogue data from the server (build-tools/build-betterou)
cd "$CLIENT_DIR"
mkdir -p caches
ln -sfn "$SERVER_DIR" caches/pokemon-showdown
npm install --no-audit --no-fund
node build full --no-update

tar -czf "$OUT_DIR/better-ou-build.tar.gz" -C "$SERVER_DIR" dist \
	-C "$CLIENT_DIR" play.pokemonshowdown.com replay.pokemonshowdown.com
echo "$(git -C "$SERVER_DIR" rev-parse HEAD) $(git -C "$CLIENT_DIR" rev-parse HEAD)" > "$OUT_DIR/sha.txt"
ls -lh "$OUT_DIR/better-ou-build.tar.gz"
cat "$OUT_DIR/sha.txt"
