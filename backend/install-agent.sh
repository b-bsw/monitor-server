#!/bin/sh
# Run on the target Linux machine with a prepared environment file.
set -eu
if [ "$(id -u)" != 0 ] || [ "$#" != 2 ]; then
  echo "Usage: sudo sh install-agent.sh ./monitor-agent ./agent.env" >&2
  exit 1
fi
command -v systemctl >/dev/null
test -x "$1"
grep -q '^MONITOR_URL=https://' "$2"
grep -Eq '^MONITOR_TOKEN=.{32,}$' "$2"
if ! id monitor-agent >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin monitor-agent
fi
install -m 0755 "$1" /usr/local/bin/monitor-agent
install -m 0600 "$2" /etc/monitor-agent.env
cat >/etc/systemd/system/monitor-agent.service <<'UNIT'
[Unit]
Description=Linux monitoring agent
After=network-online.target
Wants=network-online.target

[Service]
User=monitor-agent
EnvironmentFile=/etc/monitor-agent.env
ExecStart=/usr/local/bin/monitor-agent
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelModules=yes
ProtectKernelTunables=yes
ProtectControlGroups=yes
PrivateTmp=yes
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable monitor-agent.service
systemctl restart monitor-agent.service
systemctl is-active monitor-agent.service
