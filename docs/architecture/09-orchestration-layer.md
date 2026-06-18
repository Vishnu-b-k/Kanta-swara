# Critical Subsystem: Orchestration Layer

---

## 1. Orchestration Layer — The Core Brain

The Orchestration Layer is the **central nervous system** of KantaSwara. It coordinates every component during a live call: session state, workflow execution, intent routing, tool execution, escalation, retry, and event publishing.

```mermaid
graph TB
    subgraph OrcLayer ["Orchestration Layer"]
        SM["Session Manager<br/>━━━━━━━━━━━━<br/>Active Call State<br/>Context Persistence<br/>Variable Tracking<br/>Call Recovery"]
        
        WE["Workflow Executor<br/>━━━━━━━━━━━━<br/>Execute Workflow JSON<br/>Transition Management<br/>Branching Logic<br/>Conditional Routing"]
        
        STM["State Manager<br/>━━━━━━━━━━━━<br/>Current Node<br/>Previous Node<br/>Variables<br/>Workflow Context"]
        
        IR["Intent Router<br/>━━━━━━━━━━━━<br/>Intent Classification<br/>Node Selection<br/>Dynamic Routing"]
        
        TE["Tool Executor<br/>━━━━━━━━━━━━<br/>CRM Updates<br/>Lead Updates<br/>Appointment Booking<br/>Webhooks"]
        
        EM["Escalation Manager<br/>━━━━━━━━━━━━<br/>Human Handoff<br/>Supervisor Escalation<br/>Failure Recovery"]
        
        RM["Retry Manager<br/>━━━━━━━━━━━━<br/>Failed Calls<br/>Scheduled Retries<br/>Queue Management"]
        
        EP["Event Publisher<br/>━━━━━━━━━━━━<br/>Call Started/Ended<br/>Node Entered<br/>Intent Detected<br/>Lead Converted"]
    end

    SM <--> WE
    WE <--> STM
    WE <--> IR
    WE --> TE
    WE --> EM
    SM --> RM
    SM --> EP
    WE --> EP
    TE --> EP
    EM --> EP
```

---

## 2. Orchestration Architecture — Service Breakdown

```mermaid
graph LR
    subgraph VoicePipeline ["Voice Pipeline (Incoming)"]
        AUDIO["Audio Stream"]
        STT["STT Result"]
    end

    subgraph Orchestrator ["Orchestration Engine"]
        ENTRY["Orchestrator Entry Point"]
        
        ENTRY --> SM["SessionManager.getSession()"]
        SM --> IR["IntentRouter.classify()"]
        IR --> STM["StateManager.loadState()"]
        STM --> WE["WorkflowExecutor.processTurn()"]
        WE --> TE["ToolExecutor.executeActions()"]
        WE --> EP["EventPublisher.publish()"]
        WE --> STM2["StateManager.saveState()"]
    end

    subgraph Outputs ["Outputs"]
        RESP["Response Text → LLM → TTS"]
        EVENTS["Domain Events"]
        STATE["Updated State"]
    end

    STT --> ENTRY
    STM2 --> STATE
    WE --> RESP
    EP --> EVENTS
```

### Service Dependencies

```typescript
// The Orchestrator brings all sub-managers together

@Injectable()
export class CallOrchestrator {
  constructor(
    private readonly sessionManager: SessionManager,
    private readonly stateManager: StateManager,
    private readonly workflowExecutor: WorkflowExecutor,
    private readonly intentRouter: IntentRouter,
    private readonly toolExecutor: ToolExecutor,
    private readonly escalationManager: EscalationManager,
    private readonly retryManager: RetryManager,
    private readonly eventPublisher: EventPublisher,
    private readonly ragService: KnowledgeRetriever,
    private readonly llmProvider: GeminiProvider,
    private readonly guardrailsService: GuardrailsService,
  ) {}
}
```

---

## 3. Session Manager — Deep Design

