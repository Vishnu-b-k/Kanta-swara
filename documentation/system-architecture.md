# KantaSwara — System Architecture Document

> White-Label Multi-Tenant Voice Agent SaaS Platform

---

## 1. Executive Summary

KantaSwara is a production-grade SaaS platform that enables organizations to deploy human-like AI-powered voice agents for customer engagement, lead qualification, appointment booking, and CRM automation. Unlike simple STT → LLM → TTS pipelines, KantaSwara uses a **Workflow Engine** to control conversation flow, ensuring predictable behavior with minimal hallucinations.

---

## 2. Core Architecture Principle

```
STT → Intent Detection → Workflow Engine → RAG → LLM → Guardrails → TTS
```

The **Workflow Engine** is the brain — it controls WHAT the agent says and WHEN. The LLM only assists with natural language understanding and generation within strict boundaries.

---

## 3. High-Level Architecture

```mermaid
graph TB
    subgraph Client ["Client Layer"]
        BROWSER["Next.js Dashboard"]
        PHONE["Customer Phone"]
    end

    subgraph Edge ["Edge Layer"]
        NGINX["Nginx<br/>TLS, Rate Limiting, CORS"]
    end

    subgraph Application ["Application Layer"]
        API["NestJS API<br/>REST + WebSocket"]
        
        subgraph VoicePipeline ["Voice Pipeline"]
            STT["Deepgram STT<br/>(Speech-to-Text)"]
            INTENT["Intent Detector<br/>(ChromaDB + Gemini)"]
            WORKFLOW["Workflow Engine<br/>(State Machine)"]
            RAG["RAG Module<br/>(ChromaDB)"]
            LLM["Gemini LLM<br/>(Language Generation)"]
            GUARD["Guardrails<br/>(Output Validation)"]
            TTS["Cartesia TTS<br/>(Text-to-Speech)"]
        end

        subgraph Workers ["Background Workers"]
            BULL["BullMQ Workers"]
        end
    end

    subgraph Data ["Data Layer"]
        PG["PostgreSQL 16<br/>(Primary DB)"]
        REDIS["Redis 7<br/>(Cache + State + Queue)"]
        CHROMA["ChromaDB<br/>(Vector DB)"]
        SUPA_STORE["Supabase Storage<br/>(Files + Recordings)"]
    end

    subgraph External ["External Services"]
        SUPA_AUTH["Supabase Auth"]
        TWILIO["Twilio<br/>(Telephony)"]
        LIVEKIT["LiveKit<br/>(Media Server)"]
    end

    BROWSER --> NGINX --> API
    PHONE --> TWILIO --> LIVEKIT --> STT
    STT --> INTENT --> WORKFLOW
    WORKFLOW --> RAG --> LLM --> GUARD --> TTS
    TTS --> LIVEKIT
    API --> PG
    API --> REDIS
    API --> CHROMA
    API --> SUPA_AUTH
    BULL --> PG
    BULL --> REDIS
```

---

## 4. Technology Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | Next.js 14 (App Router) | Dashboard, workflow builder, analytics |
| **Backend** | NestJS 10 | REST API, WebSocket, business logic |
| **ORM** | Prisma 5 | Database access, migrations, type safety |
| **Database** | PostgreSQL 16 | Primary data store, analytics |
| **Cache/Queue** | Redis 7 + BullMQ | Session state, caching, job queues |
| **Vector DB** | ChromaDB | RAG retrieval, intent detection, FAQ matching |
| **Auth** | Supabase Auth | JWT authentication, user management |
| **Storage** | Supabase Storage | File uploads, call recordings |
| **STT** | Deepgram | Real-time speech-to-text |
| **TTS** | Cartesia | Natural voice synthesis |
| **LLM** | Google Gemini | Language understanding + generation |
| **Embeddings** | Gemini embedding-001 | Document + intent vectorization |
| **Telephony** | Twilio | Inbound/outbound calling |
| **Media** | LiveKit | WebRTC audio streaming |
| **Proxy** | Nginx | Reverse proxy, SSL, rate limiting |
| **Containers** | Docker + Docker Compose | Deployment, orchestration |
| **CI/CD** | GitHub Actions | Automated testing + deployment |
| **Monitoring** | Prometheus + Grafana | Metrics, alerts, dashboards |

---

## 5. System Components

### 5.1 Voice Pipeline

