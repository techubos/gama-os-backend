# GAMA OS - Production Runbook

> **Last Updated:** 2026-04-01
> **Version:** 1.0.0

---

## 1. Sistema Overview

### 1.1 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND                              │
│  Next.js 14+ (App Router) / React / TanStack Query       │
└─────────────────────┬───────────────────────────────────────┘
                      │ HTTPS
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                        BACKEND                               │
│  Express.js + TypeScript + Prisma ORM                     │
│  Port: 3001 (desenvolvimento) / 3000 (produção)          │
└─────────────────────┬───────────────────────────────────────┘
                      │
        ┌───────────┼───────────┐
        ▼           ▼           ▼
┌─────────────┐ ┌─────────┐ ┌─────────────┐
│ PostgreSQL  │ │  Redis  │ │  External  │
│  Database   │ │  Cache  │ │  Services  │
└─────────────┘ └─────────┘ └─────────────┘
```

### 1.2 Stack

| Component | Technology | Version |
|-----------|------------|---------|
| Backend | Node.js | 20.x |
| Backend Framework | Express.js | 4.x |
| Language | TypeScript | 5.x |
| ORM | Prisma | 6.x |
| Database | PostgreSQL | 15+ |
| Cache | Redis | 7.x |
| Frontend | Next.js | 14+ |
| Auth | JWT + Refresh Tokens | - |

### 1.3 Key Ports

| Service | Port | Environment |
|---------|------|-------------|
| Backend API | 3000 | Production |
| Backend API | 3001 | Development |
| PostgreSQL | 5432 | All |
| Redis | 6379 | All |

---

## 2. Deployment Checklist

### 2.1 Pre-Deployment

```bash
# 1. Verify all tests pass
npm run test          # Unit tests
npm run test:e2e      # E2E tests (if exists)

# 2. Build verification
npm run build         # Next.js build
npx tsc --noEmit     # TypeScript check (0 errors required)

# 3. Security audit
npm audit            # Check for vulnerabilities
npm audit --fix      # Auto-fix if possible

# 4. Database migrations (if needed)
npx prisma migrate deploy    # Production migration
npx prisma generate          # Regenerate client
```

### 2.2 Environment Variables

**Required Environment Variables:**

```bash
# Database
DATABASE_URL="postgresql://user:password@host:5432/gamaos?schema=public"

# Redis
REDIS_URL="redis://localhost:6379"

# JWT
JWT_SECRET="[32+ character random string]"
JWT_REFRESH_SECRET="[32+ character random string]"
JWT_ACCESS_EXPIRY="15m"
JWT_REFRESH_EXPIRY="7d"

# Security
BCRYPT_ROUNDS="12"

# Store
STORE_URL="https://gamaos.com.br"

# Node Environment
NODE_ENV="production"
```

**Optional Variables:**

```bash
# S3 (for file uploads)
S3_BUCKET=""
S3_REGION=""
AWS_ACCESS_KEY_ID=""
AWS_SECRET_ACCESS_KEY=""

# Email
SMTP_HOST=""
SMTP_PORT="587"
SMTP_USER=""
SMTP_PASS=""

# Monitoring
SENTRY_DSN=""
```

### 2.3 Deployment Steps

```bash
# 1. Pull latest code
git pull origin main

# 2. Install dependencies
npm ci --production=false

# 3. Run migrations
npx prisma migrate deploy

# 4. Regenerate Prisma Client
npx prisma generate

# 5. Build frontend
npm run build

# 6. Start services
pm2 restart gamaos-backend
pm2 restart gamaos-frontend

# 7. Verify health
curl https://api.gamaos.com.br/health
```

---

## 3. Service Management

### 3.1 PM2 Commands

```bash
# Start services
pm2 start npm --name "gamaos-backend" -- start
pm2 start npm --name "gamaos-frontend" -- start

# Stop services
pm2 stop gamaos-backend
pm2 stop gamaos-frontend

# Restart services
pm2 restart gamaos-backend
pm2 restart gamaos-frontend

# View logs
pm2 logs gamaos-backend --lines 100
pm2 logs gamaos-frontend --lines 100

