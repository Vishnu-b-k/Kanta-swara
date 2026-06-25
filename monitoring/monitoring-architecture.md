# KantaSwara — Monitoring & Logging

> Prometheus + Grafana monitoring with structured logging and health checks.

---

## Monitoring Stack
```
NestJS (/metrics) → Prometheus → Grafana
PostgreSQL Exporter → Prometheus
Redis Exporter → Prometheus  
Node Exporter → Prometheus
Prometheus → Alertmanager → Slack/Email
```

## Custom Metrics (prom-client)
- `http_request_duration_seconds` — API latency histogram
- `kantaswara_active_calls` — Active call gauge per org
- `kantaswara_call_duration_seconds` — Call duration histogram
- `kantaswara_stt_latency_seconds` — STT latency
- `kantaswara_llm_latency_seconds` — LLM latency
- `kantaswara_tts_latency_seconds` — TTS latency
- `kantaswara_queue_depth` — BullMQ queue depth gauge
- `kantaswara_db_query_duration_seconds` — DB query latency

## Alert Rules

| Alert | Condition | Severity |
|-------|-----------|:--------:|
| High API Error Rate | 5xx > 5% for 5min | 🔴 Critical |
| High API Latency | P95 > 2s for 5min | 🔴 Critical |
| Call Failure Spike | Failure > 20% for 5min | 🔴 Critical |
| DB Connection Exhaustion | > 80% max_connections | 🔴 Critical |
| Redis High Memory | > 80% maxmemory | 🟠 Warning |
| Queue Backlog | > 1000 waiting jobs | 🟠 Warning |
| High CPU | > 80% for 5min | 🟠 Warning |
| High Memory | > 85% for 5min | 🟠 Warning |
| Container Restart | > 3 restarts in 10min | 🔴 Critical |
| SSL Cert Expiry | < 14 days | 🟠 Warning |

## Health Check Endpoints
- `GET /health` — Basic DB ping (200/503)
- `GET /health/ready` — Full readiness (DB + Redis + ChromaDB + disk + memory)
- `GET /health/live` — Simple liveness (always 200 if process running)

## Structured Logging (ECS JSON)
```json
{
  "@timestamp": "2024-06-18T14:30:00Z",
  "log.level": "info",
  "message": "Call started",
  "service.name": "kantaswara-api",
  "trace.id": "correlation-uuid",
  "labels": { "org_id": "...", "call_id": "..." }
}
```
- **PII Redaction:** email, phone, name → [REDACTED] in all logs
- **Correlation IDs:** x-correlation-id header propagated through request lifecycle
- **Log Rotation:** Docker json-file driver, 50MB max, 10 files, compressed
