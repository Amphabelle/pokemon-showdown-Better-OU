#!/usr/bin/env bash
# Creates the Better OU server on Oracle Cloud (Always Free Ampere A1), retrying
# until Oracle has capacity. Run it in the Oracle Cloud Shell (">_" button in the console):
#
#   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/oracle-create-instance.sh | bash
#
# It uses the VCN named "betterou" (created with the VCN wizard), opens ports 80/443,
# and gives the instance the Better OU install script as its cloud-init script.
# Options (environment variables): OCPUS (default 1), MEMORY_GB (default 6), VCN_NAME, WAIT_SECONDS.
set -uo pipefail

NAME=better-ou
VCN_NAME=${VCN_NAME:-betterou}
OCPUS=${OCPUS:-1}
MEMORY_GB=${MEMORY_GB:-6}
WAIT_SECONDS=${WAIT_SECONDS:-90}
SHAPE=VM.Standard.A1.Flex
INSTALL_URL=https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh
WORK=$HOME/better-ou-oracle
mkdir -p "$WORK"

say() { printf '\033[1;34m[%s] %s\033[0m\n' "$(date +%H:%M:%S)" "$*"; }
fail() { printf '\033[1;31m%s\033[0m\n' "$*"; exit 1; }

C=${OCI_TENANCY:-}
[ -n "$C" ] || C=$(oci iam compartment list --all --compartment-id-in-subtree true --query 'data[0]."compartment-id"' --raw-output 2>/dev/null)
[ -n "$C" ] || fail "Impossible de trouver ton compte (tenancy). Lance ce script dans la Cloud Shell d'Oracle."

say "Recherche du réseau '$VCN_NAME'..."
VCN=$(oci network vcn list --compartment-id "$C" --display-name "$VCN_NAME" --lifecycle-state AVAILABLE --query 'data[0].id' --raw-output 2>/dev/null)
SUBNET=
if [ -n "$VCN" ] && [ "$VCN" != null ]; then
	SUBNET=$(oci network subnet list --compartment-id "$C" --vcn-id "$VCN" --query 'data[?"prohibit-public-ip-on-vnic"==`false`] | [0].id' --raw-output)
else
	# not found by name: use the first network that has a public subnet
	for v in $(oci network vcn list --compartment-id "$C" --lifecycle-state AVAILABLE --query 'data[].id' --raw-output | tr -d '[]", '); do
		s=$(oci network subnet list --compartment-id "$C" --vcn-id "$v" --query 'data[?"prohibit-public-ip-on-vnic"==`false`] | [0].id' --raw-output)
		if [ -n "$s" ] && [ "$s" != null ]; then
			VCN=$v
			SUBNET=$s
			break
		fi
	done
fi
[ -n "$SUBNET" ] && [ "$SUBNET" != null ] ||
	fail "Aucun réseau avec un subnet public. Crée-en un avec Networking > Virtual cloud networks > Start VCN Wizard > 'Create VCN with Internet Connectivity'."
say "Réseau : $(oci network vcn get --vcn-id "$VCN" --query 'data."display-name"' --raw-output)"

say "Ouverture des ports 80 et 443..."
SL=$(oci network vcn get --vcn-id "$VCN" --query 'data."default-security-list-id"' --raw-output)
oci network security-list get --security-list-id "$SL" --query 'data."ingress-security-rules"' > "$WORK/ingress.json"
python3 - "$WORK/ingress.json" <<'PY'
import json, sys
path = sys.argv[1]
rules = json.load(open(path))
def has(port):
	for r in rules:
		o = (r.get('tcp-options') or {}).get('destination-port-range') or {}
		if r.get('protocol') == '6' and r.get('source') == '0.0.0.0/0' and o.get('min', 0) <= port <= o.get('max', -1):
			return True
	return False
for port in (80, 443):
	if not has(port):
		rules.append({
			'protocol': '6', 'source': '0.0.0.0/0', 'source-type': 'CIDR_BLOCK', 'is-stateless': False,
			'tcp-options': {'destination-port-range': {'min': port, 'max': port}},
			'description': 'Better OU',
		})
