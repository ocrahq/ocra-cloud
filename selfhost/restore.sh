#!/bin/sh
# Restores a backup.sh folder into this deployment, a fresh one included:
# the database's rows, and the secrets volume whose master key opens the keys
# they hold. The database's password stays this deployment's own: Postgres
# took it when its data folder was made, so the backup's would lock the
# server out. docs/self-hosting.md, Backups.
set -eu
cd "$(dirname "$0")"

from="${1:?usage: ./restore.sh backups/<UTC time>}"
for file in ocra.dump secrets.tar; do
  [ -f "$from/$file" ] || { echo "$from/$file is missing" >&2; exit 1; }
done

docker compose up -d --wait postgres
docker compose stop ocra
docker compose run --rm --no-deps -T secrets tar -xf - -C / secrets < "$from/secrets.tar"
docker compose exec -T postgres pg_restore -U ocra -d ocra --clean --if-exists < "$from/ocra.dump"
docker compose up -d --wait
echo "Restored $from: sign in, and check the setup page's Health step."
