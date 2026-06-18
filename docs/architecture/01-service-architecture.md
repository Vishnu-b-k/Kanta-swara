# Phase 1: Service Architecture

---

## 1. Architecture Style: Modular Monolith (Microservice-Ready)

```mermaid
graph TB
    subgraph NestJS_App ["NestJS Application"]
        subgraph Core ["Core Modules"]
            AUTH["Auth Module"]
            TENANT["Tenant Module"]
            AUDIT["Audit Module"]
            COMMON["Common Module"]
        end

        subgraph Domain ["Domain Modules"]
            AGENT["Agent Module"]
            WORKFLOW["Workflow Module"]
            VOICE["Voice Module"]
            CALL["Call Module"]
            KNOWLEDGE["Knowledge Module"]
            GUARDRAILS["Guardrails Module"]
            CRM["CRM Module"]
            ANALYTICS["Analytics Module"]
        end

        subgraph Infrastructure ["Infrastructure Modules"]
            DB["Database Module (Prisma)"]
            CACHE["Cache Module (Redis)"]
            QUEUE["Queue Module (BullMQ)"]
            STORAGE["Storage Module (Supabase)"]
            EVENTS["Event Bus Module"]
        end
    end

    AUTH --> COMMON
    TENANT --> DB
    AGENT --> WORKFLOW
    AGENT --> KNOWLEDGE
    VOICE --> CALL
    CALL --> QUEUE
    WORKFLOW --> CACHE
    KNOWLEDGE --> STORAGE
    GUARDRAILS --> COMMON
    CRM --> DB
    ANALYTICS --> DB
    ANALYTICS --> CACHE
```

### Why Modular Monolith?

| Concern | Monolith Approach | Microservice-Ready Path |
|---------|------------------|------------------------|
| Deployment | Single Docker container | Each module has its own `main.ts` entry point |
| Communication | Direct function calls | Via `EventBus` (can swap to RabbitMQ/NATS) |
| Database | Shared PostgreSQL | Each module owns its schema domain, no cross-module direct queries |
| Scaling | Vertical (bigger VPS) | Extract hot modules (Voice, Call) to separate services |

### Extraction Order (When Needed)
1. **Voice Module** → Separate service (CPU-intensive, real-time)
2. **Call Module** → Separate service (queue-heavy, stateful)
3. **Knowledge Module** → Separate service (embedding computation)
4. **Analytics Module** → Separate service (heavy reads, can lag)

---

## 2. Module Dependency Graph

```mermaid
graph LR
    subgraph Layer1 ["Layer 1: Infrastructure"]
        DB["Database"]
        CACHE["Cache"]
        QUEUE["Queue"]
        STORAGE["Storage"]
        EVENTS["EventBus"]
    end

    subgraph Layer2 ["Layer 2: Core"]
        AUTH["Auth"]
        TENANT["Tenant"]
        AUDIT["Audit"]
        COMMON["Common"]
    end

    subgraph Layer3 ["Layer 3: Domain"]
        AGENT["Agent"]
        WORKFLOW["Workflow"]
        VOICE["Voice"]
        CALL["Call"]
        KNOWLEDGE["Knowledge"]
        GUARDRAILS["Guardrails"]
        CRM["CRM"]
        ANALYTICS["Analytics"]
    end

    Layer3 --> Layer2
    Layer2 --> Layer1
    Layer3 --> Layer1
```

**Rule: No circular dependencies. Layer N can only depend on Layer N-1 or infrastructure.**

---

## 3. Module Responsibilities

### Core Modules

| Module | Responsibility |
|--------|---------------|
| **Auth** | JWT validation, Supabase Auth integration, RBAC enforcement, `@Roles()` decorator |
| **Tenant** | Tenant CRUD, tenant context injection, tenant config management |
| **Audit** | Audit log recording, query API for audit trail, retention policies |
| **Common** | Shared DTOs, decorators, pipes, filters, interceptors, utilities |

### Domain Modules

| Module | Responsibility |
|--------|---------------|
| **Agent** | Agent CRUD, agent config (voice, persona, workflow assignment), deployment status |
| **Workflow** | Workflow CRUD, workflow JSON validation, version management |
| **Voice** | Voice pipeline orchestration (STT→Intent→Workflow→RAG→LLM→Guard→TTS) |
| **Call** | Call scheduling, call queue (BullMQ), retry logic, call session management |
| **Knowledge** | Document upload, chunking, embedding, ChromaDB CRUD, retrieval |
| **Guardrails** | Response validation, hallucination check, PII detection, workflow compliance |
| **CRM** | Internal CRM: Leads, contacts, call logs, notes, status tracking |
| **Analytics** | Call analytics, agent performance, conversion metrics, dashboard data |