json.dump(rules, open(path, 'w'))
PY
oci network security-list update --security-list-id "$SL" --ingress-security-rules "file://$WORK/ingress.json" --force >/dev/null ||
	fail "Impossible de modifier la Security List."

say "Recherche de l'image Ubuntu 24.04 (ARM)..."
IMAGE=$(oci compute image list --compartment-id "$C" --operating-system "Canonical Ubuntu" --operating-system-version "24.04" \
	--shape "$SHAPE" --sort-by TIMECREATED --sort-order DESC --query 'data[0].id' --raw-output)
[ -n "$IMAGE" ] && [ "$IMAGE" != null ] || fail "Image Ubuntu 24.04 introuvable."

ADS=$(oci iam availability-domain list --compartment-id "$C" --query 'data[].name' --raw-output | tr -d '[]", ' | grep -v '^$')

# RSA: the Cloud Shell runs in FIPS mode, which refuses ed25519 keys
if [ ! -s "$WORK/ssh-key.pub" ]; then
	rm -f "$WORK/ssh-key" "$WORK/ssh-key.pub"
	ssh-keygen -q -t rsa -b 4096 -N '' -f "$WORK/ssh-key" || fail "Impossible de créer la clé SSH."
fi
printf '#!/bin/bash\ncurl -fsSL %s | bash\n' "$INSTALL_URL" > "$WORK/cloud-init.sh"

existing() {
	oci compute instance list --compartment-id "$C" --display-name "$NAME" \
		--query 'data[?"lifecycle-state"!=`TERMINATED` && "lifecycle-state"!=`TERMINATING`] | [0].id' --raw-output 2>/dev/null
}

attempt=0
while true; do
	id=$(existing)
	if [ -n "$id" ] && [ "$id" != null ]; then break; fi
	for AD in $ADS; do
		for FD in FAULT-DOMAIN-1 FAULT-DOMAIN-2 FAULT-DOMAIN-3; do
			attempt=$((attempt + 1))
			say "Essai $attempt ($FD)..."
			out=$(oci compute instance launch --compartment-id "$C" --availability-domain "$AD" --fault-domain "$FD" \
				--shape "$SHAPE" --shape-config "{\"ocpus\": $OCPUS, \"memoryInGBs\": $MEMORY_GB}" \
				--image-id "$IMAGE" --subnet-id "$SUBNET" --assign-public-ip true --display-name "$NAME" \
				--ssh-authorized-keys-file "$WORK/ssh-key.pub" --user-data-file "$WORK/cloud-init.sh" \
				--query 'data.id' --raw-output 2>&1)
			if [[ "$out" == ocid1.instance* ]]; then
				id=$out
				break 3
			elif grep -qiE 'capacity|TooManyRequests|InternalError|timed out|ServiceUnavailable' <<<"$out"; then
				echo "  pas de place pour l'instant"
			else
				echo "$out"
				fail "Erreur inattendue (voir ci-dessus)."
			fi
		done
	done
	say "Nouvel essai dans $WAIT_SECONDS s (laisse cette fenêtre ouverte)."
	sleep "$WAIT_SECONDS"
done

say "Instance créée ! Démarrage..."
for _ in $(seq 1 90); do
	state=$(oci compute instance get --instance-id "$id" --query 'data."lifecycle-state"' --raw-output 2>/dev/null)
	[ "$state" = RUNNING ] && break
	sleep 10
done
ip=$(oci compute instance list-vnics --instance-id "$id" --query 'data[0]."public-ip"' --raw-output)
printf '\n\033[1;32mL'"'"'instance Better OU tourne : IP publique %s\033[0m\n' "$ip"
echo "L'installation se fait toute seule (30 à 60 minutes)."
echo "Ensuite, ouvre https://${ip//./-}.sslip.io/"
echo "Clé SSH (si besoin) : $WORK/ssh-key  ->  ssh -i $WORK/ssh-key ubuntu@$ip"
