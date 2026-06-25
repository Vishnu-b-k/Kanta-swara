# KantaSwara — API Specification

> RESTful API design for the Voice Agent SaaS platform.

---

## Base URL

```
Production: https://api.kantaswara.com/api
Development: http://localhost:4000/api
```

## Authentication

All endpoints (except `/auth/*` and `/health`) require:
```
Authorization: Bearer <supabase_jwt_token>
```

## Response Format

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

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Agent name is required",
    "details": [{ "field": "name", "message": "Should not be empty" }]
  }
}
```

---

## Endpoints

### Auth

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| POST | `/auth/register` | Public | Register org + user |
| GET | `/auth/me` | Authenticated | Get current user profile |
| POST | `/auth/refresh` | Authenticated | Refresh JWT token |

### Organizations

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/organizations/current` | org:read | Get current org details |
| PATCH | `/organizations/current` | org:write | Update org settings |
| GET | `/organizations/current/usage` | org:read | Get usage stats |

### Users

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/users` | users:read | List org users |
| POST | `/users/invite` | users:invite | Invite user via email |
| PATCH | `/users/:id` | users:write | Update user |
| DELETE | `/users/:id` | users:delete | Deactivate user |

### Agents

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/agents` | agents:read | List agents |
| POST | `/agents` | agents:write | Create agent |
| GET | `/agents/:id` | agents:read | Get agent details |
| PATCH | `/agents/:id` | agents:write | Update agent |
| DELETE | `/agents/:id` | agents:delete | Delete agent |
| POST | `/agents/:id/deploy` | agents:deploy | Deploy agent |
| POST | `/agents/:id/test` | agents:write | Start test call |

#### Create Agent Request
```json
{
  "name": "Sales Assistant",
  "persona": "You are a friendly sales assistant for Acme Corp...",
  "workflowId": "wf-uuid",
  "voiceConfig": {
    "provider": "cartesia",
    "voiceId": "professional-female",
    "speed": 1.0,
    "language": "en-US"
  },
  "llmConfig": {
    "model": "gemini-2.0-flash",
    "temperature": 0.3,
    "maxTokens": 256
  },
  "sttConfig": {
    "provider": "deepgram",
    "language": "en-US",
    "model": "nova-2"
  },
  "guardrails": {
    "maxResponseLength": 150,
    "blockedTopics": ["competitors", "pricing-override"],
    "requireTopicRelevance": true
  }
}
```

### Workflows

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/workflows` | workflows:read | List workflows |
| POST | `/workflows` | workflows:write | Create workflow |
| GET | `/workflows/:id` | workflows:read | Get workflow with nodes |
| PATCH | `/workflows/:id` | workflows:write | Update workflow |
| DELETE | `/workflows/:id` | workflows:delete | Delete workflow |
| POST | `/workflows/:id/publish` | workflows:publish | Publish version |
| GET | `/workflows/:id/versions` | workflows:read | List versions |
| POST | `/workflows/:id/nodes` | workflows:write | Add node |
| PATCH | `/workflows/:id/nodes/:nodeKey` | workflows:write | Update node |
| DELETE | `/workflows/:id/nodes/:nodeKey` | workflows:write | Delete node |

### Calls

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/calls` | calls:read | List calls (paginated) |
| GET | `/calls/:id` | calls:read | Get call details |
| GET | `/calls/:id/transcript` | calls:read | Get call transcript |
| GET | `/calls/:id/recording` | calls:listen | Get recording URL |
| POST | `/calls/outbound` | calls:write | Initiate outbound call |

#### Query Parameters (List Calls)
```
?page=1&limit=20
&status=COMPLETED
&agentId=agent-uuid
&direction=INBOUND
&startDate=2024-06-01
&endDate=2024-06-30
&sort=createdAt:desc
```

### Leads

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/leads` | leads:read | List leads |
| POST | `/leads` | leads:write | Create lead |
| GET | `/leads/:id` | leads:read | Get lead details |
| PATCH | `/leads/:id` | leads:write | Update lead |
| DELETE | `/leads/:id` | leads:delete | Delete lead |
| POST | `/leads/export` | leads:export | Export leads CSV |

### Documents (Knowledge Base)

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/documents` | documents:read | List documents |
| POST | `/documents/upload` | documents:write | Upload document |
| DELETE | `/documents/:id` | documents:delete | Delete document |
| POST | `/documents/:id/assign` | documents:write | Assign to agent |

### Analytics

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/analytics/summary` | analytics:read | Dashboard summary KPIs |
| GET | `/analytics/calls` | analytics:read | Call analytics |
| GET | `/analytics/agents` | analytics:read | Agent performance |
| GET | `/analytics/workflows` | analytics:read | Workflow metrics |
| GET | `/analytics/leads` | analytics:read | Lead funnel |
| GET | `/analytics/export` | analytics:export | Export report |

### Webhooks

| Method | Endpoint | Permission | Description |
|--------|----------|-----------|-------------|
| GET | `/webhooks` | webhooks:read | List webhook configs |
| POST | `/webhooks` | webhooks:write | Create webhook |
| PATCH | `/webhooks/:id` | webhooks:write | Update webhook |
| DELETE | `/webhooks/:id` | webhooks:delete | Delete webhook |
| GET | `/webhooks/:id/deliveries` | webhooks:read | List deliveries |

### Health

| Method | Endpoint | Auth | Description |
|--------|----------|:----:|-------------|
| GET | `/health` | None | Basic health check |
| GET | `/health/ready` | None | Full readiness check |
| GET | `/health/live` | None | Liveness probe |

---

## Pagination

All list endpoints support:
```
?page=1         # Page number (1-indexed)
&limit=20       # Items per page (max 100)
&sort=field:asc # Sort field and direction
```

## Rate Limits

| Endpoint Group | Limit | Window |
|---------------|:-----:|:------:|
| General API | 100 | 1 min |
| Auth | 20 | 1 min |
| File Upload | 10 | 1 min |
| Export | 5 | 1 min |
| Webhooks (incoming) | 200 | 1 min |

## Status Codes

| Code | Meaning |
|:----:|---------|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request (validation) |
| 401 | Unauthorized (no/invalid token) |
| 403 | Forbidden (insufficient permissions) |
| 404 | Not Found (or cross-tenant) |
| 429 | Rate Limited |
| 500 | Internal Server Error |
