# KantaSwara — Event Model & Analytics

> Event schemas, KPI definitions, and orchestration analytics.

---

## Core Events

| Event | Trigger | Key Fields |
|-------|---------|-----------|
| `CallStarted` | Call begins | direction, callerNumber, agentName, attemptNumber |
| `NodeEntered` | Workflow transitions to new node | nodeKey, nodeType, previousNodeKey, transitionReason |
| `NodeExited` | Node completes | nodeKey, exitReason, duration, retryCount, success |
| `IntentDetected` | Speech classified | intent, confidence, utterance, entities, detectionMethod |
| `LeadUpdated` | Lead created/modified | leadId, action, previousStatus, newStatus, newScore |
| `CallEnded` | Call terminates | outcome, duration, turnCount, sentiment, metrics, workflowCompleted |
| `EscalationTriggered` | Human handoff | reason, fromNodeKey, consecutiveFailures |
| `GuardrailTriggered` | Response filtered | ruleId, action (blocked/modified), reason |
| `RAGQueryExecuted` | Knowledge retrieved | query, topChunks, maxScore, cacheHit, latencyMs |

## Event Payload Example (CallEnded)
```json
{
  "eventType": "CallEnded",
  "orgId": "org-uuid", "callId": "call-uuid",
  "eventData": {
    "outcome": "QUALIFIED", "duration": 185, "turnCount": 12,
    "sentiment": "POSITIVE", "sentimentScore": 0.72,
    "nodesVisited": ["greeting","qualify","budget","schedule","farewell"],
    "workflowCompleted": true,
    "metrics": { "avgSttLatency": 280, "avgLlmLatency": 450, "avgTtsLatency": 200, "totalTokensUsed": 3200 }
  }
}
```

## KPI Definitions

| KPI | Formula | Target | Warning | Critical |
|-----|---------|:------:|:-------:|:--------:|
| Call Completion Rate | completed / total × 100 | ≥85% | <75% | <60% |
| Avg Call Duration | SUM(duration) / COUNT(completed) | 60-300s | >300s | >600s |
| Avg Response Latency | AVG(stt+llm+tts+rag) | <1200ms | >1500ms | >2000ms |
| Lead Conversion Rate | converted / total × 100 | ≥15% | <10% | <5% |
| Workflow Success Rate | workflow_completed / total × 100 | ≥70% | <60% | <40% |
| Node Completion Rate | node_exits / node_entries × 100 | ≥90% | <80% | <60% |
| Escalation Rate | escalated / total × 100 | <15% | >25% | >40% |
| Agent Success Rate | positive_outcomes / completed × 100 | ≥40% | <30% | <20% |

## Materialized Views
- `mv_daily_call_stats` — Daily aggregates (refresh every 15min)
- `mv_agent_performance` — Per-agent KPIs (refresh every 30min)
- `mv_workflow_metrics` — Node-level analytics (refresh every 30min)
- `mv_lead_funnel` — Lead status funnel (refresh every 1h)
- `mv_intent_distribution` — Intent frequency + confidence (refresh every 1h)
- `mv_hourly_call_volume` — Hourly volume for trend analysis (refresh every 15min)

## Orchestration Analytics
- **Workflow Funnel:** Track caller progression through nodes; flag drop-offs >10%
- **Node Heatmap:** Duration × Completion × Retries × Error Rate per node
- **Intent Confusion Matrix:** Detected intent vs node context
- **Drop-off Detection:** Entries - Exits per node; root cause via exit_reason analysis
