#!/bin/bash
# Daily Postgres backup. Install on the VPS (as the deploy user):
#   crontab -e  →  15 3 * * * cd /path/to/scheduler && ./scripts/backup.sh >> backups/backup.log 2>&1
# Keeps RETENTION_DAYS of gzipped dumps in ./backups. These live on the same disk as the
# database: copy them off the VPS too (e.g. rclone to object storage) or a disk loss takes both.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a

RETENTION_DAYS=${RETENTION_DAYS:-14}
mkdir -p backups
FILE="backups/backup_$(date +%Y%m%d_%H%M%S).sql.gz"

docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$FILE"

# An empty/tiny file means pg_dump failed silently; keep the old ones in that case.
if [ "$(stat -c%s "$FILE")" -lt 1000 ]; then
  echo "$(date) backup looks empty: $FILE" >&2
  exit 1
fi

find backups -name "backup_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
echo "$(date) ok $FILE"