### Session Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Created: API / Twilio Webhook
    Created --> Initializing: Load Agent + Workflow
    Initializing --> Active: Workflow Ready
    
    state Active {
        [*] --> Listening
        Listening --> Processing: User Speaks
        Processing --> Speaking: Response Ready
        Speaking --> Listening: Response Delivered
        Speaking --> Interrupted: Barge-in
        Interrupted --> Processing: New User Input
    }
    
    Active --> OnHold: Transfer Initiated
    OnHold --> Active: Transfer Failed
    OnHold --> Transferred: Human Picked Up
    Active --> Completed: End Node Reached
    Active --> Failed: Unrecoverable Error
    Active --> Dropped: Network Failure
    
    Dropped --> Recovering: Recovery Attempt
    Recovering --> Active: State Recovered
    Recovering --> Failed: Recovery Failed
    
    Completed --> [*]
    Transferred --> [*]
    Failed --> [*]
```

### Session Data Model (Redis)

```typescript
interface OrchestratorSession {
  // ═══ Identity ═══
  sessionId: string;
  tenantId: string;
  agentId: string;
  workflowId: string;
  
  // ═══ Call Info ═══
  callDirection: 'inbound' | 'outbound';
  callerNumber: string;
  calledNumber: string;
  twilioCallSid: string;
  livekitRoomName: string;
  livekitParticipantId: string;
  
  // ═══ Session State ═══
  status: SessionStatus;
  startedAt: number;       // Unix timestamp
  answeredAt: number | null;
  endedAt: number | null;
  lastActivityAt: number;
  
  // ═══ Workflow State ═══
  currentNodeId: string;
  previousNodeId: string | null;
  nodeEnteredAt: number;
  turnCount: number;
  totalTurns: number;
  fallbackCount: number;
  consecutiveFallbacks: number;
  
  // ═══ Variables ═══
  variables: Record<string, any>;    // Collected data
  systemVariables: {
    callerName: string | null;
    callDuration: number;
    currentTime: string;
    agentName: string;
    companyName: string;
  };
  
  // ═══ Conversation History ═══
  history: ConversationTurn[];       // Last 20 turns
  
  // ═══ Lead/CRM Tracking ═══
  leadId: string | null;
  outcome: string | null;
  sentiment: string | null;
  sentimentHistory: string[];        // Per-turn sentiment
  
  // ═══ Retry Context ═══
  attemptNumber: number;
  maxAttempts: number;
  
  // ═══ Metrics ═══
  metrics: {
    avgSTTLatency: number;
    avgLLMLatency: number;
    avgTTSLatency: number;
    avgTurnLatency: number;
    totalTokensUsed: number;
    ragQueriesCount: number;
    guardrailTriggersCount: number;
  };
}

