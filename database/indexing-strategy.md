# KantaSwara — Indexing Strategy

> B-tree, GIN, partial indexes, and table partitioning for optimal query performance.

---

## Indexing Principles
- **Tenant-first:** Every composite index starts with `org_id`
- **Query-driven:** Indexes match actual query patterns
- **Partial indexes:** Only index active/recent data for dashboard queries
- **Write balance:** Limit indexes on high-write tables (analytics_events, transcripts)

## Index Catalog

### High-Query Tables

| Table | Index | Columns | Type | Query Pattern |
|-------|-------|---------|------|---------------|
| calls | idx_calls_org_created | (org_id, created_at DESC) | B-tree | Call history pagination |
| calls | idx_calls_twilio_sid | twilio_call_sid | B-tree | Twilio webhook lookup |
| calls | idx_calls_active | (org_id, status) WHERE status IN ('IN_PROGRESS','RINGING') | Partial | Active call count |
| analytics_events | idx_analytics_recent | (org_id, event_type, timestamp DESC) WHERE timestamp > NOW()-30d | Partial | Dashboard queries |
| leads | idx_leads_org_score | (org_id, score DESC) | B-tree | Lead scoring dashboard |
| audit_logs | idx_audit_org_created | (org_id, created_at DESC) | B-tree | Audit trail browsing |

### GIN Indexes (JSONB)
```sql
CREATE INDEX idx_agents_voice_config ON agents USING GIN (voice_config jsonb_path_ops);
CREATE INDEX idx_leads_custom_fields ON leads USING GIN (custom_fields jsonb_path_ops);
CREATE INDEX idx_leads_tags ON leads USING GIN (tags);
```

### Table Partitioning
- `analytics_events` — Partition by month on `timestamp`
- `audit_logs` — Partition by month on `created_at`
- Benefits: Partition pruning, faster VACUUM, easy archival via DROP

### Connection Pooling
```
pool_mode = transaction
default_pool_size = 20
max_client_conn = 200
query_timeout = 30
```
