#!/usr/bin/env bash
# One-time setup for Ubuntu 22.04 / 24.04: make, git, curl, Python 3, Node 20, Docker Engine + Compose plugin.
# Safe to re-run. Uses sudo. Does not touch your project files.
set -euo pipefail
missing() { ! command -v "$1" >/dev/null 2>&1; }

sudo apt-get update
sudo apt-get install -y make git curl unzip python3 ca-certificates gnupg

if missing node || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if missing docker || ! docker compose version >/dev/null 2>&1; then
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
    | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
sudo systemctl enable --now docker

if ! id -nG "$USER" | grep -qw docker; then
  sudo usermod -aG docker "$USER"
  echo ">> You were added to the 'docker' group: LOG OUT AND LOG IN AGAIN (or run: newgrp docker) before 'make up'."
fi

busy=""
for p in 5432 6379 5672 15672 9000 9001 8080 5173 8025 1025; do
  ss -ltn "( sport = :$p )" 2>/dev/null | grep -q LISTEN && busy="$busy $p"
done
if [ -n "$busy" ]; then
  echo ">> WARNING: these ports are already used on this machine:$busy"
  echo "   EduFlow needs them. Stop local services, e.g.: sudo systemctl stop postgresql redis-server rabbitmq-server"
else
  echo ">> Ports OK."
fi
echo "Installed versions:"; node -v; docker --version; docker compose version