### Infrastructure Modules

| Module | Responsibility |
|--------|---------------|
| **Database** | Prisma client provider, connection management, middleware (tenant filter) |
| **Cache** | Redis client provider, cache decorators, TTL management |
| **Queue** | BullMQ setup, queue definitions, worker registration |
| **Storage** | Supabase Storage client, file upload/download, signed URLs |
| **EventBus** | Domain event publishing/subscribing, event types, handlers |

---

## 4. Complete Folder Structure

```
apps/
└── api/
    ├── src/
    │   ├── main.ts                          # Application entry point
    │   ├── app.module.ts                    # Root module
    │   │
    │   ├── config/                          # Configuration
    │   │   ├── app.config.ts                # App-level config
    │   │   ├── database.config.ts           # Database config
    │   │   ├── redis.config.ts              # Redis config
    │   │   ├── auth.config.ts               # Auth config
    │   │   ├── voice.config.ts              # Voice provider config
    │   │   ├── queue.config.ts              # BullMQ config
    │   │   └── index.ts                     # Config barrel export
    │   │
    │   ├── common/                          # Shared utilities
    │   │   ├── common.module.ts
    │   │   ├── decorators/
    │   │   │   ├── roles.decorator.ts       # @Roles('ADMIN', 'AGENT')
    │   │   │   ├── tenant.decorator.ts      # @CurrentTenant()
    │   │   │   ├── user.decorator.ts        # @CurrentUser()
    │   │   │   └── api-response.decorator.ts
    │   │   ├── guards/
    │   │   │   ├── jwt-auth.guard.ts        # JWT validation guard
    │   │   │   ├── roles.guard.ts           # RBAC guard
    │   │   │   └── tenant.guard.ts          # Tenant access guard
    │   │   ├── interceptors/
    │   │   │   ├── audit.interceptor.ts     # Auto audit logging
    │   │   │   ├── transform.interceptor.ts # Response transformation
    │   │   │   └── timeout.interceptor.ts   # Request timeout
    │   │   ├── filters/
    │   │   │   ├── http-exception.filter.ts # Global exception handler
    │   │   │   └── validation.filter.ts     # Validation error handler
    │   │   ├── pipes/
    │   │   │   └── validation.pipe.ts       # Global validation pipe
    │   │   ├── dto/
    │   │   │   ├── pagination.dto.ts        # Shared pagination DTO
    │   │   │   └── api-response.dto.ts      # Standard API response
    │   │   ├── interfaces/
    │   │   │   ├── request-context.interface.ts
    │   │   │   └── tenant-context.interface.ts
    │   │   └── utils/
    │   │       ├── crypto.util.ts           # Encryption utilities
    │   │       ├── date.util.ts             # Date helpers
    │   │       └── slug.util.ts             # Slug generation
    │   │
    │   ├── modules/
    │   │   │
    │   │   ├── auth/                        # ═══ AUTH MODULE ═══
    │   │   │   ├── auth.module.ts
    │   │   │   ├── auth.controller.ts
    │   │   │   ├── auth.service.ts
    │   │   │   ├── strategies/
    │   │   │   │   └── supabase.strategy.ts # Supabase JWT strategy
    │   │   │   ├── dto/
    │   │   │   │   ├── login.dto.ts
    │   │   │   │   ├── register.dto.ts
    │   │   │   │   └── invite-user.dto.ts
    │   │   │   └── interfaces/
    │   │   │       └── auth-user.interface.ts
    │   │   │
    │   │   ├── tenant/                      # ═══ TENANT MODULE ═══
    │   │   │   ├── tenant.module.ts
    │   │   │   ├── tenant.controller.ts
    │   │   │   ├── tenant.service.ts
    │   │   │   ├── dto/
    │   │   │   │   ├── create-tenant.dto.ts
    │   │   │   │   └── update-tenant.dto.ts
    │   │   │   └── middleware/
    │   │   │       └── tenant-context.middleware.ts
    │   │   │
    │   │   ├── audit/                       # ═══ AUDIT MODULE ═══
    │   │   │   ├── audit.module.ts
    │   │   │   ├── audit.service.ts
    │   │   │   ├── audit.controller.ts
    │   │   │   └── dto/
    │   │   │       └── query-audit.dto.ts
    │   │   │
    │   │   ├── agent/                       # ═══ AGENT MODULE ═══
    │   │   │   ├── agent.module.ts
    │   │   │   ├── agent.controller.ts
    │   │   │   ├── agent.service.ts
    │   │   │   ├── dto/
    │   │   │   │   ├── create-agent.dto.ts
    │   │   │   │   ├── update-agent.dto.ts
    │   │   │   │   └── agent-response.dto.ts
    │   │   │   └── interfaces/
    │   │   │       └── agent-config.interface.ts
    │   │   │
    │   │   ├── workflow/                    # ═══ WORKFLOW MODULE ═══
    │   │   │   ├── workflow.module.ts
    │   │   │   ├── workflow.controller.ts
    │   │   │   ├── workflow.service.ts
    │   │   │   ├── engine/
    │   │   │   │   ├── workflow-executor.ts       # State machine executor
    │   │   │   │   ├── node-processor.ts          # Individual node processing
    │   │   │   │   ├── transition-evaluator.ts    # Transition condition eval
    │   │   │   │   ├── variable-resolver.ts       # Variable interpolation
    │   │   │   │   └── workflow-validator.ts      # Schema validation
    │   │   │   ├── dto/
    │   │   │   │   ├── create-workflow.dto.ts
    │   │   │   │   ├── update-workflow.dto.ts
    │   │   │   │   └── workflow-response.dto.ts
    │   │   │   ├── interfaces/
    │   │   │   │   ├── workflow-definition.interface.ts
    │   │   │   │   ├── workflow-node.interface.ts
    │   │   │   │   ├── workflow-transition.interface.ts
    │   │   │   │   └── workflow-context.interface.ts
    │   │   │   └── schemas/
    │   │   │       └── workflow.schema.json        # JSON Schema
    │   │   │
    │   │   ├── voice/                       # ═══ VOICE MODULE ═══
    │   │   │   ├── voice.module.ts
    │   │   │   ├── pipeline/
    │   │   │   │   ├── voice-pipeline.ts          # Main pipeline orchestrator
    │   │   │   │   ├── audio-buffer.ts            # Audio stream buffer
    │   │   │   │   └── pipeline-metrics.ts        # Latency tracking
    │   │   │   ├── providers/
    │   │   │   │   ├── stt/
    │   │   │   │   │   ├── stt.interface.ts       # STT provider interface
    │   │   │   │   │   └── deepgram.provider.ts   # Deepgram implementation
    │   │   │   │   ├── tts/
    │   │   │   │   │   ├── tts.interface.ts       # TTS provider interface
    │   │   │   │   │   └── cartesia.provider.ts   # Cartesia implementation
    │   │   │   │   ├── llm/
    │   │   │   │   │   ├── llm.interface.ts       # LLM provider interface
    │   │   │   │   │   └── gemini.provider.ts     # Gemini implementation
    │   │   │   │   └── telephony/
    │   │   │   │       ├── telephony.interface.ts  # Telephony provider interface
    │   │   │   │       ├── twilio.provider.ts      # Twilio SIP integration
    │   │   │   │       └── livekit.provider.ts     # LiveKit media server
    │   │   │   ├── intent/
    │   │   │   │   ├── intent-detector.ts         # Intent classification
    │   │   │   │   └── entity-extractor.ts        # Entity extraction
    │   │   │   └── interfaces/
    │   │   │       ├── voice-session.interface.ts
    │   │   │       └── pipeline-config.interface.ts
    │   │   │
    │   │   ├── call/                        # ═══ CALL MODULE ═══
    │   │   │   ├── call.module.ts
    │   │   │   ├── call.controller.ts
    │   │   │   ├── call.service.ts
    │   │   │   ├── orchestrator/
    │   │   │   │   ├── session-manager.ts         # Active call state
    │   │   │   │   ├── call-scheduler.ts          # Scheduling engine
    │   │   │   │   ├── retry-manager.ts           # Retry logic
    │   │   │   │   ├── escalation-manager.ts      # Human handoff
    │   │   │   │   └── event-publisher.ts         # Domain events
    │   │   │   ├── queues/
    │   │   │   │   ├── call.queue.ts              # BullMQ call queue
    │   │   │   │   ├── call.processor.ts          # Queue processor
    │   │   │   │   └── retry.queue.ts             # Retry queue
    │   │   │   ├── dto/
    │   │   │   │   ├── create-call.dto.ts
    │   │   │   │   ├── schedule-call.dto.ts
    │   │   │   │   └── call-response.dto.ts
    │   │   │   └── interfaces/
    │   │   │       ├── call-session.interface.ts
    │   │   │       └── call-event.interface.ts
    │   │   │
    │   │   ├── knowledge/                   # ═══ KNOWLEDGE MODULE ═══
    │   │   │   ├── knowledge.module.ts
    │   │   │   ├── knowledge.controller.ts
    │   │   │   ├── knowledge.service.ts
    │   │   │   ├── rag/
    │   │   │   │   ├── chunker.ts                 # Document chunking
    │   │   │   │   ├── embedder.ts                # Embedding generation
    │   │   │   │   ├── retriever.ts               # Similarity search
    │   │   │   │   └── reranker.ts                # Result re-ranking
    │   │   │   ├── processors/
    │   │   │   │   ├── pdf.processor.ts           # PDF extraction
    │   │   │   │   ├── text.processor.ts          # Plain text processing
    │   │   │   │   └── csv.processor.ts           # CSV/structured data
    │   │   │   ├── dto/
    │   │   │   │   ├── upload-document.dto.ts
    │   │   │   │   └── query-knowledge.dto.ts
    │   │   │   └── interfaces/
    │   │   │       ├── document.interface.ts
    │   │   │       └── chunk.interface.ts
    │   │   │
    │   │   ├── guardrails/                  # ═══ GUARDRAILS MODULE ═══
    │   │   │   ├── guardrails.module.ts
    │   │   │   ├── guardrails.service.ts
    │   │   │   ├── validators/
    │   │   │   │   ├── hallucination.validator.ts  # Fact-check against RAG
    │   │   │   │   ├── pii.validator.ts            # PII detection/redaction
    │   │   │   │   ├── workflow.validator.ts       # Workflow compliance
    │   │   │   │   ├── injection.validator.ts      # Prompt injection detect
    │   │   │   │   └── toxicity.validator.ts       # Toxic content filter
    │   │   │   └── interfaces/
    │   │   │       └── validation-result.interface.ts
    │   │   │
    │   │   ├── crm/                         # ═══ CRM MODULE ═══
    │   │   │   ├── crm.module.ts
    │   │   │   ├── leads/
    │   │   │   │   ├── leads.controller.ts
    │   │   │   │   ├── leads.service.ts
    │   │   │   │   └── dto/
    │   │   │   │       ├── create-lead.dto.ts
    │   │   │   │       └── update-lead.dto.ts
    │   │   │   ├── contacts/
    │   │   │   │   ├── contacts.controller.ts
    │   │   │   │   ├── contacts.service.ts
    │   │   │   │   └── dto/
    │   │   │   │       └── create-contact.dto.ts
    │   │   │   ├── call-logs/
    │   │   │   │   ├── call-logs.controller.ts
    │   │   │   │   └── call-logs.service.ts
    │   │   │   ├── notes/
    │   │   │   │   ├── notes.controller.ts
    │   │   │   │   └── notes.service.ts
    │   │   │   └── webhooks/
    │   │   │       ├── webhook.controller.ts      # Outgoing webhook config
    │   │   │       └── webhook.service.ts
    │   │   │
    │   │   └── analytics/                   # ═══ ANALYTICS MODULE ═══
    │   │       ├── analytics.module.ts
    │   │       ├── analytics.controller.ts
    │   │       ├── analytics.service.ts
    │   │       ├── aggregators/
    │   │       │   ├── call-metrics.aggregator.ts
    │   │       │   ├── agent-metrics.aggregator.ts
    │   │       │   └── conversion.aggregator.ts
    │   │       └── dto/
    │   │           ├── dashboard.dto.ts
    │   │           └── report.dto.ts
    │   │
    │   └── infrastructure/                  # ═══ INFRASTRUCTURE ═══
    │       ├── database/
    │       │   ├── database.module.ts
    │       │   ├── prisma.service.ts              # Prisma client wrapper
    │       │   └── prisma.middleware.ts            # Tenant isolation middleware
    │       ├── cache/
    │       │   ├── cache.module.ts
    │       │   ├── redis.service.ts               # Redis client wrapper
    │       │   └── cache.decorator.ts             # @Cacheable() decorator
    │       ├── queue/
    │       │   ├── queue.module.ts
    │       │   └── bull.config.ts                 # BullMQ configuration
    │       ├── storage/
    │       │   ├── storage.module.ts
    │       │   └── supabase-storage.service.ts
    │       └── events/
    │           ├── event-bus.module.ts
    │           ├── event-bus.service.ts
    │           └── events/
    │               ├── call.events.ts
    │               ├── workflow.events.ts
    │               ├── lead.events.ts
    │               └── agent.events.ts
    │
    ├── prisma/
    │   ├── schema.prisma                    # Database schema
    │   ├── migrations/                      # Migration history
    │   └── seed.ts                          # Seed data
    │
    ├── test/
    │   ├── unit/
    │   ├── integration/
    │   └── e2e/
    │
    ├── nest-cli.json
    ├── tsconfig.json
    ├── tsconfig.build.json
    ├── package.json
    └── .env.example

```

