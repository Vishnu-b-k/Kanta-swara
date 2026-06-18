# Phase 4: Call Orchestrator

---

## 1. Call Orchestrator Overview

The Call Orchestrator manages the complete lifecycle of every call: scheduling, queuing, execution, retry, escalation, and event tracking.

```mermaid
graph TB
    subgraph CallOrchestrator ["Call Orchestrator"]
        CS["Call Scheduler"]
        CQ["Call Queue (BullMQ)"]
        SM["Session Manager"]
        RM["Retry Manager"]
        EM["Escalation Manager"]
        EP["Event Publisher"]
    end

    subgraph External ["External Triggers"]
        API["REST API (manual trigger)"]
        CRON["Cron Scheduler"]
        WEBHOOK["Incoming Webhook (Twilio)"]
        CRM_TRIGGER["CRM Trigger (new lead)"]
    end

    subgraph Workers ["Queue Workers"]
        OW["Outbound Call Worker"]
        RW["Retry Worker"]
        SW["Scheduled Call Worker"]
    end

    API --> CS
    CRON --> CS
    WEBHOOK --> SM
    CRM_TRIGGER --> CS

    CS --> CQ
    CQ --> OW
    OW --> SM
    OW -->|"failed"| RM
    RM -->|"schedule retry"| CQ
    SM -->|"needs escalation"| EM
    EM --> EP
    SM --> EP
    OW --> EP
```

---

## 2. Session Manager

The Session Manager tracks every active call's complete state in Redis.

```typescript
// apps/api/src/modules/call/orchestrator/session-manager.ts

interface CallSession {
  id: string;                    // UUID
  tenantId: string;
  agentId: string;
  workflowId: string;
  
  // Call metadata
  callDirection: 'inbound' | 'outbound';
  callerNumber: string;
  calledNumber: string;
  twilioCallSid: string;
  livekitRoomName: string;
  
  // State
  status: CallStatus;
  startedAt: Date;
  answeredAt: Date | null;
  endedAt: Date | null;
  duration: number;             // seconds
  
  // Voice pipeline
  currentNodeId: string;
  turnCount: number;
  variables: Record<string, any>;
  
  // Tracking
  leadId: string | null;
  outcome: CallOutcome | null;
  sentiment: 'positive' | 'neutral' | 'negative' | null;
  
  // Retry
  attemptNumber: number;
  maxAttempts: number;
  lastAttemptAt: Date | null;
  
  // Recording
  recordingUrl: string | null;
  recordingDuration: number | null;
}

type CallStatus = 
  | 'scheduled'     // In queue, waiting
  | 'initiating'    // Twilio dial in progress
  | 'ringing'       // Phone ringing
  | 'in_progress'   // Active conversation
  | 'on_hold'       // Caller on hold (transfer)
  | 'transferring'  // Being transferred
  | 'completed'     // Successfully ended
  | 'failed'        // Call failed
  | 'no_answer'     // No one picked up
  | 'busy'          // Line busy
  | 'voicemail'     // Went to voicemail
  | 'cancelled';    // Manually cancelled

type CallOutcome =
  | 'qualified'
  | 'not_qualified'
  | 'appointment_booked'
  | 'callback_requested'
  | 'transferred'
  | 'voicemail_left'
  | 'no_outcome';

@Injectable()
export class SessionManager {
  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly eventPublisher: EventPublisher,
  ) {}

  async createSession(params: CreateSessionParams): Promise<CallSession> {
    const session: CallSession = {
      id: generateUUID(),
      tenantId: params.tenantId,
      agentId: params.agentId,
      workflowId: params.workflowId,
      callDirection: params.callDirection,
      callerNumber: params.callerNumber,
      calledNumber: params.calledNumber,
      twilioCallSid: params.twilioCallSid || '',
      livekitRoomName: `call_${params.tenantId}_${generateUUID()}`,
      status: 'initiating',
      startedAt: new Date(),
      answeredAt: null,
      endedAt: null,
      duration: 0,
      currentNodeId: '',
      turnCount: 0,
      variables: {},
      leadId: params.leadId || null,
      outcome: null,
      sentiment: null,
      attemptNumber: params.attemptNumber || 1,
      maxAttempts: params.maxAttempts || 3,
      lastAttemptAt: new Date(),
      recordingUrl: null,
      recordingDuration: null,
    };

    // Store in Redis (primary, real-time)
    await this.redis.setex(
      `session:${session.id}`,
      1800, // 30 min TTL
      JSON.stringify(session),
    );

    // Store in PostgreSQL (durable)
    await this.prisma.callSession.create({ data: session });

    await this.eventPublisher.publish('call.session.created', {
      sessionId: session.id,
      tenantId: session.tenantId,
    });

    return session;
  }

  async getSession(sessionId: string): Promise<CallSession | null> {
    // Try Redis first
    const cached = await this.redis.get(`session:${sessionId}`);
    if (cached) return JSON.parse(cached);

    // Fallback to PostgreSQL
    return this.prisma.callSession.findUnique({ where: { id: sessionId } });
  }

  async updateStatus(sessionId: string, status: CallStatus): Promise<void> {
    const session = await this.getSession(sessionId);
    if (!session) throw new NotFoundException(`Session ${sessionId} not found`);

    session.status = status;

    if (status === 'in_progress' && !session.answeredAt) {
      session.answeredAt = new Date();
    }

    if (['completed', 'failed', 'no_answer', 'busy', 'cancelled'].includes(status)) {
      session.endedAt = new Date();
      session.duration = Math.floor(
        (session.endedAt.getTime() - session.startedAt.getTime()) / 1000,
      );
    }

    await this.redis.setex(`session:${sessionId}`, 1800, JSON.stringify(session));
    await this.prisma.callSession.update({
      where: { id: sessionId },
      data: { status, answeredAt: session.answeredAt, endedAt: session.endedAt, duration: session.duration },
    });

    await this.eventPublisher.publish(`call.status.${status}`, {
      sessionId,
      tenantId: session.tenantId,
      status,
    });
  }

  async endSession(sessionId: string, reason: string): Promise<void> {
    const status: CallStatus = reason === 'completed' ? 'completed' : 'failed';
    await this.updateStatus(sessionId, status);

    // Clean up Redis
    await this.redis.del(`session:${sessionId}`);

    // Persist final state to PostgreSQL
    const session = await this.prisma.callSession.findUnique({ where: { id: sessionId } });
    
    await this.eventPublisher.publish('call.ended', {
      sessionId,
      tenantId: session.tenantId,
      agentId: session.agentId,
      duration: session.duration,
      outcome: session.outcome,
      reason,
    });
  }
}
```

