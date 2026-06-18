# Phase 8: Performance

---

## 1. Performance Architecture Overview

```mermaid
graph TB
    subgraph CriticalPath ["Critical Path (Voice Call)"]
        direction LR
        STT["STT<br/>300ms"] --> INTENT["Intent<br/>30ms"]
        INTENT --> WF["Workflow<br/>20ms"]
        WF --> RAG["RAG<br/>150ms"]
        RAG --> LLM["LLM<br/>400ms"]
        LLM --> GUARD["Guard<br/>50ms"]
        GUARD --> TTS["TTS<br/>250ms"]
    end

    subgraph NonCritical ["Non-Critical Path (Background)"]
        ANALYTICS["Analytics<br/>Aggregation"]
        AUDIT["Audit<br/>Logging"]
        WEBHOOK["Webhook<br/>Delivery"]
        EMBED["Document<br/>Embedding"]
    end

    subgraph Optimization ["Optimization Layers"]
        CACHE["Redis Cache"]
        POOL["Connection Pools"]
        QUEUE["BullMQ Background Jobs"]
        STREAM["Streaming APIs"]
    end
```

---

## 2. Identified Bottlenecks

| # | Bottleneck | Severity | Impact | Mitigation |
|---|-----------|----------|--------|------------|
| 1 | **LLM Response Time** | 🔴 High | 400-800ms per call turn | Use `gemini-2.0-flash`, streaming output, prompt caching, constrained max_tokens |
| 2 | **STT Latency** | 🟡 Medium | 200-500ms per utterance | Streaming STT, endpointing tuning, VAD optimization |
| 3 | **RAG Retrieval** | 🟡 Medium | 100-300ms per query | Redis cache for frequent queries, pre-computed embeddings, limit top-k |
| 4 | **Database Queries** | 🟢 Low | 5-50ms per query | Connection pooling, query optimization, indexed columns |
| 5 | **TTS Synthesis** | 🟡 Medium | 200-500ms per response | WebSocket streaming, chunked synthesis, start playback before full synthesis |
| 6 | **Document Embedding** | 🟢 Low (background) | 2-10s per document | Background job via BullMQ, batch embedding API |
| 7 | **Analytics Aggregation** | 🟢 Low (background) | 1-5s for dashboard | Pre-computed aggregates, materialized views |
| 8 | **Concurrent Calls** | 🟡 Medium | System degradation at scale | BullMQ concurrency limits, connection pooling, resource limits |

---

## 3. Caching Strategy

### Cache Layers

```mermaid
graph TB
    subgraph L1 ["L1: In-Memory (Process)"]
        CONFIG["App Config"]
        INTENT_CACHE["Intent Patterns"]
        GUARD_RULES["Guardrail Rules"]
    end

    subgraph L2 ["L2: Redis"]
        AGENT_CACHE["Agent Configs<br/>TTL: 1hr"]
        WORKFLOW_CACHE["Workflow Defs<br/>TTL: 1hr"]
        RAG_CACHE["RAG Results<br/>TTL: 5min"]
        SESSION_CACHE["Call Sessions<br/>TTL: 30min"]
        EMBED_CACHE["Query Embeddings<br/>TTL: 5min"]
    end

    subgraph L3 ["L3: PostgreSQL"]
        ALL_DATA["All persistent data"]
    end

    L1 -.->|"miss"| L2
    L2 -.->|"miss"| L3
```

### Cache Key Design & TTLs

| Cache Key | TTL | Purpose | Invalidation |
|-----------|-----|---------|-------------|
| `agent:{agentId}:config` | 1 hour | Agent voice config, persona | On agent update |
| `workflow:{workflowId}:def` | 1 hour | Full workflow JSON | On workflow update |
| `rag:{tenantId}:{agentId}:{queryHash}` | 5 min | RAG retrieval results | On document update |
| `embed:query:{queryHash}` | 5 min | Query embeddings | Auto-expire |
| `session:{sessionId}` | 30 min | Active call state | On call end |
| `tenant:{tenantId}:config` | 1 hour | Tenant settings | On settings update |
| `stats:{tenantId}:dashboard` | 5 min | Dashboard aggregates | Auto-expire |

### Cache Invalidation Strategy

```typescript
// Event-driven invalidation
@OnEvent('agent.updated')
async handleAgentUpdated(event: AgentUpdatedEvent) {
  await this.redis.del(`agent:${event.agentId}:config`);
}

@OnEvent('workflow.updated')
async handleWorkflowUpdated(event: WorkflowUpdatedEvent) {
  await this.redis.del(`workflow:${event.workflowId}:def`);
}

@OnEvent('knowledge.document.updated')
async handleDocumentUpdated(event: DocumentUpdatedEvent) {
  // Invalidate all RAG cache for this agent
  const pattern = `rag:${event.tenantId}:${event.agentId}:*`;
  const keys = await this.redis.keys(pattern);
  if (keys.length > 0) {
    await this.redis.del(...keys);
  }
}
```

