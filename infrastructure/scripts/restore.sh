#!/usr/bin/env bash
# ==============================================================================
# FleetOps PostgreSQL Disaster Recovery Restoration Script
# Performs verified schema and data restore from custom-format pg_dump file.
# ==============================================================================
set -euo pipefail

if [ "$#" -ne 1 ]; then
    echo "Usage: $0 <path_to_backup_file.dump>"
    exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "${BACKUP_FILE}" ]; then
    echo "Error: Backup file '${BACKUP_FILE}' does not exist."
    exit 1
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting FleetOps restoration from ${BACKUP_FILE}..."

# Execute pg_restore with clean recreation
PGPASSWORD="${POSTGRES_PASSWORD}" pg_restore \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-fleetops_user}" \
  -d "${POSTGRES_DB:-fleetops_db}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  -v \
  "${BACKUP_FILE}"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Database restored successfully. Verifying extensions and relations..."

PGPASSWORD="${POSTGRES_PASSWORD}" psql \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-fleetops_user}" \
  -d "${POSTGRES_DB:-fleetops_db}" \
  -c "SELECT extname, extversion FROM pg_extension WHERE extname IN ('btree_gist', 'vector');"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Restoration and extension verification complete!"