---

## 3. Call Scheduler

```typescript
// apps/api/src/modules/call/orchestrator/call-scheduler.ts

@Injectable()
export class CallScheduler {
  constructor(
    @InjectQueue('outbound-calls') private readonly callQueue: Queue,
    @InjectQueue('scheduled-calls') private readonly scheduledQueue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Schedule an immediate outbound call
   */
  async scheduleImmediate(params: ScheduleCallParams): Promise<string> {
    const jobId = `call_${params.tenantId}_${generateUUID()}`;

    await this.callQueue.add(
      'outbound-call',
      {
        tenantId: params.tenantId,
        agentId: params.agentId,
        workflowId: params.workflowId,
        phoneNumber: params.phoneNumber,
        leadId: params.leadId,
        metadata: params.metadata,
        attemptNumber: 1,
      },
      {
        jobId,
        priority: params.priority || 5, // 1 = highest, 10 = lowest
        attempts: 1, // Retry handled by RetryManager
        removeOnComplete: true,
        removeOnFail: false,
      },
    );

    return jobId;
  }

  /**
   * Schedule a call for a specific time
   */
  async scheduleAt(params: ScheduleCallParams, scheduledAt: Date): Promise<string> {
    const delay = scheduledAt.getTime() - Date.now();
    if (delay < 0) throw new BadRequestException('Scheduled time is in the past');

    const jobId = `scheduled_${params.tenantId}_${generateUUID()}`;

    await this.scheduledQueue.add(
      'scheduled-call',
      {
        ...params,
        scheduledAt: scheduledAt.toISOString(),
      },
      {
        jobId,
        delay,
        removeOnComplete: true,
      },
    );

    // Store in database for visibility
    await this.prisma.scheduledCall.create({
      data: {
        id: jobId,
        tenantId: params.tenantId,
        agentId: params.agentId,
        phoneNumber: params.phoneNumber,
        scheduledAt,
        status: 'pending',
      },
    });

    return jobId;
  }

  /**
   * Schedule a batch of calls (campaign)
   */
  async scheduleBatch(params: BatchCallParams): Promise<BatchResult> {
    const results: BatchResult = { total: 0, scheduled: 0, failed: 0, errors: [] };

    for (const contact of params.contacts) {
      try {
        await this.scheduleImmediate({
          tenantId: params.tenantId,
          agentId: params.agentId,
          workflowId: params.workflowId,
          phoneNumber: contact.phoneNumber,
          leadId: contact.leadId,
          priority: params.priority,
        });
        results.scheduled++;
      } catch (error) {
        results.failed++;
        results.errors.push({ phoneNumber: contact.phoneNumber, error: error.message });
      }
      results.total++;
    }

    return results;
  }

  /**
   * Cancel a scheduled call
   */
  async cancelScheduled(jobId: string): Promise<void> {
    const job = await this.scheduledQueue.getJob(jobId);
    if (job) await job.remove();

    await this.prisma.scheduledCall.update({
      where: { id: jobId },
      data: { status: 'cancelled' },
    });
  }
}
```

