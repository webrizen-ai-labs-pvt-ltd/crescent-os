#!/usr/bin/env bash
# Installs Crescent OS the way the README says, then backs up, restores and restarts it. Meant for a clean machine such as
# GitHub's: it uses its own Compose project and removes it afterwards.
set -euo pipefail
cd "$(dirname "$0")/.."

env_file=$(mktemp)
dump=$(mktemp)
sed -e "s/^SETUP_TOKEN=.*/SETUP_TOKEN=$(openssl rand -hex 32)/" -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 16)/" .env.example > "$env_file"
compose() { docker compose -p crescent-test --env-file "$env_file" "$@"; }
query() { compose exec -T db psql -U crescent -d crescent -Atc "$1"; }
finish() { status=$?; [ $status -eq 0 ] || compose logs --tail 60; compose down -v --remove-orphans > /dev/null 2>&1 || true; rm -f "$env_file" "$dump"; exit $status; }
trap finish EXIT
ready() { for _ in $(seq 60); do curl -fsS http://127.0.0.1:3000/api/health > /dev/null 2>&1 && return; sleep 1; done; echo "The app didn't start"; return 1; }
same() { [ "$2" = "$3" ] || { echo "FAIL $1: expected '$2', got '$3'"; return 1; }; echo "ok   $1"; }

compose up -d --build
ready
echo "ok   starts with only a setup code and a database password"
same "opens the setup page" 200 "$(curl -sL -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/)"
same "doesn't run as root" node "$(compose exec -T app whoami | tr -d '\r')"

query "insert into company (name, timezone) values ('Acme', 'Asia/Kolkata')" > /dev/null
compose exec -T db pg_dump -U crescent -Fc crescent > "$dump"
query "update company set name = 'Changed after the backup'" > /dev/null
compose stop app
compose exec -T db pg_restore -U crescent -d crescent --clean --if-exists --single-transaction < "$dump"
compose start app
ready
same "brings a backup back" Acme "$(query 'select name from company')"

compose down
compose up -d
ready
same "keeps data when everything is replaced" Acme "$(query 'select name from company')"

compose stop db
sleep 2
same "says when the database is down" 503 "$(curl -s -m 20 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/api/health)"
compose start db
ready
echo "ok   recovers by itself when the database is back"
