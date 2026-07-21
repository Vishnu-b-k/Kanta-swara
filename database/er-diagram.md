# KantaSwara — Entity Relationship Diagram

> Complete ER diagram for the multi-tenant Voice Agent SaaS platform.

---

## Full ER Diagram

```mermaid
erDiagram
    Organization ||--o{ User : "has"
    Organization ||--o{ Membership : "has"
    Organization ||--o{ Role : "defines"
    User ||--o{ Membership : "belongs to"
    Role ||--o{ Membership : "assigned via"
    Organization ||--o{ Agent : "owns"
    Organization ||--o{ Workflow : "owns"
    Workflow ||--o{ Agent : "assigned to"
    Workflow ||--o{ WorkflowNode : "contains"
    Workflow ||--o{ WorkflowVersion : "versioned as"
    PhoneNumber ||--o{ Agent : "assigned to"
    Organization ||--o{ PhoneNumber : "provisions"
    Organization ||--o{ Call : "records"
    Agent ||--o{ Call : "handles"
    Lead |o--o{ Call : "associated with"
    Call ||--o{ Transcript : "contains"
    Call ||--o{ CallLog : "has"
    Call ||--o{ SessionCheckpoint : "checkpointed as"
    Call ||--o{ Note : "annotated with"
    Call ||--o{ AnalyticsEvent : "generates"
    Organization ||--o{ Lead : "tracks"
    Agent ||--o{ Lead : "generates"
    Organization ||--o{ Contact : "stores"
    Contact ||--o{ Lead : "linked to"
    Lead ||--o{ Note : "annotated with"
    Organization ||--o{ ScheduledCall : "schedules"
    Organization ||--o{ CallbackRequest : "receives"
    Organization ||--o{ Document : "uploads"
    Agent ||--o{ AgentDocument : "uses"
    Document ||--o{ AgentDocument : "assigned via"
    Organization ||--o{ AnalyticsEvent : "tracks"
    Organization ||--o{ AuditLog : "logs"
    User ||--o{ AuditLog : "generates"
    Organization ||--o{ WebhookConfig : "configures"
    WebhookConfig ||--o{ WebhookDelivery : "delivers"

    Organization {
        uuid id PK
        string name
        string slug UK
        string domain UK
        enum plan
        enum status
        json settings
        int max_agents
        int max_users
        int max_calls_per_month
    }
    User {
        uuid id PK
        uuid org_id FK
        string supabase_user_id UK
        string email
        string name
        enum status
    }
    Role {
        uuid id PK
        uuid org_id FK
        string name
        string slug
        json permissions
        boolean is_system
    }
    Membership {
        uuid id PK
        uuid user_id FK
        uuid org_id FK
        uuid role_id FK
        enum status
    }
    Agent {
        uuid id PK
        uuid org_id FK
        string name
        string persona
        uuid workflow_id FK
        json voice_config
        json llm_config
        json guardrails
        enum status
    }
    Workflow {
        uuid id PK
        uuid org_id FK
        string name
        int version
        json definition
        enum status
        boolean is_template
    }
    WorkflowNode {
        uuid id PK
        uuid workflow_id FK
        string node_key
        enum type
        string name
        json config
        json transitions
        boolean is_entry_point
    }
    Call {
        uuid id PK
        uuid org_id FK
        uuid agent_id FK
        enum direction
        string caller_number
        enum status
        enum outcome
        int duration
        int turn_count
        enum sentiment
        uuid lead_id FK
        json metrics
    }
    Transcript {
        uuid id PK
        uuid call_id FK
        int turn_number
        enum role
        text content
        float confidence
        string intent
    }
    Lead {
        uuid id PK
        uuid org_id FK
        string name
        string email
        string phone
        int score
        enum status
        enum source
    }
    Document {
        uuid id PK
        uuid org_id FK
        string name
        string file_url
        enum status
        int chunk_count
    }
    AnalyticsEvent {
        uuid id PK
        uuid org_id FK
        uuid call_id FK
        string event_type
        json event_data
        string node_key
    }
    AuditLog {
        uuid id PK
        uuid org_id FK
        uuid user_id FK
        string action
        string resource
        string status
    }
    WebhookConfig {
        uuid id PK
        uuid org_id FK
        string name
        string url
        enum status
    }
    WebhookDelivery {
        uuid id PK
        uuid webhook_id FK
        string event_type
        enum status
    }
```

---

## Relationship Summary

| Parent | Child | Cardinality | FK Column | On Delete |
|--------|-------|:-----------:|-----------|-----------|
| Organization | User | 1:N | org_id | CASCADE |
| Organization | Role | 1:N | org_id | CASCADE |
| Organization | Agent | 1:N | org_id | CASCADE |
| Organization | Workflow | 1:N | org_id | CASCADE |
| Organization | Call | 1:N | org_id | CASCADE |
| Organization | Lead | 1:N | org_id | CASCADE |
| Organization | Document | 1:N | org_id | CASCADE |
| Organization | AnalyticsEvent | 1:N | org_id | CASCADE |
| Organization | AuditLog | 1:N | org_id | CASCADE |
| Workflow | WorkflowNode | 1:N | workflow_id | CASCADE |
| Workflow | Agent | 1:N | workflow_id | SET NULL |
| Agent | Call | 1:N | agent_id | RESTRICT |
| Call | Transcript | 1:N | call_id | CASCADE |
| Call | AnalyticsEvent | 1:N | call_id | SET NULL |
| Lead | Call | 1:N | lead_id | SET NULL |
| WebhookConfig | WebhookDelivery | 1:N | webhook_id | CASCADE |

---

## Domain Color Legend

| Domain | Tables |
|--------|--------|
| 🔵 **Tenant & Auth** | Organization, User, Role, Membership |
| 🟢 **Agent & Workflow** | Agent, Workflow, WorkflowNode, WorkflowVersion, PhoneNumber |
| 🟠 **Call & Transcript** | Call, Transcript, SessionCheckpoint, CallLog |
| 🟣 **CRM** | Lead, Contact, Note |
| 🔷 **Knowledge** | Document, AgentDocument |
| 🔴 **Analytics & Audit** | AnalyticsEvent, AuditLog |
| 🟡 **Webhooks** | WebhookConfig, WebhookDelivery |