---

## 5. Module Communication Patterns

### Synchronous (Direct Service Injection)
Used for: Request-response flows within the same process

```typescript
// Example: AgentService needs WorkflowService
@Injectable()
export class AgentService {
  constructor(
    private readonly workflowService: WorkflowService,
    private readonly knowledgeService: KnowledgeService,
  ) {}

  async deployAgent(agentId: string): Promise<void> {
    const workflow = await this.workflowService.getByAgentId(agentId);
    await this.workflowService.validate(workflow);
    // ... deploy logic
  }
}
```

### Asynchronous (Event Bus)
Used for: Fire-and-forget, cross-cutting concerns, analytics

```typescript
// Publishing an event
@Injectable()
export class CallService {
  constructor(private readonly eventBus: EventBusService) {}

  async endCall(sessionId: string): Promise<void> {
    // ... end call logic
    
    await this.eventBus.publish(new CallEndedEvent({
      sessionId,
      tenantId: this.context.tenantId,
      duration: callDuration,
      outcome: callOutcome,
    }));
  }
}

// Subscribing to an event
@Injectable()
export class AnalyticsService {
  @OnEvent('call.ended')
  async handleCallEnded(event: CallEndedEvent): Promise<void> {
    await this.aggregateCallMetrics(event);
  }
}
```

