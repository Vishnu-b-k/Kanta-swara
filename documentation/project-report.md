# KantaSwara — MCA Project Report

> "The Voice of Intelligent Business"
> White-Label Multi-Tenant Voice Agent SaaS Platform

---

## Project Information

| Field | Detail |
|-------|--------|
| **Project Title** | KantaSwara — Voice Agent SaaS Platform |
| **Tagline** | "The Voice of Intelligent Business" |
| **Program** | Master of Computer Applications (MCA) |
| **Semester** | IV Semester — Specialized Project Development |
| **Institution** | Christ Deemed To Be University |
| **Branch** | Slaven |
| **Repository** | https://github.com/Vishnu-b-k/Kanta-swara |

---

## 1. Introduction

### 1.1 Background

Voice-based AI agents are transforming customer engagement across industries. However, most solutions rely on simple STT → LLM → TTS pipelines that suffer from hallucinations, unpredictable responses, and lack of workflow control. Businesses need production-grade voice agents that behave predictably while maintaining natural conversation quality.

### 1.2 Problem Statement

Current voice AI solutions face critical limitations:
1. **Unpredictable behavior** — LLMs generate responses without business logic constraints
2. **No workflow control** — Conversations cannot follow structured qualification flows
3. **Hallucinations** — AI makes up information, pricing, or commitments
4. **Single-tenant** — No multi-organization isolation for SaaS deployment
5. **No analytics** — Limited visibility into conversation quality and outcomes

### 1.3 Proposed Solution

KantaSwara is a **White-Label Multi-Tenant Voice Agent SaaS Platform** that solves these problems through:

```
STT → Intent Detection → Workflow Engine → RAG → LLM → Guardrails → TTS
```

The **Workflow Engine** controls conversation flow. The **LLM** only assists with natural language understanding and generation within strict boundaries defined by the workflow.

### 1.4 Objectives

1. Design a scalable multi-tenant database architecture
2. Implement workflow-controlled conversation management
3. Build RAG-powered knowledge retrieval for contextual responses
4. Implement guardrails to minimize hallucinations and ensure compliance
5. Create comprehensive analytics for conversation quality monitoring
6. Design secure architecture with RBAC, encryption, and tenant isolation
7. Define production deployment infrastructure with Docker and CI/CD
8. Establish testing strategy for quality assurance

---

## 2. Literature Review

### 2.1 Voice Agent Technology Landscape

| Technology | Description | Limitation |
|-----------|-------------|------------|
| IVR Systems | Touch-tone menu navigation | No natural language understanding |
| Chatbots | Text-based AI assistants | No voice capability |
| Simple Voice AI | STT → LLM → TTS pipeline | Hallucinations, no workflow control |
| **KantaSwara** | Workflow-controlled voice agents | Production-grade, multi-tenant |

### 2.2 Key Technologies

- **Speech-to-Text (STT):** Deepgram provides real-time streaming transcription with <300ms latency
- **Large Language Models (LLM):** Google Gemini for understanding and generation
- **Text-to-Speech (TTS):** Cartesia for natural-sounding voice synthesis
- **Vector Databases:** ChromaDB for semantic search (RAG + intent detection)
- **Workflow Engines:** Finite State Machine pattern for conversation control

### 2.3 Multi-Tenant Architecture Patterns

| Pattern | Isolation | Complexity | Cost |
|---------|:---------:|:----------:|:----:|
| Shared Database, Shared Schema | Low | Low | Low |
| Shared Database, Separate Schema | Medium | Medium | Medium |
| **Shared Database, Row-Level** | Medium-High | Medium | Low |
| Separate Database | High | High | High |

KantaSwara uses **Shared Database with Row-Level Isolation** via Prisma middleware + PostgreSQL RLS for optimal cost-security balance.

---

## 3. System Design

### 3.1 Architecture Overview

Refer to: [System Architecture](./system-architecture.md)

### 3.2 Technology Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| Frontend | Next.js 14 | React-based, SSR, App Router |
| Backend | NestJS 10 | TypeScript, modular, enterprise-grade |
| ORM | Prisma 5 | Type-safe, migrations, multi-tenant middleware |
| Database | PostgreSQL 16 | ACID, JSONB, RLS, partitioning |
| Cache | Redis 7 | Session state, caching, BullMQ backend |
| Vector DB | ChromaDB | Lightweight, good for RAG workloads |
| Auth | Supabase | JWT, OAuth, managed service |
| STT | Deepgram | <300ms streaming, high accuracy |
| TTS | Cartesia | Natural voices, low latency |
| LLM | Google Gemini | Cost-effective, fast, good quality |
| Telephony | Twilio | SIP trunking, global coverage |
| Media | LiveKit | WebRTC, low-latency audio |

### 3.3 Core Components

1. **Workflow Engine** — Finite state machine controlling conversation flow
2. **Intent Detector** — ChromaDB vector search + confidence scoring
3. **RAG Module** — Knowledge base retrieval for contextual responses
4. **Guardrails** — Output validation preventing hallucinations
5. **Analytics Pipeline** — Event-driven metrics and KPI computation
6. **Tenant Isolation** — Multi-layer isolation (app + DB + namespace)

---

## 4. Database Design

### 4.1 Schema

- **20+ tables** covering organizations, users, agents, workflows, calls, leads, documents, analytics, and webhooks
- Full Prisma schema: [prisma-schema.prisma](../database/schema/prisma-schema.prisma)
- ER Diagram: [er-diagram.md](../database/er-diagram.md)

