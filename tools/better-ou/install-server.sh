#!/usr/bin/env bash
# Installs (or updates) a complete Better OU server on a fresh Ubuntu/Debian VM
# (Google Cloud, Oracle Cloud, x86 or ARM).
#
#   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh | bash
#
# Can also be given as the VM's startup / cloud-init script (it then runs as root and
# installs everything for the VM's normal user). Progress: /var/log/better-ou-install.log
#
# - Pokémon Showdown server (Better OU fork), auto-synced with the B.O.U. sheet
# - Better OU teambuilder (patched client)
# - HTTPS with a free Let's Encrypt certificate (Caddy) on https://<ip-with-dashes>.sslip.io/
#   (DOMAIN=your.domain to use your own, NO_HTTPS=1 for plain http on port 80)
# - swap, low-memory settings on small VMs, OS firewall (Oracle images block ports by default)
# - systemd services that restart on boot
set -euo pipefail

SCRIPT_URL=https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh

# Started as root (cloud-init / startup script): run as the VM's normal user instead.
if [ "$(id -u)" = 0 ]; then
	target=${SUDO_USER:-}
	if [ -z "$target" ] || [ "$target" = root ]; then
		for u in ubuntu opc debian; do id "$u" >/dev/null 2>&1 && target=$u && break; done
	fi
	if [ -z "$target" ] || [ "$target" = root ]; then
		target=$(getent passwd | awk -F: '$3 >= 1000 && $3 < 60000 {print $1; exit}')
	fi
	if [ -z "$target" ]; then
		target=betterou
		useradd -m -s /bin/bash "$target"
	fi
	echo "$target ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-better-ou
	chmod 440 /etc/sudoers.d/90-better-ou
	tmp=$(mktemp /tmp/better-ou-install.XXXXXX.sh)
	curl -fsSL "$SCRIPT_URL" -o "$tmp"
	chmod 755 "$tmp"
	exec sudo -u "$target" -H env SHEET="${SHEET:-}" DOMAIN="${DOMAIN:-}" NO_HTTPS="${NO_HTTPS:-}" \
		bash -c "bash '$tmp' 2>&1 | tee -a /tmp/better-ou-install.log; sudo cp /tmp/better-ou-install.log /var/log/better-ou-install.log"
fi

REPO=https://github.com/Amphabelle/pokemon-showdown-Better-OU.git
BRANCH=better-ou
CLIENT_REPO=https://github.com/smogon/pokemon-showdown-client.git
CLIENT_COMMIT=e6e9bf8
SHEET=${SHEET:-1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8}
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
CLIENT_DIR=$HOME/pokemon-showdown-client
NODE_DIR=$HOME/.local/node

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

public_ip() {
	curl -fsS -m 3 -H 'Metadata-Flavor: Google' \
		http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null ||
		curl -fsS -m 5 https://api.ipify.org 2>/dev/null ||
		curl -fsS -m 5 https://ifconfig.me 2>/dev/null
}
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)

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

step "Pare-feu du système (ports 80, 443, 8000)"
# Oracle's Ubuntu images reject everything except SSH in iptables
if command -v iptables >/dev/null && sudo iptables -S INPUT 2>/dev/null | grep -q -- '-j REJECT'; then
	for port in 80 443 8000; do
		sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null ||
			sudo iptables -I INPUT 5 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
	done
	if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save; fi
fi
if command -v ufw >/dev/null && sudo ufw status | grep -q 'Status: active'; then
	sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 8000/tcp
fi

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
if [ "$MEM_MB" -lt 2500 ] && ! grep -q 'Better OU: low memory' config/config.js; then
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
git checkout -q -- . && git clean -qfd -e caches/ -e node_modules/ -e .betterou-patch
git checkout -q "$CLIENT_COMMIT"
git apply "$SERVER_DIR/client/betterou-client.patch"
mkdir -p caches
ln -sfn "$SERVER_DIR" caches/pokemon-showdown
npm install --no-audit --no-fund
node build full --no-update
sha256sum "$SERVER_DIR/client/betterou-client.patch" | cut -d' ' -f1 > .betterou-patch
mkdir -p play.pokemonshowdown.com/fx && cp "$SERVER_DIR/client/betterou-bg.jpg" play.pokemonshowdown.com/fx/betterou-bg.jpg
cp "$SERVER_DIR/client/dynamax-band.png" play.pokemonshowdown.com/fx/dynamax-band.png

step "Services systemd"
if [ -z "${NO_HTTPS:-}" ]; then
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
ExecStart=$NODE_DIR/bin/node pokemon-showdown start --skip-build 8000 --no-security
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
sudo tee /etc/systemd/system/better-ou-client.service >/dev/null <<UNIT
[Unit]
Description=Better OU client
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
# automatic updates from GitHub, and remember which version is installed
bash "$SERVER_DIR/tools/better-ou/install-auto-update.sh"
git -C "$SERVER_DIR" rev-parse HEAD > "$HOME/.better-ou-deployed"

ip=$(public_ip || echo IP_DU_SERVEUR)
if [ -z "${NO_HTTPS:-}" ]; then
	step "HTTPS (Caddy + Let's Encrypt)"
	DOMAIN=${DOMAIN:-${ip//./-}.sslip.io}
	if ! sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy; then
		# not packaged by this distribution: official Caddy repository
		sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq gnupg
		curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
			sudo gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
		curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt |
			sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
		sudo apt-get update -qq
		sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy
	fi
	sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
# better-ou
$DOMAIN {
	encode gzip
	@root path /
	rewrite @root /testclient-old.html
	@showdown path /showdown/* /avatars/* /custom.css
	reverse_proxy @showdown 127.0.0.1:8000
	reverse_proxy 127.0.0.1:8080
}
CADDY
	if grep -q '^exports.proxyip' "$SERVER_DIR/config/config.js"; then
		sed -i "s|^exports.proxyip = .*|exports.proxyip = ['127.0.0.1'];|" "$SERVER_DIR/config/config.js"
	else
		echo "exports.proxyip = ['127.0.0.1'];" >> "$SERVER_DIR/config/config.js"
	fi
	sudo systemctl enable caddy
	sudo systemctl restart caddy better-ou
	URL="https://$DOMAIN/"
else
	URL="http://$ip/"
fi

step "Démarrage du serveur"
for _ in $(seq 1 120); do
	curl -s -m 2 localhost:8000/showdown/info >/dev/null && break
	sleep 5
done

printf '\n\033[1;32mC'"'"'est prêt ! Ouvre %s dans ton navigateur.\033[0m\n' "$URL"
echo "Choisis ton pseudo en tapant /trn TonPseudo,0, dans le chat."