interface ConversationTurn {
  turnIndex: number;
  nodeId: string;
  userInput: string;
  intent: string | null;
  intentConfidence: number;
  agentResponse: string;
  variables: Record<string, any>;  // Variables set this turn
  timestamp: number;
  latency: number;                 // Total turn latency
}
```

---

## 4. State Manager — Redis State Design

### Key Schema (Detailed)

```
╔══════════════════════════════════════════════════════════════════╗
║                    REDIS STATE SCHEMA                           ║
╠══════════════════════════════════════════════════════════════════╣
║                                                                  ║
║  ┌─ Session State ──────────────────────────────────────────┐   ║
║  │  KEY:  orch:session:{sessionId}                          │   ║
║  │  TYPE: Hash                                              │   ║
║  │  TTL:  1800s (30 min)                                    │   ║
║  │  FIELDS:                                                 │   ║
║  │    status        → "active"                              │   ║
║  │    tenantId      → "tenant_abc"                          │   ║
║  │    agentId       → "agent_123"                           │   ║
║  │    workflowId    → "wf_456"                              │   ║
║  │    currentNodeId → "node_greeting"                       │   ║
║  │    previousNodeId→ "null"                                │   ║
║  │    turnCount     → "5"                                   │   ║
║  │    fallbackCount → "0"                                   │   ║
║  │    startedAt     → "1718700000"                          │   ║
║  │    lastActivityAt→ "1718700120"                          │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
║  ┌─ Variables ──────────────────────────────────────────────┐   ║
║  │  KEY:  orch:session:{sessionId}:vars                     │   ║
║  │  TYPE: Hash                                              │   ║
║  │  TTL:  1800s                                             │   ║
║  │  FIELDS:                                                 │   ║
║  │    lead_name    → "John Doe"                             │   ║
║  │    lead_interest→ "Enterprise Plan"                      │   ║
║  │    lead_budget  → "$5000"                                │   ║
║  │    lead_score   → "75"                                   │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
║  ┌─ Conversation History ───────────────────────────────────┐   ║
║  │  KEY:  orch:session:{sessionId}:history                  │   ║
║  │  TYPE: List (RPUSH, LTRIM to 20)                         │   ║
║  │  TTL:  1800s                                             │   ║
║  │  VALUES: JSON-serialized ConversationTurn objects         │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
║  ┌─ Active Sessions Index ──────────────────────────────────┐   ║
║  │  KEY:  orch:tenant:{tenantId}:active                     │   ║
║  │  TYPE: Set                                               │   ║
║  │  TTL:  None (managed manually)                           │   ║
║  │  MEMBERS: sessionId values                               │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
║  ┌─ Call Lock ──────────────────────────────────────────────┐   ║
║  │  KEY:  orch:lock:{phoneNumber}                           │   ║
║  │  TYPE: String (session ID)                               │   ║
║  │  TTL:  300s (5 min)                                      │   ║
║  │  PURPOSE: Prevent duplicate calls to same number          │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
║  ┌─ Rate Counter ───────────────────────────────────────────┐   ║
║  │  KEY:  orch:rate:{tenantId}:calls                        │   ║
║  │  TYPE: Counter (INCR + EXPIRE)                           │   ║
║  │  TTL:  60s                                               │   ║
║  │  PURPOSE: Rate limit outbound calls per tenant            │   ║
║  └──────────────────────────────────────────────────────────┘   ║
║                                                                  ║
╚══════════════════════════════════════════════════════════════════╝
```

### State Manager Implementation

```typescript
// apps/api/src/modules/call/orchestrator/state-manager.ts

@Injectable()
export class StateManager {
  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Save orchestrator session state to Redis
   */
  async saveState(sessionId: string, state: OrchestratorSession): Promise<void> {
    const pipeline = this.redis.pipeline();
    const ttl = 1800; // 30 minutes

    // 1. Session hash
    pipeline.hmset(`orch:session:${sessionId}`, {
      status: state.status,
      tenantId: state.tenantId,
      agentId: state.agentId,
      workflowId: state.workflowId,
      currentNodeId: state.currentNodeId,
      previousNodeId: state.previousNodeId || 'null',
      turnCount: String(state.turnCount),
      fallbackCount: String(state.fallbackCount),
      consecutiveFallbacks: String(state.consecutiveFallbacks),
      startedAt: String(state.startedAt),
      lastActivityAt: String(Date.now()),
      leadId: state.leadId || 'null',
      outcome: state.outcome || 'null',
      attemptNumber: String(state.attemptNumber),
    });
    pipeline.expire(`orch:session:${sessionId}`, ttl);

    // 2. Variables hash
    const varsKey = `orch:session:${sessionId}:vars`;
    pipeline.del(varsKey);
    if (Object.keys(state.variables).length > 0) {
      const serializedVars: Record<string, string> = {};
      for (const [k, v] of Object.entries(state.variables)) {
        serializedVars[k] = typeof v === 'string' ? v : JSON.stringify(v);
      }
      pipeline.hmset(varsKey, serializedVars);
      pipeline.expire(varsKey, ttl);
    }

    // 3. Active sessions index
    pipeline.sadd(`orch:tenant:${state.tenantId}:active`, sessionId);

    await pipeline.exec();
  }

