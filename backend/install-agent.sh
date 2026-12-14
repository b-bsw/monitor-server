#!/bin/sh
# Run on the target Linux machine with a prepared environment file.
set -eu
if [ "$(id -u)" != 0 ] || [ "$#" != 2 ]; then
  echo "Usage: sudo sh install-agent.sh ./monitor-agent ./agent.env" >&2
  exit 1
fi
init=manual
if [ -d /run/systemd/system ] && command -v systemctl >/dev/null; then
  init=systemd
elif command -v rc-update >/dev/null && command -v rc-service >/dev/null && [ -x /sbin/openrc-run ]; then
  init=openrc
fi
test -x "$1"
grep -q '^MONITOR_URL=https://' "$2"
grep -Eq '^MONITOR_TOKEN=.{32,}$' "$2"
if ! id monitor-agent >/dev/null 2>&1; then
  shell=$(command -v nologin || echo /bin/false)
  if command -v useradd >/dev/null; then
    useradd --system --no-create-home --shell "$shell" monitor-agent
  elif command -v adduser >/dev/null && [ -e /etc/alpine-release ]; then
    adduser -S -D -H -s "$shell" monitor-agent
  else
    echo "Create the monitor-agent account first, or run the binary directly with --env-file." >&2
    exit 1
  fi
fi
mkdir -p /usr/local/bin
install -m 0755 "$1" /usr/local/bin/monitor-agent
install -m 0600 "$2" /etc/monitor-agent.env
if [ "$init" != systemd ]; then
  chown monitor-agent /etc/monitor-agent.env
  if [ "$init" = manual ]; then
    echo 'Installed. Run as monitor-agent under your supervisor: /usr/local/bin/monitor-agent --env-file /etc/monitor-agent.env'
    exit 0
  fi
  cat >/etc/init.d/monitor-agent <<'OPENRC'
#!/sbin/openrc-run
command="/usr/local/bin/monitor-agent"
command_args="--env-file /etc/monitor-agent.env"
command_user="monitor-agent"
command_background=true
pidfile="/run/monitor-agent.pid"
depend() {
  need net
}
OPENRC
  chmod 0755 /etc/init.d/monitor-agent
  rc-update add monitor-agent default
  rc-service monitor-agent restart
  exit 0
fi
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