---

## 4. Connection Pooling

### PostgreSQL Connection Pool

```typescript
// prisma/schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  // Connection pool settings via URL params:
  // ?connection_limit=20&pool_timeout=30
}

// Database URL for production:
// postgresql://user:pass@postgres:5432/kantaswara?connection_limit=20&pool_timeout=30
```

### Redis Connection Pool

```typescript
// apps/api/src/infrastructure/cache/redis.service.ts

@Injectable()
export class RedisService {
  private client: Redis;

  constructor(private readonly configService: ConfigService) {
    this.client = new Redis(configService.get('REDIS_URL'), {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
      // Connection pool settings
      family: 4,
      connectTimeout: 10000,
      commandTimeout: 5000,
      keepAlive: 30000,
    });
  }
}
```

---

## 5. Scaling Strategy

### Current Phase: Single VPS

```
┌─────────────────────────────────────┐
│         VPS (8 vCPU, 16GB RAM)      │
│                                     │
│  ┌──────────┐  ┌──────────────┐     │
│  │ Next.js  │  │   NestJS     │     │
│  │ (512MB)  │  │   (2GB)      │     │
│  └──────────┘  └──────────────┘     │
│                                     │
│  ┌──────────┐  ┌──────────────┐     │
│  │ Postgres │  │    Redis     │     │
│  │ (2GB)    │  │   (512MB)    │     │
│  └──────────┘  └──────────────┘     │
│                                     │
│  ┌──────────┐  ┌──────────────┐     │
│  │ ChromaDB │  │    Nginx     │     │
│  │ (1GB)    │  │   (128MB)    │     │
│  └──────────┘  └──────────────┘     │
│                                     │
│  Remaining: ~10GB for OS + buffer   │
└─────────────────────────────────────┘
```

### Resource Limits (docker-compose)

```yaml
services:
  backend:
    deploy:
      resources:
        limits:
          cpus: '4'
          memory: 2G
        reservations:
          cpus: '2'
          memory: 1G

  postgres:
    deploy:
      resources:
        limits:
          cpus: '2'
          memory: 2G

  redis:
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 512M

  chromadb:
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 1G
```

### Capacity Estimates (Single VPS)

| Metric | Estimated Capacity |
|--------|-------------------|
| Concurrent calls | 10-20 |
| Calls per day | 200-500 |
| API requests/sec | 100-200 |
| Active tenants | 5-10 |
| Knowledge base docs | 100-500 per tenant |
| Total DB size | < 10 GB |
| Redis memory | < 100 MB |

### Future Scaling Path

```mermaid
graph TB
    subgraph Phase1 ["Phase 1: Single VPS (Current)"]
        VPS1["All-in-one VPS"]
    end

    subgraph Phase2 ["Phase 2: Vertical Scaling"]
        VPS2["Bigger VPS<br/>(16 vCPU, 32GB)"]
    end

    subgraph Phase3 ["Phase 3: Service Separation"]
        APP["App VPS<br/>(NestJS + Next.js)"]
        DB_VPS["DB VPS<br/>(PostgreSQL + Redis)"]
        VOICE_VPS["Voice VPS<br/>(Voice Pipeline)"]
    end

    subgraph Phase4 ["Phase 4: Full Scale"]
        LB["Load Balancer"]
        CLUSTER["API Cluster (3 nodes)"]
        DB_CLUSTER["Managed DB<br/>(RDS/Supabase Hosted)"]
        REDIS_CLUSTER["Redis Cluster"]
    end

    Phase1 --> Phase2
    Phase2 --> Phase3
    Phase3 --> Phase4
```

---

## 6. Query Optimization

### Critical Database Indexes

```sql
-- Call sessions (most queried table)
CREATE INDEX idx_call_session_tenant ON call_sessions(tenant_id);
CREATE INDEX idx_call_session_status ON call_sessions(tenant_id, status);
CREATE INDEX idx_call_session_agent ON call_sessions(tenant_id, agent_id);
CREATE INDEX idx_call_session_created ON call_sessions(tenant_id, created_at DESC);

-- Leads
CREATE INDEX idx_lead_tenant ON leads(tenant_id);
CREATE INDEX idx_lead_status ON leads(tenant_id, status);
CREATE INDEX idx_lead_phone ON leads(tenant_id, phone_number);

-- Audit logs (write-heavy, read by time range)
CREATE INDEX idx_audit_tenant_time ON audit_logs(tenant_id, created_at DESC);
CREATE INDEX idx_audit_user ON audit_logs(tenant_id, user_id);

-- Event logs
CREATE INDEX idx_event_tenant_type ON event_logs(tenant_id, type);
CREATE INDEX idx_event_session ON event_logs(session_id);
```

### Analytics Pre-computation