### 4.2 Multi-Store Architecture

| Store | Purpose | Key Design |
|-------|---------|-----------|
| PostgreSQL | Persistent data | Row-level isolation via org_id |
| Redis | Session state, cache, queues | Namespaced keys: `ks:{domain}:{orgId}:...` |
| ChromaDB | Vector embeddings | Tenant-prefixed collections: `kb_{orgId}` |

### 4.3 Indexing Strategy

- B-tree indexes on all foreign keys and query patterns
- Partial indexes for active records (calls, scheduled tasks)
- GIN indexes for JSONB columns (custom_fields, tags)
- Table partitioning for analytics_events and audit_logs by month

---

## 5. Security Design

### 5.1 Threat Model (STRIDE)

5 threats identified and mitigated:
- Data Leakage, Tenant Breach, Prompt Injection, API Abuse, Credential Theft

### 5.2 Security Controls

- JWT authentication via Supabase
- RBAC with 5 roles and granular permissions
- AES-256-GCM encryption for PII fields
- GDPR compliance (data export, erasure, consent tracking)

Full details: [Security Architecture](../security/security-architecture.md)

---

## 6. Analytics Design

### 6.1 Event Model

10 event types covering the full call lifecycle from CallStarted to CallEnded.

### 6.2 KPI Framework

12 KPIs across Call Performance, Lead Conversion, Agent Performance, and Workflow Performance with target/warning/critical thresholds.

### 6.3 Materialized Views

6 pre-computed views for dashboard performance: daily stats, agent performance, workflow metrics, lead funnel, intent distribution, hourly volume.

---

## 7. Deployment Architecture

### 7.1 Infrastructure

- Single VPS deployment via Docker Compose
- Nginx reverse proxy with SSL, rate limiting, security headers
- Multi-stage Dockerfiles for optimized image sizes

### 7.2 CI/CD Pipeline

GitHub Actions: Lint → Test → Security Scan → Build Docker → Deploy via SSH

### 7.3 Backup & Recovery

- PostgreSQL: Daily encrypted backups (GPG + AES256)
- Redis: RDB snapshots + AOF persistence
- RTO: 1 hour, RPO: 24 hours

---

## 8. Testing Strategy

| Category | Count | Coverage Target |
|----------|:-----:|:---------------:|
| Unit Tests | 100+ | 80% lines |
| Integration Tests | 30+ | All API endpoints |
| Security Tests | 15 | All STRIDE threats |
| Load Tests | 5 scenarios | 100 concurrent calls |
| UAT | 10 scenarios | All user stories |

---

## 9. Results & Discussion

### 9.1 Architecture Deliverables

| Phase | Deliverables | Status |
|-------|-------------|:------:|
| 1. Database | Prisma schema, ER diagram, Redis/ChromaDB design, indexing strategy | ✅ |
| 2. Analytics | Event model, KPIs, materialized views, dashboard specs | ✅ |
| 3. Security | STRIDE threat model, RBAC, encryption, GDPR, secrets | ✅ |
| 4. Monitoring | Prometheus metrics, alert rules, health checks, logging | ✅ |
| 5. Deployment | Docker, Nginx, CI/CD, backup/recovery | ✅ |
| 6. Testing | Unit/integration/security/load test strategy | ✅ |
| 7. Documentation | System architecture, API spec, workflow spec, report | ✅ |

### 9.2 Design Decisions

| Decision | Rationale |
|----------|-----------|
| Workflow Engine over free-form LLM | Predictable behavior, minimal hallucinations |
| Shared DB with row-level isolation | Cost-effective multi-tenancy with strong isolation |
| ChromaDB for intent + RAG | Lightweight, sufficient for current scale |
| BullMQ for async processing | Redis-backed, reliable, built-in retry |
| Prisma middleware for tenant isolation | Application-level filtering, ORM-native |

---

## 10. Conclusion

KantaSwara demonstrates that production-grade voice AI requires more than connecting STT, LLM, and TTS components. The workflow engine pattern provides the structured control needed for business-critical conversations while the LLM adds natural language fluency. The multi-tenant architecture, security framework, and monitoring infrastructure show how to build an enterprise-ready SaaS platform.

### 10.1 Future Work

1. **WebSocket Dashboard** — Real-time call monitoring and live transcription
2. **A/B Testing** — Compare workflow variants for conversion optimization
3. **Multi-Language** — Extend STT/TTS/LLM to support Hindi, Kannada, and other languages
4. **Voice Cloning** — Custom voice training for brand-specific personas
5. **Kubernetes** — Migrate from Docker Compose to K8s for horizontal scaling
6. **Analytics ML** — Predictive lead scoring using historical call data

---

## 11. References

1. Deepgram Documentation — https://developers.deepgram.com/
2. Google Gemini API — https://ai.google.dev/
3. Cartesia TTS — https://docs.cartesia.ai/
4. NestJS Documentation — https://docs.nestjs.com/
5. Prisma Documentation — https://www.prisma.io/docs/
6. ChromaDB Documentation — https://docs.trychroma.com/
7. LiveKit Documentation — https://docs.livekit.io/
8. Twilio Voice API — https://www.twilio.com/docs/voice
9. STRIDE Threat Modeling — Microsoft SDL
10. OWASP API Security Top 10 — https://owasp.org/API-Security/
