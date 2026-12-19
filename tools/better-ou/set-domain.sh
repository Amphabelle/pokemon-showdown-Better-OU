#!/usr/bin/env bash
# Gives the Better OU site a nicer address (e.g. a free DuckDNS name), with HTTPS.
# The old address keeps working.
#   curl -fsSL .../tools/better-ou/set-domain.sh | bash -s pokemonshowdownbou.duckdns.org
set -euo pipefail
DOMAIN=${1:?Usage: set-domain.sh mon-nom.duckdns.org}
CADDYFILE=/etc/caddy/Caddyfile
if ! grep -q '# better-ou' "$CADDYFILE" 2>/dev/null; then
	echo "HTTPS n'est pas installé sur ce serveur (tools/better-ou/enable-https.sh d'abord)." >&2
	exit 1
fi
ip=$(curl -fsS -m 5 https://api.ipify.org || true)
resolved=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1 {print $1}' || true)
if [ -n "$ip" ] && [ "$resolved" != "$ip" ]; then
	echo "Attention : $DOMAIN pointe vers '${resolved:-rien}', pas vers ce serveur ($ip)."
	echo "Sur duckdns.org, mets $ip dans le champ « current ip » de ton nom, puis relance."
	exit 1
fi
# site address line: "a.sslip.io {" -> "DOMAIN, a.sslip.io {"
if ! grep -qE "(^|[ ,])$DOMAIN([ ,]|$)" "$CADDYFILE"; then
	sudo sed -i -E "0,/^[^#[:space:]].*\{$/s//$DOMAIN, &/" "$CADDYFILE"
fi
# show the site on the plain address (no more "/testclient-old.html?~~..." in the address bar)
sudo sed -i -E 's|^([[:space:]]*)redir @root /testclient-old\.html.*$|\1rewrite @root /testclient-old.html|' "$CADDYFILE"
sudo caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
sudo systemctl reload caddy || sudo systemctl restart caddy
echo "$DOMAIN" > "$HOME/.better-ou-domain"
printf '\033[1;32mC'"'"'est prêt : https://%s/\033[0m (le certificat HTTPS peut prendre une minute)\n' "$DOMAIN"