# Monitor in real-time
pm2 monit

# List all processes
pm2 list

# Save process list (auto-start on reboot)
pm2 save

# Startup script (for init system)
pm2 startup
```

### 3.2 Health Checks

```bash
# Backend health endpoint
curl http://localhost:3000/health

# Expected response
{
  "status": "ok",
  "timestamp": "2026-04-01T12:00:00.000Z",
  "uptime": 3600,
  "database": "connected",
  "redis": "connected"
}

# Frontend health
curl http://localhost:3000/api/health

# Database connection test
npx prisma db execute --stdin <<< "SELECT 1"
```

---

## 4. Monitoring & Alerts

### 4.1 Key Metrics to Monitor

| Metric | Warning | Critical | Action |
|--------|---------|----------|--------|
| API Response Time | > 500ms | > 1000ms | Check database queries |
| Error Rate | > 1% | > 5% | Rollback deploy |
| CPU Usage | > 70% | > 90% | Scale horizontally |
| Memory Usage | > 80% | > 95% | Restart service |
| Database Connections | > 80% | > 95% | Connection pool config |
| Disk Usage | > 80% | > 95% | Clean logs |

### 4.2 Log Locations

```bash
# PM2 logs
~/.pm2/logs/

# Application logs
/var/log/gamaos/
```

### 4.3 Alert Contacts

| Issue | Contact | Escalation |
|-------|---------|-------------|
| Database Down | DBA Team | CTO |
| Security Incident | Security Team | CEO |
| Payment Issues | Finance Team | CFO |

---

## 5. Troubleshooting

### 5.1 Common Issues

#### Database Connection Failed

```bash
# Check DATABASE_URL format
echo $DATABASE_URL

# Test connection
psql $DATABASE_URL -c "SELECT version();"

# Check if PostgreSQL is running
sudo systemctl status postgresql

# Restart PostgreSQL
sudo systemctl restart postgresql
```

#### Redis Connection Failed

```bash
# Check Redis is running
redis-cli ping
# Expected: PONG

# Check Redis memory
redis-cli info memory

# Flush Redis (if needed - WARNING: will clear cache)
redis-cli FLUSHALL
```

#### JWT/Auth Issues

```bash
# Verify JWT_SECRET is set
echo $JWT_SECRET | wc -c
# Should be > 32 characters

# Check refresh token in database
npx prisma db execute --stdin <<< "SELECT * FROM \"RefreshToken\" LIMIT 1;"

# Clear all refresh tokens (force logout everywhere)
npx prisma db execute --stdin <<< "DELETE FROM \"RefreshToken\";"
```

#### Build Failures

```bash
# Clear Next.js cache
rm -rf .next
rm -rf node_modules/.cache

# Clear TypeScript cache
rm -rf tsconfig.tsbuildinfo

# Rebuild
npm run build
```

### 5.2 Rollback Procedure

```bash
# 1. Identify last stable version
git log --oneline -10

# 2. Revert to previous commit
git revert HEAD
git push origin main

# 3. Redeploy
git pull origin main
npm ci
npx prisma migrate deploy
npm run build
pm2 restart all

# 4. Verify rollback
curl https://api.gamaos.com.br/health
```

### 5.3 Database Emergency Procedures

```bash
# Create manual backup before destructive operation
pg_dump -Fc gamaos > backup_$(date +%Y%m%d_%H%M%S).dump

# Restore from backup
pg_restore -d gamaos_backup backup_file.dump

# Check for dead tuples
npx prisma db execute --stdin <<< "SELECT schemaname, tablename, n_dead_tup FROM pg_stat_user_tables ORDER BY n_dead_tup DESC;"

# Vacuum to reclaim space
npx prisma db execute --stdin <<< "VACUUM FULL;"
```

---

## 6. Security Procedures

### 6.1 Password Rotation

```bash
# Rotate JWT secrets (requires all users to re-login)
openssl rand -base64 32  # New JWT_SECRET
openssl rand -base64 32  # New JWT_REFRESH_SECRET

# Update environment
vim /etc/environment

# Restart services
pm2 restart all
```

### 6.2 API Key Rotation

```bash
# Generate new API key
openssl rand -hex 32