  /**
   * Load state from Redis (with PostgreSQL fallback)
   */
  async loadState(sessionId: string): Promise<OrchestratorSession | null> {
    // Try Redis first
    const sessionData = await this.redis.hgetall(`orch:session:${sessionId}`);
    
    if (sessionData && sessionData.status) {
      const variables = await this.redis.hgetall(`orch:session:${sessionId}:vars`);
      const historyRaw = await this.redis.lrange(`orch:session:${sessionId}:history`, 0, -1);
      
      return {
        sessionId,
        ...sessionData,
        turnCount: parseInt(sessionData.turnCount),
        fallbackCount: parseInt(sessionData.fallbackCount),
        consecutiveFallbacks: parseInt(sessionData.consecutiveFallbacks),
        startedAt: parseInt(sessionData.startedAt),
        lastActivityAt: parseInt(sessionData.lastActivityAt),
        attemptNumber: parseInt(sessionData.attemptNumber),
        previousNodeId: sessionData.previousNodeId === 'null' ? null : sessionData.previousNodeId,
        leadId: sessionData.leadId === 'null' ? null : sessionData.leadId,
        outcome: sessionData.outcome === 'null' ? null : sessionData.outcome,
        variables: this.deserializeVariables(variables),
        history: historyRaw.map(h => JSON.parse(h)),
      } as OrchestratorSession;
    }

    // Fallback to PostgreSQL
    const dbSession = await this.prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { checkpoints: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    if (dbSession?.checkpoints?.[0]) {
      return dbSession.checkpoints[0].state as OrchestratorSession;
    }

    return null;
  }

  /**
   * Add a conversation turn to history (keeps last 20)
   */
  async addTurnToHistory(sessionId: string, turn: ConversationTurn): Promise<void> {
    const key = `orch:session:${sessionId}:history`;
    await this.redis.rpush(key, JSON.stringify(turn));
    await this.redis.ltrim(key, -20, -1); // Keep only last 20
    await this.redis.expire(key, 1800);
  }

  /**
   * Checkpoint state to PostgreSQL (durable backup)
   */
  async checkpoint(sessionId: string): Promise<void> {
    const state = await this.loadState(sessionId);
    if (!state) return;

    await this.prisma.sessionCheckpoint.create({
      data: {
        sessionId,
        tenantId: state.tenantId,
        turnCount: state.turnCount,
        state: state as any,
        createdAt: new Date(),
      },
    });
  }

  /**
   * Remove session state (call ended)
   */
  async clearState(sessionId: string, tenantId: string): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.del(`orch:session:${sessionId}`);
    pipeline.del(`orch:session:${sessionId}:vars`);
    pipeline.del(`orch:session:${sessionId}:history`);
    pipeline.srem(`orch:tenant:${tenantId}:active`, sessionId);
    await pipeline.exec();
  }
}
```

---

## 5. Intent Router

```typescript
// apps/api/src/modules/call/orchestrator/intent-router.ts

@Injectable()
export class IntentRouter {
  constructor(
    private readonly intentDetector: IntentDetector,
    private readonly stateManager: StateManager,
  ) {}

  /**
   * Classify user input and determine next action
   */
  async route(
    sessionId: string,
    transcript: string,
    currentNode: WorkflowNode,
    workflow: WorkflowDefinition,
  ): Promise<RoutingResult> {
    // 1. Get expected intents for current node
    const expectedIntentIds = currentNode.expectedIntents || [];
    const allIntents = workflow.intents || [];

    // 2. Always check for global intents (e.g., "talk to human")
    const globalIntents = allIntents.filter(i =>
      ['intent_speak_human', 'intent_end_call', 'intent_emergency'].includes(i.id)
    );

    const combinedIntentIds = [...new Set([
      ...expectedIntentIds,
      ...globalIntents.map(i => i.id),
    ])];

    // 3. Detect intent
    const intentResult = await this.intentDetector.detect(
      transcript,
      combinedIntentIds,
      allIntents,
    );

    // 4. Handle global intents with priority
    if (intentResult.intentId === 'intent_speak_human') {
      return {
        type: 'escalate',
        intentResult,
        targetNodeId: this.findTransferNode(workflow),
        reason: 'customer_request',
      };
    }

    if (intentResult.intentId === 'intent_end_call') {
      return {
        type: 'end',
        intentResult,
        targetNodeId: this.findEndNode(workflow),
      };
    }

    // 5. Find matching transition
    const transitions = workflow.transitions.filter(t => t.from === currentNode.id);
    
    for (const transition of transitions.sort((a, b) => (b.priority || 0) - (a.priority || 0))) {
      if (transition.type === 'intent' && transition.intentId === intentResult.intentId) {
        return {
          type: 'transition',
          intentResult,
          transitionId: transition.id,
          targetNodeId: transition.to,
        };
      }
    }

    // 6. Check for 'always' transition (unconditional)
    const alwaysTransition = transitions.find(t => t.type === 'always');
    if (alwaysTransition && intentResult.confidence > 0.3) {
      return {
        type: 'transition',
        intentResult,
        transitionId: alwaysTransition.id,
        targetNodeId: alwaysTransition.to,
      };
    }

    // 7. No match — fallback
    return {
      type: 'fallback',
      intentResult,
    };
  }
}
```

---

## 6. Tool Executor

```typescript
// apps/api/src/modules/call/orchestrator/tool-executor.ts

