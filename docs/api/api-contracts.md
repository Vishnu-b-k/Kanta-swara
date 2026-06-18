# KantaSwara — API Contracts

---

## Base URL
```
Production: https://api.kantaswara.com/api
Development: http://localhost:4000/api
```

## Authentication
All endpoints (except `/auth/*` and `/telephony/*`) require:
```
Authorization: Bearer <jwt_token>
```

## Standard Response Format
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}
```

## Error Response Format
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      { "field": "name", "message": "Name is required" }
    ]
  }
}
```

---

## 1. Authentication

### POST /auth/login
Login with email/password (via Supabase)
```json
// Request
{
  "email": "user@company.com",
  "password": "securePassword123"
}

// Response 200
{
  "success": true,
  "data": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "expiresIn": 3600,
    "user": {
      "id": "uuid",
      "email": "user@company.com",
      "name": "John Doe",
      "role": "ADMIN",
      "tenantId": "uuid",
      "tenantSlug": "acme-corp"
    }
  }
}
```

### POST /auth/register
Register a new tenant + admin user
```json
// Request
{
  "email": "admin@newcompany.com",
  "password": "securePassword123",
  "name": "Jane Smith",
  "tenantName": "New Company Inc",
  "tenantSlug": "new-company"
}

// Response 201
{
  "success": true,
  "data": {
    "user": { ... },
    "tenant": { "id": "uuid", "name": "New Company Inc", "slug": "new-company" },
    "accessToken": "eyJ..."
  }
}
```

### POST /auth/invite
Invite a user to the tenant (Admin only)
```json
// Request
{
  "email": "agent@company.com",
  "name": "Mike Agent",
  "role": "AGENT"
}

// Response 201
{
  "success": true,
  "data": {
    "inviteId": "uuid",
    "email": "agent@company.com",
    "status": "pending"
  }
}
```

### POST /auth/refresh
Refresh access token
```json
// Request
{ "refreshToken": "eyJ..." }

// Response 200
{ "accessToken": "eyJ...", "expiresIn": 3600 }
```

---

## 2. Agents

### POST /agents
Create a new AI agent
```json
// Request
{
  "name": "Sarah - Sales Agent",
  "description": "Lead qualification agent for inbound calls",
  "persona": "Friendly, professional sales representative named Sarah",
  "workflowId": "uuid",
  "voiceConfig": {
    "provider": "cartesia",
    "voiceId": "a0e99841-438c-4a64-b679-ae501e7d6091",
    "speed": 1.0,
    "language": "en-US"
  },
  "phoneNumberId": "uuid",
  "status": "DRAFT"
}

// Response 201
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Sarah - Sales Agent",
    "status": "DRAFT",
    "createdAt": "2025-01-01T00:00:00Z",
    ...
  }
}
```

### GET /agents
List all agents (tenant-scoped)
```
Query params: ?page=1&limit=20&status=ACTIVE&search=sarah
```

### GET /agents/:id
Get agent details

### PUT /agents/:id
Update agent

### DELETE /agents/:id
Delete agent (Admin only)

### POST /agents/:id/deploy
Deploy agent (set status to ACTIVE)

### POST /agents/:id/test
Test agent with a simulated call

---

## 3. Workflows

### POST /workflows
Create a new workflow
```json
// Request
{
  "name": "Lead Qualification Flow",
  "description": "Qualifies leads by collecting name, interest, budget",
  "definition": {
    "startNodeId": "node_greeting",
    "nodes": [ ... ],
    "transitions": [ ... ],
    "intents": [ ... ],
    "variables": { ... },
    "globalSettings": { ... },
    "fallbacks": { ... }
  }
}

// Response 201
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Lead Qualification Flow",
    "version": 1,
    "status": "DRAFT",
    ...
  }
}
```

### GET /workflows
List workflows
```
Query params: ?page=1&limit=20&status=PUBLISHED
```

### GET /workflows/:id
Get workflow with full definition

### PUT /workflows/:id
Update workflow (creates new version)

### POST /workflows/:id/publish
Publish workflow

### POST /workflows/:id/validate
Validate workflow JSON against schema
```json
// Response 200
{
  "success": true,
  "data": {
    "isValid": true,
    "errors": [],
    "warnings": ["Node 'node_5' has no outgoing transitions"]
  }
}
```

### GET /workflows/:id/versions
List workflow versions

---

## 4. Calls

### POST /calls/initiate
Initiate an outbound call
```json
// Request
{
  "agentId": "uuid",
  "phoneNumber": "+1234567890",
  "leadId": "uuid",
  "priority": 5,
  "metadata": {
    "campaign": "summer_sale"
  }
}

// Response 202
{
  "success": true,
  "data": {
    "jobId": "call_uuid",
    "status": "queued",
    "estimatedStartTime": "2025-01-01T00:01:00Z"
  }
}
```

### POST /calls/schedule
Schedule a call for later
```json
// Request
{
  "agentId": "uuid",
  "phoneNumber": "+1234567890",
  "scheduledAt": "2025-01-02T10:00:00Z",
  "leadId": "uuid"
}
```

### POST /calls/batch
Schedule a batch of calls (campaign)
```json
// Request
{
  "agentId": "uuid",
  "contacts": [
    { "phoneNumber": "+1234567890", "leadId": "uuid" },
    { "phoneNumber": "+0987654321", "leadId": "uuid" }
  ],
  "priority": 5
}

// Response 202
{
  "success": true,
  "data": {
    "total": 2,
    "scheduled": 2,
    "failed": 0
  }
}
```

