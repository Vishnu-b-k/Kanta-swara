# KantaSwara — Redis Schema Design

> Redis key patterns, data structures, TTLs, and usage for session state, caching, rate limiting, and pub/sub.

---

## Key Namespace Convention

All keys: `ks:{domain}:{orgId}:{resource}:{id}`

## Key Catalog

### Session State
| Key | Type | TTL | Usage |
|-----|------|-----|-------|
| `ks:session:{orgId}:{sessionId}` | Hash | 1h | Active call session (currentNodeKey, turnCount, variables, context, sentiment) |
| `ks:session:index:{orgId}` | Set | — | Set of active sessionIds per org |

### Cache Layer
| Key | Type | TTL | Usage |
|-----|------|-----|-------|
| `ks:cache:workflow:{orgId}:{workflowId}` | String(JSON) | 1h | Cached workflow definition |
| `ks:cache:agent:{orgId}:{agentId}` | String(JSON) | 30min | Agent config (voice, LLM, STT) |
| `ks:cache:rag:{orgId}:{queryHash}` | String(JSON) | 15min | RAG retrieval results |
| `ks:cache:intent:{orgId}:{agentId}` | String(JSON) | 1h | Compiled intent patterns |
| `ks:cache:org:{orgId}` | String(JSON) | 1h | Org settings and plan limits |
| `ks:cache:user:{supabaseUserId}` | String(JSON) | 30min | User profile + permissions |

### Rate Limiting
| Key | Type | TTL | Usage |
|-----|------|-----|-------|
| `ks:rate:api:{orgId}:{endpoint}:{window}` | String(counter) | 60s | API rate limit counter |
| `ks:rate:user:{userId}:{action}` | String(counter) | 60s | Per-user rate limiting |
| `ks:rate:auth:{ip}` | String(counter) | 15min | Auth attempt limiter |

### Distributed Locks
| Key | Type | TTL | Usage |
|-----|------|-----|-------|
| `ks:lock:call:{orgId}:{phoneNumber}` | String | 30s | Prevent duplicate call handling |
| `ks:lock:workflow:{workflowId}` | String | 60s | Prevent concurrent publishes |
| `ks:lock:doc:{documentId}` | String | 5min | Prevent re-processing |

### Real-Time State
| Key | Type | TTL | Usage |
|-----|------|-----|-------|
| `ks:call:count:{orgId}` | String(int) | — | Active concurrent call count |
| `ks:call:metrics:{sessionId}` | Hash | 2h | Per-call latency metrics |

### BullMQ Queues
| Queue | Purpose | Concurrency |
|-------|---------|:-----------:|
| `call-processing` | Call lifecycle events | 10 |
| `document-embedding` | Document chunking + embedding | 3 |
| `analytics-aggregation` | KPI computation | 1 |
| `webhook-delivery` | Webhook dispatch + retry | 5 |
| `scheduled-calls` | Outbound call scheduling | 5 |
| `audit-logging` | Async audit persistence | 5 |

### Pub/Sub Channels
| Channel | Usage |
|---------|-------|
| `ks:pubsub:dashboard:{orgId}` | Real-time dashboard updates |
| `ks:pubsub:call:{sessionId}` | Per-call event stream |
| `ks:pubsub:alerts` | System-wide alerts |

## Configuration
```
maxmemory 512mb
maxmemory-policy allkeys-lru
appendonly yes
appendfsync everysec
requirepass ${REDIS_PASSWORD}
```
