#!/usr/bin/env bash
# Quick update of the Better OU server. The teambuilder is only rebuilt when the
# client patch changed (or with CLIENT=1).
#   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/update-server.sh | bash
set -euo pipefail
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
export PATH=$HOME/.local/node/bin:$PATH
cd "$SERVER_DIR"
git fetch -q origin better-ou
git reset -q --hard origin/better-ou
if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 2500 ] && ! grep -q 'Better OU: low memory' config/config.js; then
	cat >> config/config.js <<'CONF'

// Better OU: low memory (1 GB VM): only the network, battle and team validation processes
exports.subprocesses = {
	network: 0, simulator: 1, validator: 1, verifier: 0, localartemis: 0, remoteartemis: 0,
	friends: 0, chatdb: 0, modlog: 0, pm: 0, battlesearch: 0, datasearch: 0,
};
CONF
fi
npm install --no-audit --no-fund --silent
CLIENT_DIR=$HOME/pokemon-showdown-client
patch_hash=$(sha256sum client/betterou-client.patch | cut -d' ' -f1)
sha=$(git rev-parse HEAD)
RELEASE=https://github.com/Amphabelle/pokemon-showdown-Better-OU/releases/download/better-ou-build

# GitHub builds every version (.github/workflows/better-ou-build.yml): download it
# instead of building here, which takes ages on a small VM
prebuilt=
for _ in $(seq 1 ${PREBUILT_WAIT:-20}); do
	if [ "$(curl -fsSL "$RELEASE/sha.txt" 2>/dev/null)" = "$sha" ]; then prebuilt=1; break; fi
	echo "Attente de la version compilée par GitHub..."
	sleep 30
done
if [ -n "$prebuilt" ] && curl -fsSL -o /tmp/better-ou-build.tar.gz "$RELEASE/better-ou-build.tar.gz" &&
	[ "$(curl -fsSL "$RELEASE/sha.txt")" = "$sha" ]; then
	echo "Installation de la version compilée par GitHub"
	rm -rf dist && tar -xzf /tmp/better-ou-build.tar.gz dist
	if [ -d "$CLIENT_DIR/.git" ]; then
		cd "$CLIENT_DIR"
		if [ "$(cat .betterou-patch 2>/dev/null)" != "$patch_hash" ]; then
			git checkout -q -- . && git clean -qfd -e caches/ -e node_modules/ -e .betterou-patch
			git apply "$SERVER_DIR/client/betterou-client.patch"
		fi
		tar -xzf /tmp/better-ou-build.tar.gz play.pokemonshowdown.com
		# the replay site (served at /replays/), in archives built since it was added
		tar -xzf /tmp/better-ou-build.tar.gz replay.pokemonshowdown.com 2>/dev/null || true
		echo "$patch_hash" > .betterou-patch
		cd "$SERVER_DIR"
	fi
	rm -f /tmp/better-ou-build.tar.gz
	# latest data from the sheet (only the sheet data is rebuilt: quick)
	if node tools/better-ou/sync-sheet.js >/dev/null 2>&1; then
		node tools/better-ou/compile-boosts.js
		if [ -d "$CLIENT_DIR/.git" ]; then (cd "$CLIENT_DIR" && node build-tools/build-betterou); fi
	fi
elif [ -n "${BETTER_OU_AUTO:-}" ]; then
	# automatic update: try again later rather than building on the server
	echo "La version compilée par GitHub n'est pas encore prête, nouvel essai plus tard."
	exit 1
else
	echo "Pas de version compilée par GitHub : compilation sur le serveur (ça peut être long)"
	# keep the latest data from the sheet (the reset above restored the repository's copy)
	if [ -d dist ]; then node tools/better-ou/sync-sheet.js >/dev/null 2>&1 || true; fi
	node build
	if [ -d "$CLIENT_DIR/.git" ] && { [ -n "${CLIENT:-}" ] || [ "$(cat "$CLIENT_DIR/.betterou-patch" 2>/dev/null)" != "$patch_hash" ]; }; then
		echo "Mise à jour de l'interface (Teambuilder), ça peut prendre un moment..."
		cd "$CLIENT_DIR"
		git checkout -q -- . && git clean -qfd -e caches/ -e node_modules/ -e .betterou-patch
		git apply "$SERVER_DIR/client/betterou-client.patch"
		node build full --no-update
		echo "$patch_hash" > .betterou-patch
		cd "$SERVER_DIR"
	elif [ -d "$CLIENT_DIR/.git" ]; then
		# same interface, but the Better OU data (abilities, moves, tiers) may have changed
		(cd "$CLIENT_DIR" && node build-tools/build-betterou)
	fi
fi
# default background of the site and the Dynamax Band picture (client/)
if [ -d "$CLIENT_DIR/play.pokemonshowdown.com" ]; then
	mkdir -p "$CLIENT_DIR/play.pokemonshowdown.com/fx"
	cp "$SERVER_DIR/client/betterou-bg.jpg" "$CLIENT_DIR/play.pokemonshowdown.com/fx/betterou-bg.jpg"
	cp "$SERVER_DIR/client/dynamax-band.png" "$CLIENT_DIR/play.pokemonshowdown.com/fx/dynamax-band.png"
fi
# the build is done above: don't let the server rebuild itself at every start (very slow on small VMs)
if ! grep -q -- '--skip-build' /etc/systemd/system/better-ou.service; then
	sudo sed -i 's|pokemon-showdown start |pokemon-showdown start --skip-build |' /etc/systemd/system/better-ou.service
	sudo systemctl daemon-reload
fi
sudo systemctl restart better-ou better-ou-client
# automatic updates from GitHub, and remember which version is installed
bash "$SERVER_DIR/tools/better-ou/install-auto-update.sh"
git -C "$SERVER_DIR" rev-parse HEAD > "$HOME/.better-ou-deployed"
echo "Redémarrage en cours, attente du serveur..."
for _ in $(seq 1 120); do
	if curl -s -m 2 localhost:8000/showdown/info >/dev/null; then
		printf '\033[1;32mServeur Better OU prêt !\033[0m\n'
		exit 0
	fi
	sleep 5
done
echo "Le serveur ne répond toujours pas après 10 minutes : journalctl -u better-ou -n 30"
