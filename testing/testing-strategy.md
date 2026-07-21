# KantaSwara — Testing Strategy

> Comprehensive testing plan covering unit, integration, security, load, and UAT testing.

---

## 1. Testing Pyramid

```
          ╱  UAT  ╲           → 10 scenarios (manual)
         ╱ E2E/Load ╲         → 5 load test scripts
        ╱  Security   ╲       → 15 security test cases
       ╱  Integration   ╲     → 30+ integration tests
      ╱   Unit Tests      ╲   → 100+ unit tests
     ╱═══════════════════════╲
```

## 2. Test Coverage Goals

| Category | Target | Tool |
|----------|:------:|------|
| Unit Tests | 80% line coverage | Jest |
| Integration Tests | All API endpoints | Jest + Supertest |
| Security Tests | All STRIDE threats | OWASP ZAP + Custom |
| Load Tests | 100 concurrent calls | k6 |
| UAT | All user stories | Manual checklist |

---

## 3. Unit Test Strategy

### What to Test

| Layer | Test Scope | Examples |
|-------|-----------|---------|
| **Services** | Business logic | WorkflowEngine.executeNode(), LeadService.calculateScore(), GuardrailService.validateResponse() |
| **Guards** | Auth/authz logic | JwtAuthGuard, RolesGuard, TenantGuard |
| **Pipes** | Validation | CreateAgentDto, CreateWorkflowDto validation |
| **Interceptors** | Cross-cutting | AuditInterceptor, CorrelationInterceptor |
| **Utils** | Helper functions | EncryptionService, PIIRedactor, IntentMatcher |
| **Middleware** | Request pipeline | CorrelationMiddleware, RateLimitMiddleware |

### Unit Test Examples

```typescript
// ── WorkflowEngine ──
describe('WorkflowEngine', () => {
  describe('executeNode', () => {
    it('should transition to correct node on intent match', async () => { ... });
    it('should trigger fallback on no intent match', async () => { ... });
    it('should retry on timeout before failing', async () => { ... });
    it('should limit retries to max configured', async () => { ... });
    it('should emit NodeEntered event on transition', async () => { ... });
    it('should emit NodeExited event on completion', async () => { ... });
    it('should handle conditional branching', async () => { ... });
  });
  describe('resolveTransition', () => {
    it('should match highest confidence intent', async () => { ... });
    it('should use default transition when no intent matches', async () => { ... });
  });
});

// ── TenantGuard ──
describe('TenantGuard', () => {
  it('should allow access when orgId matches user org', () => { ... });
  it('should deny access when orgId does not match', () => { ... });
  it('should inject orgId into request context', () => { ... });
});

// ── EncryptionService ──
describe('EncryptionService', () => {
  it('should encrypt and decrypt a string correctly', () => { ... });
  it('should produce different ciphertext for same plaintext', () => { ... });
  it('should fail on tampered ciphertext', () => { ... });
  it('should handle empty strings', () => { ... });
  it('should handle unicode characters', () => { ... });
});

// ── LeadScoringService ──
describe('LeadScoringService', () => {
  it('should increase score for budget qualification', () => { ... });
  it('should increase score for positive sentiment', () => { ... });
  it('should cap score at 100', () => { ... });
  it('should decrease score for multiple no-answers', () => { ... });
});
```

### Running Unit Tests

```bash
# Run all unit tests
npm run test

# Run with coverage
npm run test -- --coverage

# Run specific test file
npm run test -- --testPathPattern=workflow-engine

# Run in watch mode
npm run test:watch
```

---

## 4. Integration Test Strategy

### API Endpoint Tests

```typescript
// ── Agent CRUD ──
describe('AgentController (e2e)', () => {
  it('POST /api/agents should create agent for authenticated user', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/agents')
      .set('Authorization', `Bearer ${validToken}`)
      .send(createAgentDto)
      .expect(201);
    expect(res.body.name).toBe(createAgentDto.name);
    expect(res.body.orgId).toBe(testOrgId);
  });

  it('POST /api/agents should reject unauthorized user', async () => {
    await request(app.getHttpServer())
      .post('/api/agents')
      .expect(401);
  });

  it('POST /api/agents should reject user without agents:write permission', async () => {
    await request(app.getHttpServer())
      .post('/api/agents')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send(createAgentDto)
      .expect(403);
  });

  it('GET /api/agents should only return agents for user org', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/agents')
      .set('Authorization', `Bearer ${org1Token}`)
      .expect(200);
    res.body.data.forEach(agent => {
      expect(agent.orgId).toBe(org1Id);
    });
  });

  it('GET /api/agents/:id should return 404 for other org agent', async () => {
    await request(app.getHttpServer())
      .get(`/api/agents/${org2AgentId}`)
      .set('Authorization', `Bearer ${org1Token}`)
      .expect(404);
  });
});

// ── Tenant Isolation ──
describe('Tenant Isolation (e2e)', () => {
  it('should never return data from another organization', async () => { ... });
  it('should prevent creating resources in another org', async () => { ... });
  it('should prevent updating resources in another org', async () => { ... });
  it('should prevent deleting resources in another org', async () => { ... });
  it('should isolate analytics events per org', async () => { ... });
  it('should isolate leads per org', async () => { ... });
  it('should isolate calls per org', async () => { ... });
});

// ── Workflow Execution ──
describe('Workflow Execution (e2e)', () => {
  it('should start at entry node', async () => { ... });
  it('should transition on intent detection', async () => { ... });
  it('should collect data during QUESTION nodes', async () => { ... });
  it('should create lead at COLLECT node', async () => { ... });
  it('should generate analytics events per node', async () => { ... });
  it('should handle escalation correctly', async () => { ... });
});
```