```mermaid
sequenceDiagram
    participant C as Customer
    participant T as Twilio
    participant LK as LiveKit
    participant STT as Deepgram STT
    participant ID as Intent Detector
    participant WE as Workflow Engine
    participant RAG as RAG Module
    participant LLM as Gemini LLM
    participant GR as Guardrails
    participant TTS as Cartesia TTS

    C->>T: Phone Call
    T->>LK: SIP Trunk → WebRTC
    LK->>STT: Audio Stream
    STT->>ID: "I'd like to book a demo"
    ID->>WE: intent: book_demo (0.89)
    WE->>WE: Transition: greeting → schedule
    WE->>RAG: Query: "demo scheduling"
    RAG->>LLM: Context + Prompt + Variables
    LLM->>GR: "I'd be happy to schedule a demo..."
    GR->>GR: Validate (on-topic, no PII leak)
    GR->>TTS: Approved response
    TTS->>LK: Audio stream
    LK->>T: WebRTC → SIP
    T->>C: Voice response
```

### 5.2 Workflow Engine

The workflow engine is a **finite state machine** where:
- Each **node** represents a conversation step (greeting, question, response, action)
- **Transitions** are driven by detected intents, conditions, or timeouts
- **Variables** accumulate data throughout the conversation
- **Guardrails** validate every LLM response before TTS

### 5.3 Multi-Tenant Architecture

```
Isolation Strategy: Shared Database, Namespace Isolation

PostgreSQL: Every table has org_id column + Prisma middleware auto-filters
Redis:      Key namespace: ks:{domain}:{orgId}:{resource}:{id}
ChromaDB:   Tenant-prefixed collections: kb_{orgId}, faq_{orgId}, intent_{orgId}
```

---

## 6. Data Flow

### Inbound Call Flow
```
1. Customer dials assigned phone number
2. Twilio receives call → webhook to KantaSwara API
3. API creates Call record, loads Agent config + Workflow
4. LiveKit room created, audio streaming starts
5. Deepgram STT converts speech to text (real-time)
6. Intent Detector classifies user speech
7. Workflow Engine transitions to appropriate node
8. RAG retrieves relevant knowledge base context
9. Gemini LLM generates contextual response
10. Guardrails validate response (topic, PII, length)
11. Cartesia TTS synthesizes speech
12. Audio streamed back via LiveKit → Twilio → Customer
13. Repeat steps 5-12 for each conversation turn
14. On completion: Save transcript, update lead, emit analytics
```

### Data Write Path
```
Voice Pipeline → Redis (session state) → PostgreSQL (persistent) → Analytics (BullMQ async)
```

### Data Read Path
```
Dashboard → API → Prisma (org_id filtered) → PostgreSQL/Redis
           → Materialized Views (pre-aggregated KPIs)
```

---

## 7. Non-Functional Requirements

| Requirement | Target | Measurement |
|------------|--------|-------------|
| **Latency** | < 1200ms end-to-end response | STT + Intent + Workflow + RAG + LLM + Guardrails + TTS |
| **Availability** | 99.5% uptime | Health check monitoring |
| **Throughput** | 100 concurrent calls | k6 load testing |
| **Scalability** | Horizontal (API), Vertical (DB) | Container orchestration |
| **Security** | Zero cross-tenant data leakage | Integration tests + pen testing |
| **Data Retention** | Calls: 12mo, Transcripts: 6mo | Automated cleanup jobs |
| **Recovery** | RTO: 1hr, RPO: 24hr | Backup/restore testing |

---

## 8. Directory Structure

```
kantaswara/
├── database/               # Phase 1: Data Architecture
│   ├── schema/
│   │   └── prisma-schema.prisma
│   ├── redis/
│   │   └── redis-schema.md
│   ├── chromadb/
│   │   └── chromadb-collections.md
│   ├── er-diagram.md
│   └── indexing-strategy.md
├── analytics/              # Phase 2: Analytics
│   └── event-model.md
├── security/               # Phase 3: Security
│   └── security-architecture.md
├── monitoring/             # Phase 4: Monitoring
│   └── monitoring-architecture.md
├── deployment/             # Phase 5: Deployment
│   ├── docker/
│   ├── nginx/
│   ├── ci-cd/
│   └── backup-strategy.md
├── testing/                # Phase 6: Testing
│   ├── testing-strategy.md
│   └── load-tests/
└── documentation/          # Phase 7: Documentation
    ├── system-architecture.md
    ├── api-specification.md
    ├── workflow-engine-spec.md
    └── project-report.md
```
