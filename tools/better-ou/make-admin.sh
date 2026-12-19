#!/usr/bin/env bash
# Better OU: give a global rank to a name, on the running server (no restart).
#
#   bash tools/better-ou/make-admin.sh NAME        # admin (~)
#   bash tools/better-ou/make-admin.sh NAME @      # other ranks: & @ % + or "remove"
#
# The name must already be protected with /register, otherwise nobody could
# use it (the server refuses staff names without a password).
set -euo pipefail
cd "$(dirname "$0")/../.."

NAME="${1:-}"
RANK="${2:-~}"
if [ -z "$NAME" ]; then
	echo "Usage: bash tools/better-ou/make-admin.sh PSEUDO [~|&|@|%|+|remove]" >&2
	exit 1
fi
case "$RANK" in
	'~'|'&'|'@'|'%'|'+'|remove) ;;
	*) echo "Rang inconnu : $RANK (choisir parmi ~ & @ % + remove)" >&2; exit 1 ;;
esac
export PATH="$HOME/.local/node/bin:$PATH"

SOCKET=logs/repl/app
if [ ! -S "$SOCKET" ]; then
	echo "Le serveur ne tourne pas (pas de $SOCKET)." >&2
	exit 1
fi

node - "$SOCKET" "$NAME" "$RANK" <<'EOF'
const net = require('net');
const [socketPath, name, rank] = process.argv.slice(2);
const userid = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
if (!userid) { console.error('Pseudo invalide.'); process.exit(1); }
let accounts = {};
try { accounts = JSON.parse(require('fs').readFileSync('config/better-ou-accounts.json', 'utf8')); } catch {}
if (rank !== 'remove' && !accounts[userid]) {
	console.error(`"${name}" n'a pas de mot de passe. Connectez-vous d'abord avec ce pseudo sur le site et tapez /register MOTDEPASSE, puis relancez cette commande.`);
	process.exit(1);
}
const code = rank === 'remove' ?
	`Users.globalAuth.delete(${JSON.stringify(userid)}); Users.globalAuth.save(); Users.get(${JSON.stringify(userid)})?.updateGroup(true); 'ok'` :
	`Users.globalAuth.set(${JSON.stringify(userid)}, ${JSON.stringify(rank)}, ${JSON.stringify(accounts[userid].name)}); Users.globalAuth.save(); 'ok'`;
const socket = net.connect(socketPath);
let out = '';
socket.on('data', d => {
	out += d;
	if (out.includes("'ok'")) {
		console.log(rank === 'remove' ? `${name} n'a plus de rang.` : `${name} a maintenant le rang ${rank}.`);
		socket.end();
		process.exit(0);
	}
});
socket.on('connect', () => socket.write(code + '\n'));
socket.on('error', e => { console.error(`Connexion au serveur impossible : ${e.message}`); process.exit(1); });
setTimeout(() => { console.error(`Pas de réponse du serveur :\n${out}`); process.exit(1); }, 15000);
EOF