### Database Integration

```typescript
describe('Prisma Tenant Middleware', () => {
  it('should auto-filter by orgId on findMany', async () => { ... });
  it('should auto-inject orgId on create', async () => { ... });
  it('should prevent cross-tenant updates', async () => { ... });
});
```

### Running Integration Tests

```bash
# Start test dependencies
docker compose -f deployment/docker/docker-compose.dev.yml up -d

# Run integration tests
npm run test:e2e

# Run with coverage
npm run test:e2e -- --coverage
```

---

## 5. Security Test Plan

| Test ID | Category | Test | Expected Result |
|---------|----------|------|-----------------|
| SEC-001 | Auth | Access API without token | 401 Unauthorized |
| SEC-002 | Auth | Access API with expired token | 401 Unauthorized |
| SEC-003 | Auth | Access API with tampered token | 401 Unauthorized |
| SEC-004 | Authz | Viewer creates agent | 403 Forbidden |
| SEC-005 | Authz | Agent accesses audit logs | 403 Forbidden |
| SEC-006 | Tenant | Org A reads Org B data | 404 Not Found |
| SEC-007 | Tenant | Org A updates Org B agent | 404 Not Found |
| SEC-008 | Injection | SQL injection in search param | Sanitized, no SQL exec |
| SEC-009 | Injection | XSS in agent name field | HTML escaped |
| SEC-010 | Injection | Prompt injection in voice input | Guardrail blocks |
| SEC-011 | Rate Limit | 200 requests in 1 minute | 429 after threshold |
| SEC-012 | Rate Limit | 10 failed logins | Account locked |
| SEC-013 | Webhook | Invalid Twilio signature | 401 Unauthorized |
| SEC-014 | Headers | Check security headers | All present and correct |
| SEC-015 | Encryption | Verify PII encrypted in DB | Fields not plaintext |

### Running Security Tests

```bash
# Custom security test suite
npm run test:security

# OWASP ZAP scan
docker run -t owasp/zap2docker-stable zap-baseline.py \
  -t https://staging.kantaswara.com -r security-report.html
```

---

## 6. Load Test Plan (k6)

### Scenarios

| Scenario | VUs | Duration | Target |
|----------|:---:|:--------:|--------|
| API Smoke | 5 | 30s | Baseline response times |
| API Load | 50 | 5min | P95 < 500ms |
| API Stress | 200 | 10min | Find breaking point |
| Call Simulation | 100 concurrent | 10min | STT+LLM+TTS < 2s total |
| Spike | 0→200→0 | 5min | Recovery < 30s |

### k6 Script Example

```javascript
// load-tests/api-load.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 20 },   // Ramp up
    { duration: '3m', target: 50 },   // Hold
    { duration: '1m', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
const TOKEN = __ENV.AUTH_TOKEN;

export default function () {
  // List agents
  const agentsRes = http.get(`${BASE_URL}/api/agents`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  check(agentsRes, {
    'agents status 200': (r) => r.status === 200,
    'agents response < 500ms': (r) => r.timings.duration < 500,
  });

  sleep(1);

  // List calls
  const callsRes = http.get(`${BASE_URL}/api/calls?limit=20`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  check(callsRes, {
    'calls status 200': (r) => r.status === 200,
  });

  sleep(1);

  // List leads
  const leadsRes = http.get(`${BASE_URL}/api/leads?limit=20`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  check(leadsRes, {
    'leads status 200': (r) => r.status === 200,
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    'load-test-report.html': htmlReport(data),
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
  };
}
```

### Running Load Tests

```bash
# Install k6
brew install k6

# Run load test
k6 run --env BASE_URL=http://localhost:4000 --env AUTH_TOKEN=${TOKEN} load-tests/api-load.js

# Run with cloud reporting
k6 cloud load-tests/api-load.js
```

---

## 7. UAT Acceptance Criteria

| ID | User Story | Acceptance Criteria | Status |
|----|-----------|-------------------|:------:|
| UAT-001 | Org onboarding | Register, create org, verify email, login | ⬜ |
| UAT-002 | Agent creation | Create agent with voice config, assign workflow | ⬜ |
| UAT-003 | Workflow builder | Create workflow with 5+ nodes, transitions, intents | ⬜ |
| UAT-004 | Inbound call | Receive call, STT transcription, workflow execution | ⬜ |
| UAT-005 | Lead capture | Agent collects info, lead created with score | ⬜ |
| UAT-006 | Call analytics | Dashboard shows call stats, sentiment, outcomes | ⬜ |
| UAT-007 | Document upload | Upload PDF, processing, RAG retrieval working | ⬜ |
| UAT-008 | RBAC | Admin vs Viewer permissions enforced in UI | ⬜ |
| UAT-009 | Webhook delivery | Call events delivered to external URL | ⬜ |
| UAT-010 | Escalation | Agent escalates to human on negative sentiment | ⬜ |

---

## 8. Test Infrastructure

### Jest Configuration

```json
{
  "moduleNameMapper": {
    "^@/(.*)$": "<rootDir>/src/$1"
  },
  "testMatch": [
    "**/*.spec.ts",
    "**/*.e2e-spec.ts"
  ],
  "coverageDirectory": "./coverage",
  "coverageThreshold": {
    "global": {
      "branches": 70,
      "functions": 80,
      "lines": 80,
      "statements": 80
    }
  }
}
```

### Test Database Setup

```typescript
// test/setup.ts
beforeAll(async () => {
  // Connect to test database
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
  await prisma.$executeRaw`TRUNCATE TABLE organizations CASCADE`;
  // Seed test data
  await seedTestData(prisma);
});
```