---

## 4. Queue Architecture — BullMQ Design

```mermaid
graph TB
    subgraph Queues ["BullMQ Queues"]
        OQ["outbound-calls<br/>Priority Queue<br/>Concurrency: 5"]
        SQ["scheduled-calls<br/>Delayed Queue<br/>Concurrency: 3"]
        RQ["retry-calls<br/>Backoff Queue<br/>Concurrency: 2"]
        EQ["call-events<br/>Event Queue<br/>Concurrency: 10"]
    end

    subgraph Workers ["Workers"]
        OW["OutboundCallWorker"]
        SW["ScheduledCallWorker"]
        RW["RetryCallWorker"]
        EW["EventWorker"]
    end

    subgraph DLQ ["Dead Letter Queues"]
        DLQ1["outbound-calls-dlq"]
        DLQ2["retry-calls-dlq"]
    end

    OQ --> OW
    SQ --> SW
    RQ --> RW
    EQ --> EW

    OW -->|"max attempts exceeded"| DLQ1
    RW -->|"max retries exceeded"| DLQ2
    SW -->|"execute"| OQ
```

### Queue Configuration

```typescript
// apps/api/src/infrastructure/queue/bull.config.ts

export const QUEUE_CONFIGS = {
  'outbound-calls': {
    defaultJobOptions: {
      removeOnComplete: { count: 1000, age: 86400 }, // Keep 1000 or 24h
      removeOnFail: { count: 5000, age: 604800 },    // Keep 5000 or 7 days
    },
    limiter: {
      max: 10,          // Max 10 calls per interval
      duration: 60000,  // Per minute (rate limiting)
    },
    settings: {
      stalledInterval: 30000,    // Check stalled every 30s
      maxStalledCount: 2,        // Max stall retries
    },
  },
  'scheduled-calls': {
    defaultJobOptions: {
      removeOnComplete: true,
    },
  },
  'retry-calls': {
    defaultJobOptions: {
      backoff: {
        type: 'exponential',
        delay: 300000, // 5 min base delay
      },
      attempts: 3,
    },
  },
  'call-events': {
    defaultJobOptions: {
      removeOnComplete: { count: 5000 },
      attempts: 3,
      backoff: { type: 'fixed', delay: 1000 },
    },
  },
};
```

### Outbound Call Worker