@Injectable()
export class ToolExecutor {
  constructor(
    private readonly leadsService: LeadsService,
    private readonly callLogsService: CallLogsService,
    private readonly webhookService: WebhookService,
    private readonly eventPublisher: EventPublisher,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Execute workflow actions at a node
   */
  async executeActions(
    actions: WorkflowAction[],
    trigger: ActionTrigger,
    context: ExecutionContext,
  ): Promise<ActionResult[]> {
    const applicableActions = actions.filter(a => a.trigger === trigger);
    const results: ActionResult[] = [];

    for (const action of applicableActions) {
      try {
        const result = await this.executeAction(action, context);
        results.push({ actionType: action.type, status: 'success', result });
      } catch (error) {
        const result = { actionType: action.type, status: 'failed', error: error.message };
        results.push(result);

        // Handle action error based on config
        switch (action.onError) {
          case 'retry':
            try {
              const retryResult = await this.executeAction(action, context);
              results[results.length - 1] = { actionType: action.type, status: 'success', result: retryResult };
            } catch (retryError) {
              // Retry also failed
            }
            break;
          case 'goto_error_node':
            throw new WorkflowActionError(action.type, error.message);
          case 'ignore':
          default:
            // Log and continue
            break;
        }
      }
    }

    return results;
  }

  /**
   * Execute a single action
   */
  private async executeAction(
    action: WorkflowAction,
    context: ExecutionContext,
  ): Promise<any> {
    switch (action.type) {
      case 'set_variable':
        return this.setVariable(action.config, context);

      case 'create_lead':
        return this.createLead(action.config, context);

      case 'update_lead':
        return this.updateLead(action.config, context);

      case 'book_appointment':
        return this.bookAppointment(action.config, context);

      case 'send_webhook':
        return this.sendWebhook(action.config, context);

      case 'send_sms':
        return this.sendSMS(action.config, context);

      case 'log_event':
        return this.logEvent(action.config, context);

      case 'transfer_call':
        return this.transferCall(action.config, context);

      case 'end_call':
        return this.endCall(action.config, context);

      default:
        throw new Error(`Unknown action type: ${action.type}`);
    }
  }

  private async createLead(
    config: CreateLeadActionConfig,
    context: ExecutionContext,
  ): Promise<Lead> {
    // Interpolate variables
    const leadData = {
      tenantId: context.tenantId,
      name: this.interpolate(config.name, context.variables),
      phone: context.callerNumber,
      interest: this.interpolate(config.interest, context.variables),
      budget: this.interpolate(config.budget, context.variables),
      timeline: this.interpolate(config.timeline, context.variables),
      score: parseInt(this.interpolate(config.score, context.variables)) || 0,
      status: config.status || 'new',
      source: 'voice_agent',
      agentId: context.agentId,
      sessionId: context.sessionId,
    };

    const lead = await this.leadsService.create(leadData);

    await this.eventPublisher.publish('crm.lead.created', {
      tenantId: context.tenantId,
      leadId: lead.id,
      sessionId: context.sessionId,
      name: lead.name,
      status: lead.status,
    });

    // Store lead ID in session variables for later use
    context.variables.lead_id = lead.id;

    return lead;
  }

  private async sendWebhook(
    config: WebhookActionConfig,
    context: ExecutionContext,
  ): Promise<void> {
    const payload = {
      event: config.event || 'workflow.action',
      sessionId: context.sessionId,
      tenantId: context.tenantId,
      timestamp: new Date().toISOString(),
      data: this.interpolateObject(config.data, context.variables),
    };

    await this.webhookService.send(context.tenantId, payload);
  }

  /**
   * Interpolate {{variable}} placeholders
   */
  private interpolate(template: string, variables: Record<string, any>): string {
    if (!template) return '';
    return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      return variables[key] !== undefined ? String(variables[key]) : match;
    });
  }
}
```

---

## 7. Event Model — Complete Event Taxonomy

```mermaid
graph TB
    subgraph CallEvents ["Call Lifecycle Events"]
        CE1["call.session.created"]
        CE2["call.initiated"]
        CE3["call.ringing"]
        CE4["call.answered"]
        CE5["call.in_progress"]
        CE6["call.on_hold"]
        CE7["call.transfer.initiated"]
        CE8["call.transfer.completed"]
        CE9["call.ended"]
        CE10["call.failed"]
        CE11["call.no_answer"]
    end

    subgraph WorkflowEvents ["Workflow Events"]
        WE1["workflow.session.started"]
        WE2["workflow.node.entered"]
        WE3["workflow.node.exited"]
        WE4["workflow.transition.taken"]
        WE5["workflow.fallback.triggered"]
        WE6["workflow.escalation.triggered"]
        WE7["workflow.completed"]
    end

    subgraph VoiceEvents ["Voice Pipeline Events"]
        VE1["voice.user.spoke"]
        VE2["voice.agent.spoke"]
        VE3["voice.silence.detected"]
        VE4["voice.barge_in"]
        VE5["voice.intent.detected"]
    end

    subgraph CRMEvents ["CRM Events"]
        CRM1["crm.lead.created"]
        CRM2["crm.lead.updated"]
        CRM3["crm.lead.converted"]
        CRM4["crm.appointment.booked"]
        CRM5["crm.note.added"]
    end

    subgraph SystemEvents ["System Events"]
        SYS1["system.guardrail.triggered"]
        SYS2["system.error.occurred"]
        SYS3["system.retry.scheduled"]
        SYS4["system.callback.queued"]
    end