### Queue-Based (BullMQ)
Used for: Background jobs, scheduled tasks, retry-able operations

```typescript
// Adding to queue
@Injectable()
export class CallSchedulerService {
  constructor(
    @InjectQueue('call-queue') private readonly callQueue: Queue,
  ) {}

  async scheduleCall(dto: ScheduleCallDto): Promise<void> {
    await this.callQueue.add('outbound-call', {
      tenantId: dto.tenantId,
      agentId: dto.agentId,
      phoneNumber: dto.phoneNumber,
    }, {
      delay: dto.scheduledAt - Date.now(),
      attempts: 3,
      backoff: { type: 'exponential', delay: 60000 },
    });
  }
}
```

---

## 6. Microservice Readiness Strategy

### Phase 1 (Now): Modular Monolith
```
┌─────────────────────────────────┐
│         NestJS Application      │
│  ┌─────┐ ┌──────┐ ┌──────────┐ │
│  │Auth │ │Voice │ │ Workflow │ │
│  │     │ │      │ │          │ │
│  └─────┘ └──────┘ └──────────┘ │
│  ┌─────┐ ┌──────┐ ┌──────────┐ │
│  │Call │ │ RAG  │ │   CRM    │ │
│  │     │ │      │ │          │ │
│  └─────┘ └──────┘ └──────────┘ │
└─────────────────────────────────┘
```