```typescript
// Run as a cron job every 5 minutes
@Cron('*/5 * * * *')
async precomputeDashboardStats() {
  const tenants = await this.prisma.tenant.findMany({ select: { id: true } });

  for (const tenant of tenants) {
    const stats = await this.computeTenantStats(tenant.id);
    
    await this.redis.setex(
      `stats:${tenant.id}:dashboard`,
      300, // 5 min cache
      JSON.stringify(stats),
    );
  }
}

async computeTenantStats(tenantId: string): Promise<DashboardStats> {
  const [
    totalCalls,
    activeCalls,
    todayCalls,
    avgDuration,
    conversionRate,
    leadsByStatus,
  ] = await Promise.all([
    this.prisma.callSession.count({ where: { tenantId } }),
    this.prisma.callSession.count({ where: { tenantId, status: 'in_progress' } }),
    this.prisma.callSession.count({
      where: { tenantId, createdAt: { gte: startOfToday() } },
    }),
    this.prisma.callSession.aggregate({
      where: { tenantId, status: 'completed' },
      _avg: { duration: true },
    }),
    this.computeConversionRate(tenantId),
    this.prisma.lead.groupBy({
      by: ['status'],
      where: { tenantId },
      _count: true,
    }),
  ]);

  return { totalCalls, activeCalls, todayCalls, avgDuration, conversionRate, leadsByStatus };
}
```

---

## 7. BullMQ Concurrency Tuning

```typescript
// Worker concurrency settings

const WORKER_CONCURRENCY = {
  'outbound-calls': 5,      // Max 5 simultaneous outbound calls
  'scheduled-calls': 3,     // Max 3 scheduled calls processing at once
  'retry-calls': 2,         // Max 2 retries at once
  'call-events': 10,        // Events are lightweight
  'document-processing': 2, // Embedding is CPU-intensive
  'webhook-delivery': 5,    // Webhook delivery
  'analytics': 1,           // Analytics aggregation (sequential)
};

// Example worker setup
const outboundWorker = new Worker(
  'outbound-calls',
  processor,
  {
    concurrency: WORKER_CONCURRENCY['outbound-calls'],
    limiter: {
      max: 10,           // Max 10 jobs per minute
      duration: 60000,
    },
    stalledInterval: 30000,
    maxStalledCount: 2,
  },
);
```

---

## 8. Optimization Plan — Priority Order

| Priority | Optimization | Impact | Effort | Phase |
|----------|-------------|--------|--------|-------|
| 🔴 P0 | Streaming STT/TTS | -500ms latency | Medium | MVP |
| 🔴 P0 | LLM streaming to TTS | -300ms latency | Medium | MVP |
| 🔴 P0 | Keyword-first intent detection | -200ms for simple intents | Low | MVP |
| 🟡 P1 | Redis caching for RAG results | -150ms for repeated queries | Low | MVP |
| 🟡 P1 | Agent/workflow config caching | -50ms per request | Low | MVP |
| 🟡 P1 | Database connection pooling | Stability under load | Low | MVP |
| 🟡 P1 | BullMQ rate limiting | Prevent overload | Low | MVP |
| 🟢 P2 | Pre-computed analytics | Faster dashboard | Medium | Post-MVP |
| 🟢 P2 | Database indexes | Faster queries at scale | Low | Post-MVP |
| 🟢 P2 | Gemini prompt caching | -100ms per LLM call | Low | Post-MVP |
| 🟢 P2 | Barge-in optimization | Better UX | Medium | Post-MVP |
| 🔵 P3 | Horizontal scaling | Handle more concurrent calls | High | Future |
| 🔵 P3 | Database read replicas | Analytics won't affect writes | High | Future |
| 🔵 P3 | CDN for static assets | Faster frontend | Low | Future |

---

## 9. Monitoring & Observability

### Key Metrics to Track

| Metric | Source | Alert Threshold |
|--------|--------|----------------|
| Voice pipeline latency (p95) | Custom metrics | > 2000ms |
| STT latency (p95) | Deepgram metrics | > 500ms |
| LLM latency (p95) | Gemini metrics | > 800ms |
| TTS latency (p95) | Cartesia metrics | > 400ms |
| API response time (p95) | Nginx access logs | > 500ms |
| Error rate | NestJS exception filter | > 5% |
| Active call count | Redis | > 80% capacity |
| Queue depth | BullMQ | > 100 waiting |
| Database connections | Prisma metrics | > 80% pool |
| Redis memory | Redis INFO | > 80% max |
| CPU usage | Docker stats | > 80% |
| Memory usage | Docker stats | > 85% |

### Health Check Endpoint

```typescript
@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check(): Promise<HealthStatus> {
    const checks = {
      database: await this.checkDatabase(),
      redis: await this.checkRedis(),
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };

    const isHealthy = Object.values(checks)
      .filter(v => typeof v === 'object')
      .every((c: any) => c.status === 'healthy');

    return {
      status: isHealthy ? 'healthy' : 'degraded',
      checks,
    };
  }
}
```