```

### Event Schema

```typescript
interface DomainEvent {
  id: string;              // UUID
  type: string;            // Event type (e.g., "call.ended")
  version: number;         // Schema version (for evolution)
  timestamp: string;       // ISO 8601
  tenantId: string;
  sessionId?: string;
  userId?: string;
  data: Record<string, any>;
  metadata: {
    source: string;        // Service that emitted
    correlationId: string; // For tracing across services
  };
}
```

---

## 8. Failure Recovery Strategy

```mermaid
graph TB
    subgraph Failures ["Failure Scenarios"]
        F1["Server Crash"]
        F2["Redis Restart"]
        F3["Network Partition"]
        F4["Provider Outage (STT/TTS/LLM)"]
        F5["Database Overload"]
    end

    subgraph Recovery ["Recovery Actions"]
        R1["Load state from PostgreSQL checkpoint"]
        R2["Reconnect with exponential backoff"]
        R3["Switch to fallback provider / template"]
        R4["Queue call for retry"]
        R5["Graceful degradation"]
    end

    subgraph Safeguards ["Safeguards"]
        S1["Checkpoint every 5 turns"]
        S2["Redis persistence (RDB + AOF)"]
        S3["Circuit breaker per provider"]
        S4["Health checks every 30s"]
        S5["Dead letter queue for failed jobs"]
    end

    F1 --> R1
    F2 --> R1
    F3 --> R2
    F4 --> R3
    F5 --> R4

    S1 -.-> R1
    S2 -.-> R1
    S3 -.-> R3
    S4 -.-> R2
    S5 -.-> R4
```

### Circuit Breaker Pattern

```typescript
// Per-provider circuit breaker

class CircuitBreaker {
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private failureCount = 0;
  private lastFailureTime = 0;
  
  private readonly FAILURE_THRESHOLD = 5;
  private readonly RECOVERY_TIMEOUT = 30000; // 30s
  
  async execute<T>(fn: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - this.lastFailureTime > this.RECOVERY_TIMEOUT) {
        this.state = 'half-open';
      } else {
        return fallback();
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      return fallback();
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.state = 'closed';
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.FAILURE_THRESHOLD) {
      this.state = 'open';
    }
  }
}