### Phase 2 (Future): Extract Hot Services
```
┌──────────┐  ┌──────────┐  ┌──────────┐
│  Voice   │  │   Call   │  │   API    │
│ Service  │  │ Service  │  │ Gateway  │
└────┬─────┘  └────┬─────┘  └────┬─────┘
     │             │             │
     └─────────────┼─────────────┘
                   │
            ┌──────┴──────┐
            │  Message    │
            │  Broker     │
            │  (NATS)     │
            └─────────────┘
```

### Extraction Checklist (per module)
1. ✅ Module has its own service interface (no direct Prisma access from outside)
2. ✅ Module communicates via EventBus (swappable to NATS/RabbitMQ)
3. ✅ Module has its own DTOs (no shared mutable state)
4. ✅ Module can have its own `main.ts` entry point
5. ✅ Database tables are prefixed by domain (no cross-domain JOINs in queries)

---

## 7. Request Lifecycle

```mermaid
sequenceDiagram
    participant Client
    participant Nginx
    participant Guard as JWT Guard
    participant Tenant as Tenant Middleware
    participant Controller
    participant Service
    participant Prisma as Prisma + Tenant Filter
    participant Audit as Audit Interceptor

    Client->>Nginx: HTTPS Request
    Nginx->>Guard: Forward to NestJS
    Guard->>Guard: Validate JWT (Supabase)
    Guard->>Tenant: Extract tenantId from JWT
    Tenant->>Tenant: Set RequestContext.tenantId
    Tenant->>Controller: Route to handler
    Controller->>Service: Business logic
    Service->>Prisma: Database query
    Prisma->>Prisma: Auto-inject WHERE tenantId = ?
    Prisma-->>Service: Results (tenant-scoped)
    Service-->>Controller: Response
    Controller-->>Audit: Log action
    Audit-->>Client: JSON Response
```