```typescript
// apps/api/src/modules/call/queues/call.processor.ts

@Processor('outbound-calls')
export class OutboundCallProcessor {
  constructor(
    private readonly twilioProvider: TwilioProvider,
    private readonly sessionManager: SessionManager,
    private readonly retryManager: RetryManager,
    private readonly eventPublisher: EventPublisher,
  ) {}

  @Process('outbound-call')
  async handleOutboundCall(job: Job<OutboundCallData>): Promise<void> {
    const { tenantId, agentId, workflowId, phoneNumber, leadId, attemptNumber } = job.data;

    try {
      // 1. Load agent configuration
      const agent = await this.loadAgent(tenantId, agentId);
      
      // 2. Initiate call
      const session = await this.twilioProvider.initiateOutboundCall({
        tenantId,
        agentId,
        workflowId,
        fromNumber: agent.phoneNumber,
        toNumber: phoneNumber,
        leadId,
        attemptNumber,
      });

      // 3. Wait for call result (status callback)
      // Twilio will call our webhook with status updates
      
      await this.eventPublisher.publish('call.initiated', {
        sessionId: session.id,
        tenantId,
        agentId,
        phoneNumber,
        attemptNumber,
        jobId: job.id,
      });

    } catch (error) {
      // Check if retry-able
      if (this.isRetryableError(error)) {
        await this.retryManager.scheduleRetry({
          tenantId,
          agentId,
          workflowId,
          phoneNumber,
          leadId,
          attemptNumber,
          error: error.message,
        });
      } else {
        await this.eventPublisher.publish('call.failed', {
          tenantId,
          phoneNumber,
          error: error.message,
          attemptNumber,
          permanent: true,
        });
      }
      throw error; // Let BullMQ mark as failed
    }
  }

  private isRetryableError(error: Error): boolean {
    const retryableCodes = ['busy', 'no_answer', 'network_error', 'timeout'];
    return retryableCodes.some(code => error.message.includes(code));
  }
}
```

---

## 5. Retry Manager

```typescript
// apps/api/src/modules/call/orchestrator/retry-manager.ts

@Injectable()
export class RetryManager {
  constructor(
    @InjectQueue('retry-calls') private readonly retryQueue: Queue,
    private readonly prisma: PrismaService,
    private readonly eventPublisher: EventPublisher,
  ) {}

  /**
   * Schedule a retry based on the retry policy
   */
  async scheduleRetry(params: RetryParams): Promise<void> {
    const nextAttempt = params.attemptNumber + 1;
    const maxAttempts = 3;

    if (nextAttempt > maxAttempts) {
      // Max retries exhausted
      await this.eventPublisher.publish('call.retry.exhausted', {
        tenantId: params.tenantId,
        phoneNumber: params.phoneNumber,
        totalAttempts: params.attemptNumber,
      });

      // Update lead status
      if (params.leadId) {
        await this.prisma.lead.update({
          where: { id: params.leadId },
          data: { status: 'unreachable' },
        });
      }
      return;
    }

    // Calculate delay with exponential backoff
    const delay = this.calculateDelay(nextAttempt, params.error);

    await this.retryQueue.add(
      'retry-call',
      {
        ...params,
        attemptNumber: nextAttempt,
        scheduledRetryAt: new Date(Date.now() + delay).toISOString(),
      },
      {
        delay,
        jobId: `retry_${params.tenantId}_${params.phoneNumber}_${nextAttempt}`,
      },
    );

    await this.eventPublisher.publish('call.retry.scheduled', {
      tenantId: params.tenantId,
      phoneNumber: params.phoneNumber,
      nextAttempt,
      retryAt: new Date(Date.now() + delay).toISOString(),
    });
  }

  /**
   * Calculate retry delay based on attempt and failure reason
   */
  private calculateDelay(attempt: number, error: string): number {
    const baseDelays: Record<string, number> = {
      'no_answer':     5 * 60 * 1000,   // 5 min for no answer
      'busy':          2 * 60 * 1000,   // 2 min for busy
      'network_error': 30 * 1000,       // 30s for network
      'timeout':       60 * 1000,       // 1 min for timeout
      'default':       5 * 60 * 1000,   // 5 min default
    };

    const baseDelay = baseDelays[error] || baseDelays['default'];
    // Exponential backoff: base * 2^(attempt-1)
    return baseDelay * Math.pow(2, attempt - 1);
  }
}
```

---

## 6. Escalation Manager