### GET /calls
List call sessions
```
Query params: ?page=1&limit=20&status=COMPLETED&agentId=uuid&from=2025-01-01&to=2025-01-31
```

### GET /calls/:id
Get call session details (with transcript)

### GET /calls/:id/transcript
Get full conversation transcript

### GET /calls/:id/recording
Get call recording URL (signed, time-limited)

### POST /calls/:id/end
Force end an active call (Admin/Manager only)

### DELETE /calls/scheduled/:id
Cancel a scheduled call

---

## 5. Knowledge Base

### POST /knowledge/documents
Upload a document
```
Content-Type: multipart/form-data

Fields:
  file: <binary>
  name: "Product Pricing Guide"
  description: "Q3 2025 pricing for all products"
  agentIds: ["uuid1", "uuid2"]
```

### GET /knowledge/documents
List documents
```
Query params: ?page=1&limit=20&status=READY
```

### GET /knowledge/documents/:id
Get document details (with chunk count, status)

### DELETE /knowledge/documents/:id
Delete document and all chunks

### POST /knowledge/query
Query the knowledge base
```json
// Request
{
  "agentId": "uuid",
  "query": "What is the pricing for Enterprise plan?",
  "topK": 3
}

// Response 200
{
  "success": true,
  "data": {
    "results": [
      {
        "id": "chunk_uuid",
        "content": "Enterprise Plan: $999/month, includes...",
        "score": 0.92,
        "metadata": {
          "source": "pricing_guide.pdf",
          "section": "Enterprise",
          "page": 12
        }
      }
    ]
  }
}
```

### POST /knowledge/agents/:agentId/assign
Assign document to agent
```json
{ "documentId": "uuid" }
```

### DELETE /knowledge/agents/:agentId/documents/:docId
Remove document from agent

---

## 6. CRM — Leads

### POST /crm/leads
Create a lead
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "phone": "+1234567890",
  "company": "Acme Corp",
  "interest": "Enterprise Plan",
  "budget": "$5000",
  "source": "VOICE_AGENT",
  "tags": ["hot-lead", "enterprise"]
}
```

### GET /crm/leads
List leads
```
Query params: ?page=1&limit=20&status=QUALIFIED&search=john&sortBy=score&order=desc
```

### GET /crm/leads/:id
Get lead details with call history

### PUT /crm/leads/:id
Update lead

### DELETE /crm/leads/:id
Delete lead

### GET /crm/leads/stats
Lead statistics
```json
{
  "success": true,
  "data": {
    "total": 150,
    "byStatus": {
      "NEW": 30,
      "CONTACTED": 45,
      "QUALIFIED": 25,
      "NURTURE": 20,
      "CONVERTED": 15,
      "LOST": 10,
      "UNREACHABLE": 5
    },
    "conversionRate": 10.0,
    "avgScore": 62
  }
}
```

---

## 7. CRM — Notes

### POST /crm/notes
Create a note
```json
{
  "leadId": "uuid",
  "sessionId": "uuid",
  "content": "Customer very interested in Enterprise plan. Wants to schedule demo.",
  "type": "MANUAL"
}
```

### GET /crm/notes
List notes (filtered by leadId or sessionId)

---

## 8. Analytics

### GET /analytics/dashboard
Dashboard overview
```json
{
  "success": true,
  "data": {
    "overview": {
      "totalCalls": 1250,
      "activeCalls": 3,
      "todayCalls": 45,
      "avgDuration": 180,
      "conversionRate": 12.5
    },
    "callsByDay": [
      { "date": "2025-01-01", "count": 42, "completed": 38 }
    ],
    "topAgents": [
      { "agentId": "uuid", "name": "Sarah", "calls": 300, "conversions": 45 }
    ],
    "leadsByStatus": { ... },
    "sentimentBreakdown": {
      "positive": 60,
      "neutral": 30,
      "negative": 10
    }
  }
}
```

### GET /analytics/agents/:id
Agent performance metrics

### GET /analytics/calls/metrics
Call metrics (filterable by date range)
```
Query params: ?from=2025-01-01&to=2025-01-31&agentId=uuid
```

---

## 9. Webhooks

### POST /webhooks
Create webhook configuration
```json
{
  "name": "CRM Integration",
  "url": "https://crm.company.com/webhook",
  "events": ["call.ended", "crm.lead.created", "crm.lead.converted"],
  "headers": {
    "X-API-Key": "webhook-secret-key"
  }
}
```

### GET /webhooks
List webhook configurations

### PUT /webhooks/:id
Update webhook

### DELETE /webhooks/:id
Delete webhook

### GET /webhooks/:id/deliveries
List webhook delivery history

---

## 10. Audit

### GET /audit
Query audit logs (Admin only)
```
Query params: ?page=1&limit=50&userId=uuid&resource=Agent&from=2025-01-01
```

---

## 11. Telephony (Webhooks — No Auth)

### POST /telephony/twilio/incoming
Twilio incoming call webhook (validated by Twilio signature)

### POST /telephony/twilio/outbound-connect
Twilio outbound call connect webhook

### POST /telephony/twilio/status
Twilio call status callback

---

## 12. Health

### GET /health
System health check (public)
```json
{
  "status": "healthy",
  "checks": {
    "database": { "status": "healthy", "latency": 5 },
    "redis": { "status": "healthy", "latency": 1 },
    "uptime": 86400,
    "timestamp": "2025-01-01T12:00:00Z"
  }
}
```