// Usage:
const sttCircuitBreaker = new CircuitBreaker();
const transcript = await sttCircuitBreaker.execute(
  () => deepgramProvider.transcribe(audio),
  () => Promise.resolve({ transcript: '', confidence: 0 }), // Fallback: empty
);
```

---

## 9. Scalability Design

### Horizontal Scaling Points

```mermaid
graph TB
    subgraph Current ["Current: Single Process"]
        MONO["NestJS (all modules)"]
    end

    subgraph Future ["Future: Horizontally Scaled"]
        API["API Instance 1"]
        API2["API Instance 2"]
        VOICE1["Voice Worker 1"]
        VOICE2["Voice Worker 2"]
        CALL1["Call Worker 1"]
        
        LB["Nginx Load Balancer"]
        
        LB --> API
        LB --> API2
        
        SHARED_REDIS["Redis (shared state)"]
        SHARED_DB["PostgreSQL (shared data)"]
        
        API --> SHARED_REDIS
        API2 --> SHARED_REDIS
        VOICE1 --> SHARED_REDIS
        VOICE2 --> SHARED_REDIS
        CALL1 --> SHARED_REDIS
        
        API --> SHARED_DB
        API2 --> SHARED_DB
    end
```

### Why This Architecture Scales

1. **State is in Redis, not in process memory**
   - Any worker can pick up any session
   - Server crash doesn't lose state

2. **Workflow execution is stateless**
   - Load state → process → save state
   - Any executor instance can handle any turn

3. **Queues decouple producers from consumers**
   - Add more call workers to handle more concurrent calls
   - API servers don't need to scale with call volume

4. **Events enable loose coupling**
   - Analytics runs independently
   - Webhooks delivered asynchronously

---

## 10. Complete Orchestration Sequence — Happy Path

```mermaid
sequenceDiagram
    participant TW as Twilio
    participant LK as LiveKit
    participant SM as Session Manager
    participant STM as State Manager
    participant IR as Intent Router
    participant WE as Workflow Executor
    participant TE as Tool Executor
    participant RAG as RAG
    participant LLM as Gemini
    participant GR as Guardrails
    participant TTS as Cartesia
    participant EP as Event Publisher

    TW->>SM: Incoming call webhook
    SM->>SM: Create session
    SM->>STM: Initialize state (Redis)
    SM->>LK: Create room + join as AI
    SM->>EP: publish("call.session.created")
    
    SM->>WE: Initialize workflow
    WE->>STM: Load workflow definition
    WE->>WE: Process start node (greeting)
    WE->>LLM: Generate greeting
    LLM-->>WE: "Hello! I'm Sarah from Acme..."
    WE->>GR: Validate response
    GR-->>WE: Passed ✅
    WE->>TTS: Synthesize greeting
    TTS-->>LK: Audio stream
    WE->>EP: publish("workflow.node.entered")
    
    loop Each Conversation Turn
        LK->>SM: Customer audio
        SM->>IR: Transcript from STT
        IR->>IR: Classify intent
        IR->>EP: publish("voice.intent.detected")
        IR->>WE: Intent + entities
        
        WE->>STM: Load current state
        WE->>WE: Evaluate transitions
        WE->>TE: Execute on_exit actions
        TE->>EP: publish(action events)
        WE->>WE: Transition to next node
        WE->>TE: Execute on_enter actions
        
        alt Node uses RAG
            WE->>RAG: Query knowledge
            RAG-->>WE: Context chunks
        end
        
        WE->>LLM: Generate response
        LLM-->>WE: Response text
        WE->>GR: Validate response
        GR-->>WE: Passed / Corrected
        WE->>TTS: Synthesize response
        TTS-->>LK: Audio stream
        
        WE->>STM: Save updated state
        WE->>EP: publish("workflow.node.entered")
        
        Note over STM: Checkpoint every 5 turns
    end
    
    WE->>WE: End node reached
    WE->>TE: Execute final actions (create lead, etc.)
    WE->>STM: Clear session state
    SM->>EP: publish("call.ended")
    SM->>LK: Close room
```
