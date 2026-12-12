#!/usr/bin/env bash
# Installs (or updates) a Better OU server on a fresh Ubuntu/Debian VM.
#
#   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh | bash
#
# - Pokémon Showdown server (Better OU fork) on port 8000, auto-synced with the B.O.U. sheet
# - Better OU teambuilder (patched client) on port 80
# - both run as systemd services and restart on boot
set -euo pipefail

REPO=https://github.com/Amphabelle/pokemon-showdown-Better-OU.git
BRANCH=better-ou
CLIENT_REPO=https://github.com/smogon/pokemon-showdown-client.git
CLIENT_COMMIT=e6e9bf8
SHEET=${SHEET:-1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8}
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
CLIENT_DIR=$HOME/pokemon-showdown-client
NODE_DIR=$HOME/.local/node

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

step "Swap (2 Go)"
if ! sudo swapon --show | grep -q /swapfile; then
	sudo fallocate -l 2G /swapfile
	sudo chmod 600 /swapfile
	sudo mkswap /swapfile
	sudo swapon /swapfile
	grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

step "Paquets système"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git curl xz-utils python3 build-essential

step "Node.js 22"
if ! "$NODE_DIR/bin/node" -e 'process.exit(+process.versions.node.split(".")[0] < 22)' 2>/dev/null; then
	tmp=$(mktemp -d)
	base=https://nodejs.org/dist/latest-v22.x
	case "$(uname -m)" in aarch64|arm64) arch=arm64 ;; *) arch=x64 ;; esac
	file=$(curl -fsSL "$base/SHASUMS256.txt" | awk "/linux-$arch\\.tar\\.xz\$/ {print \$2}")
	curl -fsSL "$base/$file" -o "$tmp/$file"
	(cd "$tmp" && curl -fsSL "$base/SHASUMS256.txt" | grep " $file\$" | sha256sum -c -)
	rm -rf "$NODE_DIR" && mkdir -p "$NODE_DIR"
	tar -xJf "$tmp/$file" -C "$NODE_DIR" --strip-components=1
	rm -rf "$tmp"
fi
export PATH=$NODE_DIR/bin:$PATH
node --version

step "Serveur Better OU"
if [ -d "$SERVER_DIR/.git" ]; then
	git -C "$SERVER_DIR" fetch origin "$BRANCH"
	git -C "$SERVER_DIR" checkout -q "$BRANCH"
	git -C "$SERVER_DIR" reset -q --hard "origin/$BRANCH"
else
	git clone -b "$BRANCH" "$REPO" "$SERVER_DIR"
fi
cd "$SERVER_DIR"
npm install --no-audit --no-fund
if [ ! -f config/config.js ]; then
	cp config/config-example.js config/config.js
fi
if ! grep -q 'exports.betterousync' config/config.js; then
	cat >> config/config.js <<CONF

exports.betterousync = {
	sheet: '$SHEET',
	intervalMinutes: 10,
	clientPath: '$CLIENT_DIR',
};
CONF
fi
if ! grep -q 'Better OU: low memory' config/config.js; then
	cat >> config/config.js <<'CONF'

// Better OU: low memory (1 GB VM): only the network, battle and team validation processes
exports.subprocesses = {
	network: 0, simulator: 1, validator: 1, verifier: 0, localartemis: 0, remoteartemis: 0,
	friends: 0, chatdb: 0, modlog: 0, pm: 0, battlesearch: 0, datasearch: 0,
};
CONF
fi
node build
if node tools/better-ou/sync-sheet.js --sheet "$SHEET"; then
	node build
else
	echo "(feuille illisible, on garde les données du dépôt)"
fi

step "Interface (Teambuilder Better OU)"
if [ ! -d "$CLIENT_DIR/.git" ]; then
	git clone "$CLIENT_REPO" "$CLIENT_DIR"
fi
cd "$CLIENT_DIR"
git checkout -q -- . && git clean -qfd -e caches/ -e node_modules/
git checkout -q "$CLIENT_COMMIT"
git apply "$SERVER_DIR/client/betterou-client.patch"
mkdir -p caches
ln -sfn "$SERVER_DIR" caches/pokemon-showdown
npm install --no-audit --no-fund
node build full --no-update

step "Services systemd"
# once HTTPS is enabled (enable-https.sh), Caddy owns ports 80/443 and the client listens locally
if [ -f /etc/caddy/Caddyfile ] && grep -q 'better-ou' /etc/caddy/Caddyfile; then
	CLIENT_ARGS="8080 443 127.0.0.1"
else
	CLIENT_ARGS="80 8000"
fi
sudo tee /etc/systemd/system/better-ou.service >/dev/null <<UNIT
[Unit]
Description=Better OU Pokemon Showdown server
After=network-online.target

[Service]
User=$USER
WorkingDirectory=$SERVER_DIR
Environment=PATH=$NODE_DIR/bin:/usr/bin:/bin
ExecStart=$NODE_DIR/bin/node pokemon-showdown start 8000 --no-security
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
sudo tee /etc/systemd/system/better-ou-client.service >/dev/null <<UNIT
[Unit]
Description=Better OU client (port 80)
After=network-online.target

[Service]
User=$USER
AmbientCapabilities=CAP_NET_BIND_SERVICE
ExecStart=/usr/bin/python3 $SERVER_DIR/tools/better-ou/serve-client.py $CLIENT_DIR/play.pokemonshowdown.com $CLIENT_ARGS
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable better-ou better-ou-client
sudo systemctl restart better-ou better-ou-client

ip=$(curl -fsS -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null || curl -fsS https://api.ipify.org 2>/dev/null || echo IP_DU_SERVEUR)
printf '\n\033[1;32mC'"'"'est prêt ! Ouvre http://%s/ dans ton navigateur.\033[0m\n' "$ip"
echo "Choisis ton pseudo en tapant /trn TonPseudo,0, dans le chat."