```typescript
// apps/api/src/modules/call/orchestrator/escalation-manager.ts

@Injectable()
export class EscalationManager {
  constructor(
    private readonly sessionManager: SessionManager,
    private readonly livekitProvider: LiveKitProvider,
    private readonly eventPublisher: EventPublisher,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Transfer call to a human agent
   */
  async transferToHuman(sessionId: string, reason: string): Promise<void> {
    const session = await this.sessionManager.getSession(sessionId);
    
    // 1. Find available human agent
    const humanAgent = await this.findAvailableAgent(session.tenantId);

    if (!humanAgent) {
      // No agents available — queue for callback
      await this.queueForCallback(session, reason);
      return;
    }

    // 2. Update session status
    await this.sessionManager.updateStatus(sessionId, 'transferring');

    // 3. Add human agent to LiveKit room
    const token = await this.livekitProvider.generateParticipantToken(
      session.livekitRoomName,
      `human_${humanAgent.id}`,
    );

    // 4. Notify human agent (WebSocket push to dashboard)
    await this.eventPublisher.publish('call.transfer.initiated', {
      sessionId,
      tenantId: session.tenantId,
      humanAgentId: humanAgent.id,
      livekitToken: token,
      callerNumber: session.callerNumber,
      reason,
      context: {
        variables: session.variables,
        turnCount: session.turnCount,
        currentNode: session.currentNodeId,
      },
    });

    // 5. Mute AI participant (don't remove yet)
    await this.livekitProvider.muteParticipant(
      session.livekitRoomName,
      `ai_agent_${sessionId}`,
    );

    await this.sessionManager.updateStatus(sessionId, 'on_hold');
  }

  /**
   * Queue for callback when no agents are available
   */
  private async queueForCallback(session: CallSession, reason: string): Promise<void> {
    await this.prisma.callbackRequest.create({
      data: {
        tenantId: session.tenantId,
        sessionId: session.id,
        phoneNumber: session.callerNumber,
        reason,
        priority: reason === 'customer_request' ? 'high' : 'normal',
        status: 'pending',
        context: session.variables,
      },
    });

    await this.eventPublisher.publish('call.callback.queued', {
      tenantId: session.tenantId,
      phoneNumber: session.callerNumber,
      reason,
    });
  }

  private async findAvailableAgent(tenantId: string): Promise<HumanAgent | null> {
    return this.prisma.user.findFirst({
      where: {
        tenantId,
        role: 'AGENT',
        status: 'online',
        currentCallCount: { lt: this.prisma.user.fields.maxConcurrentCalls },
      },
      orderBy: { currentCallCount: 'asc' },
    });
  }
}
```

---

## 7. Event System

### Domain Events

```typescript
// apps/api/src/infrastructure/events/events/call.events.ts

// ═══════ CALL LIFECYCLE EVENTS ═══════

export class CallSessionCreatedEvent {
  static readonly type = 'call.session.created';
  constructor(public readonly data: {
    sessionId: string;
    tenantId: string;
    agentId: string;
    direction: 'inbound' | 'outbound';
    phoneNumber: string;
  }) {}
}

export class CallInitiatedEvent {
  static readonly type = 'call.initiated';
  constructor(public readonly data: {
    sessionId: string;
    tenantId: string;
    attemptNumber: number;
  }) {}
}

export class CallAnsweredEvent {
  static readonly type = 'call.answered';
  constructor(public readonly data: {
    sessionId: string;
    tenantId: string;
    ringDuration: number; // seconds
  }) {}
}

export class CallEndedEvent {
  static readonly type = 'call.ended';
  constructor(public readonly data: {
    sessionId: string;
    tenantId: string;
    agentId: string;
    duration: number;
    outcome: CallOutcome;
    reason: string;
  }) {}
}

// ═══════ WORKFLOW EVENTS ═══════

export class NodeEnteredEvent {
  static readonly type = 'workflow.node.entered';
  constructor(public readonly data: {
    sessionId: string;
    nodeId: string;
    nodeType: string;
    previousNodeId: string;
  }) {}
}

export class IntentDetectedEvent {
  static readonly type = 'workflow.intent.detected';
  constructor(public readonly data: {
    sessionId: string;
    intentId: string;
    confidence: number;
    transcript: string;
  }) {}
}

// ═══════ CRM EVENTS ═══════

export class LeadCreatedEvent {
  static readonly type = 'crm.lead.created';
  constructor(public readonly data: {
    tenantId: string;
    leadId: string;
    sessionId: string;
    name: string;
    status: string;
  }) {}
}

export class LeadConvertedEvent {
  static readonly type = 'crm.lead.converted';
  constructor(public readonly data: {
    tenantId: string;
    leadId: string;
    sessionId: string;
    conversionType: string;
  }) {}
}

// ═══════ ESCALATION EVENTS ═══════

export class TransferInitiatedEvent {
  static readonly type = 'call.transfer.initiated';
  constructor(public readonly data: {
    sessionId: string;
    tenantId: string;
    humanAgentId: string;
    reason: string;
  }) {}
}

export class CallbackQueuedEvent {
  static readonly type = 'call.callback.queued';
  constructor(public readonly data: {
    tenantId: string;
    phoneNumber: string;
    reason: string;
  }) {}
}
```

