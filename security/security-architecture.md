# KantaSwara — Security Architecture

> End-to-end security with defense-in-depth, STRIDE threat model, and RBAC.

---

## Defense-in-Depth Layers

| Layer | Component | Controls |
|-------|-----------|----------|
| L1 Network | Nginx/Cloudflare | DDoS, IP rate limiting, SSL/TLS |
| L2 Transport | TLS 1.2/1.3 | HSTS, encrypted in-transit |
| L3 Authentication | Supabase JWT | Token validation, session management |
| L4 Authorization | RBAC Guards | Role-based permissions |
| L5 Tenant Isolation | Prisma Middleware | Auto org_id filtering |
| L6 Input Validation | class-validator | Schema validation, sanitization |
| L7 Data Protection | AES-256-GCM | Encryption at rest for PII |
| L8 Audit | Interceptor | Complete audit trail |

## STRIDE Threat Model

| Threat | Category | Risk | Key Mitigations |
|--------|----------|:----:|-----------------|
| **Data Leakage** | Info Disclosure | High | Prisma middleware, DTO @Exclude(), PII redaction in logs |
| **Tenant Breach** | Elevation | High | orgId from JWT only, RLS, namespace isolation |
| **Prompt Injection** | Tampering | High | Workflow engine controls actions, guardrails, canary tokens |
| **API Abuse** | DoS | High | Nginx rate limiting, @Throttle, quotas |
| **Credential Theft** | Spoofing | High | httpOnly cookies, short-lived JWTs, TLS, git-secrets |

## RBAC Permission Matrix

| Resource | SUPER_ADMIN | ADMIN | MANAGER | AGENT | VIEWER |
|----------|:-----------:|:-----:|:-------:|:-----:|:------:|
| Organization | RWD | R | — | — | — |
| Users | RWDI | RWI | — | — | — |
| Agents | RWDD | RWDD | RWD | — | — |
| Workflows | RWDP | RWDP | RWP | — | — |
| Calls | RWD | RW | R | R | R |
| Leads | RWDE | RWDE | RWE | RW | R |
| Documents | RWD | RWD | RW | R | — |
| Analytics | RE | RE | R | R | R |
| Audit Logs | R | R | — | — | — |
| Settings | RW | RW | — | — | — |

*R=Read, W=Write, D=Delete, I=Invite, P=Publish, E=Export*

## Authentication Flow
```
Client → Supabase (login) → JWT → API → Verify JWT → Load User+Role+Permissions → Set RequestContext
```

## Encryption: AES-256-GCM on phone, email, callerNumber, recording_url, webhook secrets, transcript content

## GDPR: Data export API, erasure API, consent tracking, retention schedules (calls: 12mo, transcripts: 6mo, recordings: 3mo)

## Secrets: Docker Secrets in production, .env in dev, git-secrets pre-commit hooks, quarterly API key rotation