# Update in database
npx prisma db execute --stdin <<< "UPDATE \"Store\" SET \"apiKey\" = 'new_key_hashed' WHERE id = 'target_store_id';"

# Invalidate old keys
npx prisma db execute --stdin <<< "DELETE FROM \"ApiKey\" WHERE storeId = 'target_store_id' AND key != 'new_key';"
```

### 6.3 Audit Log Review

```bash
# View recent security events
npx prisma db execute --stdin <<< "SELECT * FROM \"SecurityEvent\" ORDER BY \"createdAt\" DESC LIMIT 50;"

# Check for failed logins
npx prisma db execute --stdin <<< "SELECT * FROM \"SecurityEvent\" WHERE action = 'AUTH_FAILURE' AND \"createdAt\" > NOW() - INTERVAL '24 hours';"

# Check for privilege escalations
npx prisma db execute --stdin <<< "SELECT * FROM \"AuditLog\" WHERE action LIKE '%ROLE%' OR action LIKE '%PERMISSION%';"
```

---

## 7. Backup & Recovery

### 7.1 Backup Schedule

| Type | Frequency | Retention | Location |
|------|-----------|-----------|----------|
| Full Database | Daily 2 AM | 30 days | S3 + Local |
| Transaction Logs | Continuous | 7 days | S3 |
| File Uploads | Weekly | 90 days | S3 |
| Config Files | On Change | 90 days | S3 |

### 7.2 Backup Commands

```bash
# Full database backup
pg_dump -Fc gamaos | gzip > /backups/gamaos_$(date +%Y%m%d).sql.gz

# Upload to S3
aws s3 cp /backups/gamaos_$(date +%Y%m%d).sql.gz s3://gamaos-backups/

# List backups
aws s3 ls s3://gamaos-backups/
```

### 7.3 Recovery Procedure

```bash
# 1. Stop services
pm2 stop all

# 2. Restore database
dropdb gamaos
createdb gamaos
pg_restore -d gamaos s3://gamaos-backups/gamaos_latest.sql.gz

# 3. Verify integrity
npx prisma db execute --stdin <<< "SELECT COUNT(*) FROM \"Store\";"

# 4. Start services
pm2 start all

# 5. Verify health
curl https://api.gamaos.com.br/health
```

---

## 8. Performance Optimization

### 8.1 Database Indexes

```bash
# Check slow queries
npx prisma db execute --stdin <<< "SELECT query, calls, mean_time FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;"

# Add missing indexes
npx prisma db execute --stdin <<< "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_service_order_store_id ON \"ServiceOrder\"(\"storeId\");"

# Check index usage
npx prisma db execute --stdin <<< "SELECT indexrelname, idx_scan, idx_tup_read FROM pg_stat_user_indexes WHERE schemaname = 'public';"
```

### 8.2 Cache Tuning

```bash
# Redis memory usage
redis-cli info memory

# Clear expired cache
redis-cli FLUSHDB

# Check cache hit rate
redis-cli info stats | grep hit_rate
```

---

## 9. Contact Information

| Role | Name | Phone | Email |
|------|------|-------|--------|
| DevOps Lead | - | - | devops@gamaos.com.br |
| DBA | - | - | dba@gamaos.com.br |
| Security | - | - | security@gamaos.com.br |
| On-Call | - | - | oncall@gamaos.com.br |

### 9.1 External Services

| Service | Provider | Support |
|---------|----------|---------|
| PostgreSQL | AWS RDS | AWS Support |
| Redis | AWS ElastiCache | AWS Support |
| S3 | AWS S3 | AWS Support |
| Domain | Registro.br | - |

---

## 10. Runbook Version History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0.0 | 2026-04-01 | Claude | Initial runbook creation |

---

## Appendix A: Quick Reference

```bash
# Most used commands
pm2 status                    # Check service status
pm2 logs --lines 50          # View recent logs
curl localhost:3000/health    # Health check
npx prisma studio            # Open Prisma Studio

# Emergency contacts
# DevOps: +55 XX XXXX-XXXX
# DBA: +55 XX XXXX-XXXX
```
