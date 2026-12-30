#!/usr/bin/env bash
# Quick update of the Better OU server and its client (teambuilder), from the branch
# better-ou of both repositories (server and client).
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
# the client (teambuilder, replay site) has its own repository, branch better-ou
CLIENT_REPO=https://github.com/Amphabelle/pokemon-showdown-client-bou.git
client_sha=$(git ls-remote "$CLIENT_REPO" refs/heads/better-ou | cut -f1)
[ -n "$client_sha" ] || { echo "Impossible de lire le dépôt du client ($CLIENT_REPO)"; exit 1; }
# the installed version: server commit + client commit
version="$(git rev-parse HEAD) $client_sha"

# the client's files, at the version of the client repository (the build only needs
# build-tools/build-betterou from it: the built files come from the archive)
update_client_checkout() {
	cd "$CLIENT_DIR"
	if [ "$(git remote get-url origin)" != "$CLIENT_REPO" ]; then git remote set-url origin "$CLIENT_REPO"; fi
	git fetch -q --depth 1 origin better-ou
	git checkout -q -f FETCH_HEAD
	git clean -qfd -e caches/ -e node_modules/
	rm -f .betterou-patch
	cd "$SERVER_DIR"
}

# GitHub builds every version (.github/workflows/better-ou-build.yml, in this repository
# when the server changes, in the client repository when the client changes): download
# it instead of building here, which takes ages on a small VM
RELEASES="https://github.com/Amphabelle/pokemon-showdown-Better-OU/releases/download/better-ou-build
https://github.com/Amphabelle/pokemon-showdown-client-bou/releases/download/better-ou-build"
prebuilt=
for _ in $(seq 1 ${PREBUILT_WAIT:-20}); do
	for release in $RELEASES; do
		if [ "$(curl -fsSL "$release/sha.txt" 2>/dev/null)" = "$version" ]; then prebuilt=$release; break 2; fi
	done
	echo "Attente de la version compilée par GitHub..."
	sleep 30
done
if [ -n "$prebuilt" ] && curl -fsSL -o /tmp/better-ou-build.tar.gz "$prebuilt/better-ou-build.tar.gz" &&
	[ "$(curl -fsSL "$prebuilt/sha.txt")" = "$version" ]; then
	echo "Installation de la version compilée par GitHub"
	rm -rf dist && tar -xzf /tmp/better-ou-build.tar.gz dist
	if [ -d "$CLIENT_DIR/.git" ]; then
		update_client_checkout
		cd "$CLIENT_DIR"
		tar -xzf /tmp/better-ou-build.tar.gz play.pokemonshowdown.com replay.pokemonshowdown.com
		cd "$SERVER_DIR"
	fi
	rm -f /tmp/better-ou-build.tar.gz
	# latest data from the sheet (only the sheet data is rebuilt: quick)
	node tools/better-ou/sync-twin-gambit.js >/dev/null 2>&1 || true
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
	if [ -d dist ]; then
		node tools/better-ou/sync-sheet.js >/dev/null 2>&1 || true
		node tools/better-ou/sync-twin-gambit.js >/dev/null 2>&1 || true
	fi
	node build
	if [ -d "$CLIENT_DIR/.git" ]; then
		echo "Mise à jour de l'interface (Teambuilder), ça peut prendre un moment..."
		update_client_checkout
		cd "$CLIENT_DIR"
		mkdir -p caches && ln -sfn "$SERVER_DIR" caches/pokemon-showdown
		npm install --no-audit --no-fund --silent
		node build full --no-update
		cd "$SERVER_DIR"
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
echo "$version" > "$HOME/.better-ou-deployed"
echo "Redémarrage en cours, attente du serveur..."
for _ in $(seq 1 120); do
	if curl -s -m 2 localhost:8000/showdown/info >/dev/null; then
		printf '\033[1;32mServeur Better OU prêt !\033[0m\n'
		exit 0
	fi
	sleep 5
done
echo "Le serveur ne répond toujours pas après 10 minutes : journalctl -u better-ou -n 30"
