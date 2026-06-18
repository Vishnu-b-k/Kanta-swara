# KantaSwara — System Overview

> White-Label Multi-Tenant Voice Agent SaaS Platform

---

## 1. System Context Diagram

```mermaid
graph TB
    subgraph External
        CUSTOMER["📞 Customer Phone"]
        TWILIO["Twilio (SIP/PSTN)"]
        LIVEKIT["LiveKit (Media Server)"]
        DEEPGRAM["Deepgram (STT)"]
        CARTESIA["Cartesia (TTS)"]
        GEMINI["Google Gemini (LLM + Embeddings)"]
        SUPABASE_AUTH["Supabase Auth"]
        SUPABASE_STORAGE["Supabase Storage"]
    end

    subgraph VPS ["Single VPS — Docker Compose"]
        NGINX["Nginx (Reverse Proxy)"]

        subgraph APP ["Application Layer"]
            NEXTJS["Next.js (Frontend)"]
            NESTJS["NestJS (Backend API)"]
        end

        subgraph DATA ["Data Layer"]
            POSTGRES["PostgreSQL"]
            REDIS["Redis"]
            CHROMADB["ChromaDB"]
        end
    end

    CUSTOMER -->|"Phone Call"| TWILIO
    TWILIO -->|"SIP Trunk"| LIVEKIT
    LIVEKIT -->|"Audio Stream"| NESTJS

    NESTJS -->|"STT"| DEEPGRAM
    NESTJS -->|"TTS"| CARTESIA
    NESTJS -->|"LLM / Embeddings"| GEMINI
    NESTJS -->|"Auth"| SUPABASE_AUTH
    NESTJS -->|"File Storage"| SUPABASE_STORAGE

    NGINX --> NEXTJS
    NGINX --> NESTJS

    NESTJS --> POSTGRES
    NESTJS --> REDIS
    NESTJS --> CHROMADB

    NEXTJS -->|"API Calls"| NESTJS
```

---

## 2. Call Flow — End to End

```mermaid
sequenceDiagram
    participant C as Customer Phone
    participant TW as Twilio
    participant LK as LiveKit
    participant VP as Voice Pipeline
    participant STT as Deepgram STT
    participant ID as Intent Detector
    participant WE as Workflow Engine
    participant RAG as RAG System
    participant LLM as Gemini LLM
    participant GR as Guardrails
    participant TTS as Cartesia TTS

    C->>TW: Dials Phone Number
    TW->>LK: SIP INVITE → Media Room
    LK->>VP: Audio Stream (WebSocket)
    
    loop Conversation Turn
        VP->>STT: Audio Chunks (streaming)
        STT-->>VP: Transcript (interim + final)
        VP->>ID: Final Transcript
        ID-->>VP: Intent + Entities
        VP->>WE: Intent + Context
        WE-->>VP: Current Node Action
        
        alt RAG Required
            VP->>RAG: Query with context
            RAG-->>VP: Retrieved chunks
        end
        
        VP->>LLM: Prompt (workflow instruction + context + RAG)
        LLM-->>VP: Generated Response
        VP->>GR: Validate Response
        GR-->>VP: Approved / Modified Response
        VP->>TTS: Response Text (streaming)
        TTS-->>VP: Audio Chunks
        VP->>LK: Audio Stream
        LK->>TW: Media
        TW->>C: Voice Response
    end
```

---

## 3. Core Principle — Workflow-Controlled Conversations

```
❌ WRONG: STT → LLM → TTS (LLM controls everything)

✅ CORRECT:
    STT
     ↓
    Intent Detection
     ↓
    Workflow Engine ← Controls conversation flow
     ↓
    RAG ← Retrieves relevant knowledge
     ↓
    LLM ← ONLY generates natural language within workflow constraints
     ↓
    Guardrails ← Validates output
     ↓
    TTS
```

**The Workflow Engine is the brain. The LLM is the mouth.**

The LLM:
- Does NOT decide what question to ask next
- Does NOT decide when to transfer a call
- Does NOT decide what data to collect
- ONLY generates natural-sounding responses within the workflow node's constraints

