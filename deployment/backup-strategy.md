# KantaSwara — Backup & Recovery Strategy

---

## Backup Schedule

| Component | Method | Frequency | Retention | Storage |
|-----------|--------|:---------:|:---------:|---------|
| PostgreSQL | pg_dump (full) | Daily 2:00 AM | 30 days | Supabase Storage / S3 |
| PostgreSQL | WAL archiving | Continuous | 7 days | Local + offsite |
| Redis | RDB snapshot | Every 15 min | 3 days | Docker volume |
| Redis | AOF log | Continuous | 1 day | Docker volume |
| ChromaDB | Volume snapshot | Daily 3:00 AM | 14 days | Offsite backup |
| Supabase Storage | Provider-managed | Built-in | Per plan | Supabase |
| Application Config | Git repository | Every commit | Infinite | GitHub |

## PostgreSQL Backup Script

```bash
#!/bin/bash
# /opt/kantaswara/scripts/backup-db.sh
set -euo pipefail

BACKUP_DIR="/opt/kantaswara/backups"
DB_NAME="kantaswara"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/kantaswara_${DATE}.sql.gz"

# Create backup
docker exec kantaswara-postgres pg_dump -U kantaswara -Fc ${DB_NAME} | gzip > "${BACKUP_FILE}"

# Encrypt
gpg --symmetric --cipher-algo AES256 --batch --passphrase-file /opt/kantaswara/secrets/backup.key "${BACKUP_FILE}"
rm "${BACKUP_FILE}"

# Upload to offsite (Supabase Storage or S3)
# aws s3 cp "${BACKUP_FILE}.gpg" s3://kantaswara-backups/

# Cleanup old local backups (keep 7 days)
find ${BACKUP_DIR} -name "*.gpg" -mtime +7 -delete

echo "✅ Backup completed: ${BACKUP_FILE}.gpg"
```

## Recovery Procedures

### Full Database Recovery
```bash
# 1. Stop application
docker compose -f docker-compose.prod.yml stop backend

# 2. Decrypt backup
gpg --decrypt --passphrase-file /opt/kantaswara/secrets/backup.key \
  kantaswara_20240618.sql.gz.gpg > kantaswara_20240618.sql.gz

# 3. Restore
gunzip kantaswara_20240618.sql.gz
docker exec -i kantaswara-postgres pg_restore -U kantaswara -d kantaswara -c < kantaswara_20240618.sql

# 4. Run migrations
docker compose exec backend npx prisma migrate deploy

# 5. Restart
docker compose -f docker-compose.prod.yml start backend
```

### Redis Recovery
```bash
# Redis auto-recovers from AOF on restart
docker compose restart redis
```

### ChromaDB Recovery
```bash
# Restore from volume snapshot
docker compose stop chromadb
docker volume rm kantaswara_chromadb_data
# Restore volume from backup
docker compose up -d chromadb
```

### Full Disaster Recovery
```
RTO (Recovery Time Objective): 1 hour
RPO (Recovery Point Objective): 24 hours (daily backup)

1. Provision new VPS
2. Install Docker + Docker Compose
3. Clone repository
4. Restore .env / secrets
5. Restore PostgreSQL from latest backup
6. docker compose up -d
7. Verify health checks
8. Update DNS if needed
```

---

## Deployment Guide

### Prerequisites
- VPS: Ubuntu 22.04+, 4 vCPU, 8GB RAM, 100GB SSD
- Docker Engine 24+ & Docker Compose v2+
- Domain with DNS configured
- SSL certificates (Let's Encrypt / Certbot)

### Initial Setup
```bash
# 1. Clone repo
git clone https://github.com/Vishnu-b-k/Kanta-swara.git /opt/kantaswara
cd /opt/kantaswara

# 2. Configure environment
cp .env.example .env
# Edit .env with production values

# 3. Setup SSL
certbot certonly --standalone -d kantaswara.com -d api.kantaswara.com
cp /etc/letsencrypt/live/kantaswara.com/fullchain.pem deployment/docker/ssl/
cp /etc/letsencrypt/live/kantaswara.com/privkey.pem deployment/docker/ssl/

# 4. Start services
docker compose -f deployment/docker/docker-compose.prod.yml up -d

# 5. Run migrations
docker compose -f deployment/docker/docker-compose.prod.yml exec backend npx prisma migrate deploy

# 6. Setup backup cron
echo "0 2 * * * /opt/kantaswara/scripts/backup-db.sh" | crontab -

# 7. Verify
curl -f https://kantaswara.com/health/ready
```
