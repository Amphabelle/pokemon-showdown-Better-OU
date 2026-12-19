#!/usr/bin/env bash
# Installs the systemd timer that keeps the Better OU server up to date with GitHub.
set -euo pipefail
SERVER_DIR=$HOME/pokemon-showdown-Better-OU
NODE_DIR=$HOME/.local/node
# Run by the timer itself without sudo rights: everything is already installed
if ! sudo -n true 2>/dev/null && [ ! -t 2 ]; then exit 0; fi
# Lets the timer restart the Better OU services (and nothing else) without a password
SYSTEMCTL=$(command -v systemctl)
echo "$USER ALL=(root) NOPASSWD: $SYSTEMCTL restart better-ou better-ou-client, $SYSTEMCTL daemon-reload" |
	sudo tee /etc/sudoers.d/better-ou >/dev/null
sudo chmod 440 /etc/sudoers.d/better-ou
sudo tee /etc/systemd/system/better-ou-update.service >/dev/null <<UNIT
[Unit]
Description=Better OU: install new versions from GitHub
After=network-online.target

[Service]
Type=oneshot
User=$USER
Environment=HOME=$HOME
Environment=PATH=$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/bin/bash $SERVER_DIR/tools/better-ou/auto-update.sh
UNIT
sudo tee /etc/systemd/system/better-ou-update.timer >/dev/null <<UNIT
[Unit]
Description=Better OU: check GitHub for new versions every 15 minutes

[Timer]
OnBootSec=5min
OnUnitActiveSec=15min

[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now better-ou-update.timer
