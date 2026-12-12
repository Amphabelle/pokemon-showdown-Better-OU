#!/usr/bin/env bash
# Puts the Better OU server behind HTTPS (free Let's Encrypt certificate, via Caddy).
# Run on the VM after install-server.sh:
#
#   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/enable-https.sh | bash
#
# Without a domain name, it uses <ip-with-dashes>.sslip.io, which always points to the VM's IP.
# To use your own domain: DOMAIN=bou.example.com bash enable-https.sh
set -euo pipefail

SERVER_DIR=$HOME/pokemon-showdown-Better-OU
CLIENT_DIR=$HOME/pokemon-showdown-client

if [ -z "${DOMAIN:-}" ]; then
	ip=$(curl -fsS -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null || curl -fsS https://api.ipify.org)
	DOMAIN="${ip//./-}.sslip.io"
fi
echo "Domaine : $DOMAIN"

sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy

# the client now listens only locally, Caddy serves it on 80/443
sudo sed -i "s|play.pokemonshowdown.com 80 8000\$|play.pokemonshowdown.com 8080 443 127.0.0.1|" /etc/systemd/system/better-ou-client.service

sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
# better-ou
$DOMAIN {
	encode gzip
	@root path /
	redir @root /testclient-old.html?~~{host}:443 302
	@showdown path /showdown/* /avatars/* /custom.css
	reverse_proxy @showdown 127.0.0.1:8000
	reverse_proxy 127.0.0.1:8080
}
CADDY

# the server sees the players' real IPs through the proxy
if grep -q '^exports.proxyip' "$SERVER_DIR/config/config.js"; then
	sed -i "s|^exports.proxyip = .*|exports.proxyip = ['127.0.0.1'];|" "$SERVER_DIR/config/config.js"
else
	echo "exports.proxyip = ['127.0.0.1'];" >> "$SERVER_DIR/config/config.js"
fi

sudo systemctl daemon-reload
sudo systemctl restart better-ou better-ou-client
sudo systemctl enable caddy
sudo systemctl restart caddy

printf '\n\033[1;32mHTTPS activé ! Ouvre https://%s/ (le certificat peut prendre une minute à arriver).\033[0m\n' "$DOMAIN"