### Event Bus Service

```typescript
// apps/api/src/infrastructure/events/event-bus.service.ts

@Injectable()
export class EventBusService {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Publish a domain event
   * - Emits in-process via EventEmitter2
   * - Publishes to Redis Pub/Sub for cross-service (future)
   * - Persists to event_log table for audit
   */
  async publish(eventType: string, data: any): Promise<void> {
    const event = {
      id: generateUUID(),
      type: eventType,
      data,
      timestamp: new Date().toISOString(),
      tenantId: data.tenantId,
    };

    // 1. In-process emit
    this.eventEmitter.emit(eventType, event);

    // 2. Redis Pub/Sub (for WebSocket notifications, future microservices)
    await this.redis.publish(`events:${eventType}`, JSON.stringify(event));

    // 3. Persist to event log
    await this.prisma.eventLog.create({
      data: {
        id: event.id,
        type: eventType,
        tenantId: data.tenantId,
        payload: data,
        createdAt: new Date(),
      },
    });
  }
}
```

---

## 8. Redis State Design

### Key Schema

```
┌──────────────────────────────────────────────────────────────┐
│                   REDIS KEY DESIGN                           │
├──────────────────────────────────────┬───────────┬───────────┤
│ Key Pattern                          │ Type      │ TTL       │
├──────────────────────────────────────┼───────────┼───────────┤
│ session:{sessionId}                  │ Hash      │ 30 min    │
│   → status, tenantId, agentId, etc.  │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ session:{sessionId}:workflow         │ Hash      │ 30 min    │
│   → currentNodeId, variables, etc.   │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ session:{sessionId}:history          │ List      │ 30 min    │
│   → Last 20 conversation turns       │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ tenant:{tenantId}:active_calls       │ Set       │ None      │
│   → Set of active session IDs        │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ tenant:{tenantId}:call_count         │ Counter   │ None      │
│   → Number of concurrent calls       │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ agent:{agentId}:config               │ String    │ 1 hour    │
│   → Cached agent configuration       │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ workflow:{workflowId}:def            │ String    │ 1 hour    │
│   → Cached workflow definition       │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ rate:{tenantId}:calls                │ Counter   │ 1 min     │
│   → Rate limiter for outbound calls  │           │           │
├──────────────────────────────────────┼───────────┼───────────┤
│ lock:call:{phoneNumber}              │ String    │ 5 min     │
│   → Prevent duplicate calls to same  │           │           │
│     number                           │           │           │
└──────────────────────────────────────┴───────────┴───────────┘
```

### Redis Memory Estimation

| Data | Per Session | Concurrent Sessions | Total |
|------|-------------|-------------------|-------|
| Session state | ~2 KB | 50 | 100 KB |
| Workflow state | ~5 KB | 50 | 250 KB |
| History (20 turns) | ~10 KB | 50 | 500 KB |
| Agent configs | ~1 KB | 20 agents | 20 KB |
| Workflow defs | ~5 KB | 20 workflows | 100 KB |
| **Total** | | | **~1 MB** |

Redis memory usage is negligible for the MCA project scale.

---

## 9. Call Queue Flow Diagram

```mermaid
graph LR
    subgraph Input ["Job Sources"]
        A["API: /calls/initiate"]
        B["Scheduler: Cron Job"]
        C["CRM: New Lead Trigger"]
        D["Retry: Failed Call"]
    end

    subgraph Queue ["BullMQ"]
        Q1["outbound-calls"]
        Q2["scheduled-calls"]
        Q3["retry-calls"]
    end

    subgraph Processing ["Workers"]
        W["Call Worker<br/>Concurrency: 5"]
    end

    subgraph Outcomes ["Results"]
        S["✅ Completed"]
        R["🔄 Retry"]
        F["❌ Failed (DLQ)"]
    end

    A --> Q1
    B --> Q2
    C --> Q1
    D --> Q3
    Q2 -->|"when delay expires"| Q1
    Q3 -->|"when backoff expires"| Q1
    Q1 --> W
    W --> S
    W --> R
    W --> F
    R --> Q3
```
