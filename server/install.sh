#!/usr/bin/env bash
# CRM Learn home server: one-time setup for Zorin OS / Ubuntu.
# Run once:   bash install.sh
# After this, the pipeline runs by itself every day at 06:00 and after every reboot. Nothing else to do.
set -euo pipefail

DIR="$HOME/crm-learn-server"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "== CRM Learn server setup =="

# 1. System packages (asks for your password once)
sudo apt-get update -qq
sudo apt-get install -y -qq git python3 python3-venv curl

# 2. Folder, code and Python environment
mkdir -p "$DIR/logs"
cp "$SRC/pipeline.py" "$DIR/"
[ -f "$DIR/config.env" ] || cp "$SRC/config.example.env" "$DIR/config.env"
python3 -m venv "$DIR/venv"
"$DIR/venv/bin/pip" install -q --upgrade pip
"$DIR/venv/bin/pip" install -q trafilatura pypdf

# 3. Background service: daily at 06:00 and 5 minutes after every boot, even when you're not logged in
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/crm-learn.service" <<EOF
[Unit]
Description=CRM Learn daily pipeline
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory=$DIR
ExecStart=$DIR/venv/bin/python $DIR/pipeline.py
EOF
cat > "$HOME/.config/systemd/user/crm-learn.timer" <<EOF
[Unit]
Description=Run CRM Learn pipeline daily

[Timer]
OnCalendar=*-*-* 06:00:00
OnBootSec=5min
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF
sudo loginctl enable-linger "$USER"
systemctl --user daemon-reload
systemctl --user enable --now crm-learn.timer

# 4. Keep the laptop awake with the lid closed and never suspend (it's a server now)
sudo sed -i -E 's/^#?HandleLidSwitch=.*/HandleLidSwitch=ignore/; s/^#?HandleLidSwitchExternalPower=.*/HandleLidSwitchExternalPower=ignore/' /etc/systemd/logind.conf
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null
sudo systemctl restart systemd-logind || true

# 5. First run now, in the background
systemctl --user start crm-learn.service --no-block
echo
echo "Done. The pipeline is running in the background and will run daily at 06:00."
echo "  Your settings:  $DIR/config.env   (paste the keys from STEPS_FOR_YOU.md, then nothing else to do)"
echo "  Today's log:    $DIR/logs/$(date +%F).log"
echo "  Run it now:     systemctl --user start crm-learn.service"
echo "  Status:         systemctl --user list-timers crm-learn.timer"