---

## 4. Deployment Architecture

```mermaid
graph TB
    subgraph VPS ["VPS (Single Node)"]
        NGINX["Nginx :80/:443"]
        
        subgraph DOCKER ["Docker Compose"]
            FE["Next.js :3000"]
            BE["NestJS :4000"]
            DB["PostgreSQL :5432"]
            CACHE["Redis :6379"]
            VECTOR["ChromaDB :8000"]
        end
    end

    INTERNET["Internet"] --> NGINX
    NGINX -->|"/api/*"| BE
    NGINX -->|"/*"| FE
    
    BE --> DB
    BE --> CACHE
    BE --> VECTOR
```

### Container Map

| Service | Image | Port | Purpose |
|---------|-------|------|---------|
| `nginx` | `nginx:alpine` | 80, 443 | Reverse proxy, SSL termination |
| `frontend` | `node:20-alpine` | 3000 | Next.js dashboard |
| `backend` | `node:20-alpine` | 4000 | NestJS API + Voice Pipeline |
| `postgres` | `postgres:16-alpine` | 5432 | Primary database |
| `redis` | `redis:7-alpine` | 6379 | Cache + Queue + Session state |
| `chromadb` | `chromadb/chroma` | 8000 | Vector database for RAG |

---

## 5. Multi-Tenant Architecture

```mermaid
graph TB
    subgraph Tenant_A ["Tenant A (Org: Acme Corp)"]
        A_AGENTS["Agents"]
        A_WORKFLOWS["Workflows"]
        A_KB["Knowledge Base"]
        A_CALLS["Call Logs"]
        A_CRM["CRM Data"]
    end

    subgraph Tenant_B ["Tenant B (Org: Beta Inc)"]
        B_AGENTS["Agents"]
        B_WORKFLOWS["Workflows"]
        B_KB["Knowledge Base"]
        B_CALLS["Call Logs"]
        B_CRM["CRM Data"]
    end

    subgraph Isolation ["Isolation Mechanisms"]
        RLS["PostgreSQL RLS (Row-Level Security)"]
        NS["ChromaDB Namespace per Tenant"]
        RP["Redis Key Prefix: tenant:{id}:*"]
        JWT["JWT with tenantId claim"]
    end

    Tenant_A -.->|"Isolated by"| Isolation
    Tenant_B -.->|"Isolated by"| Isolation
```

**Isolation Strategy: Shared Infrastructure, Isolated Data**

| Layer | Isolation Method |
|-------|-----------------|
| API | JWT `tenantId` claim injected into every request context |
| Database | Prisma middleware adds `WHERE tenantId = ?` to all queries |
| Vector DB | Separate ChromaDB collection per tenant: `tenant_{id}_knowledge` |
| Cache | Redis key prefix: `tenant:{tenantId}:*` |
| Storage | Supabase Storage bucket path: `/{tenantId}/` |
| Queue | BullMQ job data includes `tenantId`, processed by same workers |

---

## 6. Technology Stack Summary

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | Next.js + TypeScript + TailwindCSS + Shadcn UI | Dashboard, Agent Builder |
| **Backend** | NestJS + TypeScript | API, Business Logic, Voice Pipeline |
| **Database** | PostgreSQL 16 | Primary data store |
| **ORM** | Prisma | Type-safe database access |
| **Cache/Queue** | Redis 7 + BullMQ | Caching, job queues, session state |
| **Vector DB** | ChromaDB | RAG embeddings storage |
| **Auth** | Supabase Auth | JWT authentication |
| **Storage** | Supabase Storage | File uploads (KB docs, recordings) |
| **STT** | Deepgram | Speech-to-Text (streaming) |
| **TTS** | Cartesia | Text-to-Speech (streaming) |
| **LLM** | Google Gemini | Language understanding + generation |
| **Telephony** | Twilio | SIP/PSTN connectivity |
| **Media** | LiveKit | Real-time media server |
| **Proxy** | Nginx | Reverse proxy, SSL, rate limiting |
| **Deploy** | Docker Compose | Container orchestration |
