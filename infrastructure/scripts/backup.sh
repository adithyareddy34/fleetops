#!/usr/bin/env bash
# ==============================================================================
# FleetOps PostgreSQL Automated Production Backup Script
# Preserves btree_gist, pgvector extensions, tables, sequences, and indexes.
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/fleetops}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/fleetops_db_backup_${TIMESTAMP}.dump"
LOG_FILE="${BACKUP_DIR}/backup.log"

mkdir -p "${BACKUP_DIR}"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting FleetOps PostgreSQL backup..." | tee -a "${LOG_FILE}"

# Execute custom-format binary pg_dump (supports parallel restore and compression)
PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-fleetops_user}" \
  -d "${POSTGRES_DB:-fleetops_db}" \
  -F c \
  -b \
  -v \
  -f "${BACKUP_FILE}" 2>> "${LOG_FILE}"

FILESIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup complete: ${BACKUP_FILE} (${FILESIZE})" | tee -a "${LOG_FILE}"

# Retention Policy: Prune backups older than 30 days
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Pruning backups older than 30 days..." | tee -a "${LOG_FILE}"
find "${BACKUP_DIR}" -name "fleetops_db_backup_*.dump" -type f -mtime +30 -delete

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup lifecycle completed successfully." | tee -a "${LOG_FILE}"
