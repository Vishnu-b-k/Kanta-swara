# KantaSwara — Workflow Engine Specification

> Finite State Machine design for controlling voice agent conversations.

---

## 1. Overview

The Workflow Engine is the **core orchestrator** of KantaSwara. It replaces free-form LLM conversations with **structured, predictable dialogue flows** controlled by a node-based state machine.

### Key Principle
> "The Workflow Engine decides WHAT to say and WHEN. The LLM decides HOW to say it."

---

## 2. Node Types

| Node Type | Purpose | LLM Used? | Data Collection? |
|-----------|---------|:---------:|:----------------:|
| **GREETING** | Welcome the caller | ✅ Personalize | ❌ |
| **QUESTION** | Ask a specific question | ✅ Rephrase | ✅ Extract answer |
| **RESPONSE** | Provide information | ✅ Generate | ❌ |
| **CONDITION** | Branch based on variables | ❌ | ❌ |
| **ACTION** | Execute backend action | ❌ | ❌ |
| **TRANSFER** | Hand off to human | ❌ | ❌ |
| **COLLECT** | Gather structured data | ✅ Parse | ✅ Validate + store |
| **CONFIRM** | Verify collected data | ✅ Summarize | ❌ |
| **SCHEDULE** | Book appointment | ✅ Availability | ✅ Date/time |
| **FAREWELL** | End conversation | ✅ Personalize | ❌ |
| **FALLBACK** | Handle unrecognized input | ✅ Redirect | ❌ |
| **HOLD** | Play hold music/message | ❌ | ❌ |

---

## 3. Node Configuration Schema

```typescript
interface WorkflowNode {
  nodeKey: string;           // Unique key: "greeting", "qualify_budget"
  type: NodeType;
  name: string;              // Human-readable: "Budget Qualification"
  
  config: {
    // Prompt template for LLM
    promptTemplate: string;  // "Ask the caller about their budget for {{interest}}"
    
    // Expected intents at this node
    expectedIntents: string[];
    
    // Data to collect (for QUESTION/COLLECT nodes)
    collectFields?: {
      fieldName: string;     // "budget"
      type: "string" | "number" | "date" | "email" | "phone" | "boolean";
      required: boolean;
      validation?: string;   // Regex or custom validator
      extractionPrompt?: string; // LLM prompt to extract from speech
    }[];
    
    // RAG context
    ragEnabled: boolean;
    ragQuery?: string;       // Custom RAG query (or use utterance)
    ragTopK?: number;        // Number of chunks to retrieve (default: 5)
    
    // Response constraints
    maxResponseLength?: number;  // Characters
    responseStyle?: string;      // "formal", "casual", "empathetic"
  };
  
  // Transition rules (ordered by priority)
  transitions: {
    intent: string;          // "book_appointment", "ask_pricing", "*" (default)
    condition?: string;      // "variables.budget > 10000"
    targetNodeKey: string;   // Node to transition to
    priority: number;        // Higher = checked first
  }[];
  
  // Retry configuration
  retryConfig: {
    maxRetries: number;      // Default: 2
    retryPrompt: string;     // "I didn't quite catch that..."
    onExhausted: "fallback" | "escalation" | "next_node";
  };
  
  // Node flags
  isEntryPoint: boolean;
  isExitPoint: boolean;
}
```

---

## 4. Execution Flow

```mermaid
stateDiagram-v2
    [*] --> EntryNode: Call Connected
    
    state EntryNode {
        [*] --> ExecutePrompt
        ExecutePrompt --> WaitForSpeech
        WaitForSpeech --> DetectIntent
        DetectIntent --> EvaluateTransitions
    }
    
    EvaluateTransitions --> MatchedNode: Intent Matched
    EvaluateTransitions --> RetryNode: No Match (retry < max)
    EvaluateTransitions --> FallbackNode: No Match (retries exhausted)
    
    RetryNode --> WaitForSpeech: Retry Prompt
    
    MatchedNode --> [*]: Is Exit Point
    MatchedNode --> NextNode: Has More Nodes
    
    FallbackNode --> EscalationNode: Still No Match
    EscalationNode --> [*]: Transfer to Human
```

### Step-by-Step Execution

```
1. ENTER NODE
   ├── Load node config from workflow definition
   ├── Build LLM prompt: system_prompt + node_prompt + variables + RAG_context
   ├── Generate response via LLM
   ├── Validate via Guardrails
   ├── Synthesize via TTS
   └── Emit NodeEntered event

2. WAIT FOR RESPONSE
   ├── Stream audio to Deepgram STT
   ├── Receive transcription
   └── Start intent detection

3. PROCESS INTENT
   ├── Query ChromaDB intent collection
   ├── Match against node's expectedIntents
   ├── Extract entities if COLLECT/QUESTION node
   └── Update session variables

4. EVALUATE TRANSITIONS
   ├── Check transitions in priority order
   ├── Evaluate conditions against variables
   ├── Select target node
   └── Emit IntentDetected event

5. TRANSITION
   ├── Emit NodeExited event (duration, retryCount)
   ├── Checkpoint session state to Redis
   ├── Load next node
   └── Go to step 1

6. EXIT
   ├── Emit CallEnded event with metrics
   ├── Save transcript to PostgreSQL
   ├── Create/update lead
   └── Trigger webhook delivery
```

---

## 5. Variable System

```typescript
interface SessionVariables {
  // System variables (auto-populated)
  _callerNumber: string;
  _calledNumber: string;
  _direction: "inbound" | "outbound";
  _agentName: string;
  _currentTime: string;
  _turnCount: number;
  _sentiment: string;
  
  // Collected variables (from QUESTION/COLLECT nodes)
  customer_name?: string;
  email?: string;
  budget?: string;
  interest?: string;
  preferred_date?: string;
  
  // Custom variables (set by ACTION nodes)
  [key: string]: any;
}
```

### Variable Interpolation

Prompt templates support Handlebars-style interpolation:

```
"Hello {{customer_name}}, thank you for your interest in {{interest}}.
Based on your budget of {{budget}}, I'd recommend our {{_recommended_plan}} plan."
```

---

## 6. Intent Detection Pipeline

```
User Speech → STT → Text
                     ↓
              ┌──────┴──────┐
              │  ChromaDB    │ → Vector similarity (top 5)
              │  intent_     │
              │  collection  │
              └──────┬──────┘
                     ↓
              ┌──────┴──────┐
              │  Confidence  │ → If > threshold (0.7): USE
              │  Check       │ → If 0.4-0.7: LLM confirmation
              └──────┬──────┘ → If < 0.4: FALLBACK
                     ↓
              ┌──────┴──────┐
              │  Entity      │ → Extract structured data
              │  Extraction  │    via LLM
              └──────┬──────┘
                     ↓
                Return: { intent, confidence, entities }
```

---

## 7. Guardrails

```typescript
interface GuardrailConfig {
  // Topic boundaries
  allowedTopics: string[];
  blockedTopics: string[];
  
  // Response constraints  
  maxResponseLength: number;  // Characters
  mustIncludeKeywords?: string[];
  mustNotInclude?: string[];
  
  // Safety
  blockPIILeakage: boolean;    // Prevent system prompt data in response
  blockCompetitorMentions: boolean;
  requirePoliteness: boolean;
  
  // Canary token
  canaryToken: string;         // Alert if this appears in response
}
```

### Guardrail Execution
```
LLM Response
    ↓
1. Length check (reject if > maxResponseLength)
2. Blocked content check (regex + keyword)
3. Topic relevance check (cosine similarity with allowed topics)
4. PII leakage check (detect phone, email, SSN patterns)
5. Canary token check (detect system prompt leakage)
    ↓
Pass → TTS
Fail → Use fallback response + emit GuardrailTriggered event
```

---

## 8. Example Workflow: Lead Qualification

```mermaid
graph TD
    A[GREETING<br/>"Hello! Welcome to Acme Corp"] --> B[QUESTION<br/>"What brings you to us today?"]
    B -->|intent: ask_pricing| C[RESPONSE<br/>Pricing Information from RAG]
    B -->|intent: book_demo| D[COLLECT<br/>Collect Name + Email]
    B -->|intent: general_inquiry| E[RESPONSE<br/>General FAQ from RAG]
    B -->|no_match| F[FALLBACK<br/>"Could you tell me more?"]
    F --> B
    C --> G[QUESTION<br/>"What's your approximate budget?"]
    D --> G
    E --> G
    G -->|budget_high| H[SCHEDULE<br/>Book Demo Appointment]
    G -->|budget_low| I[RESPONSE<br/>Starter Plan Info]
    G -->|no_answer| J[FAREWELL<br/>"No worries, I'll send info"]
    H --> K[CONFIRM<br/>"Let me confirm your booking"]
    K --> L[FAREWELL<br/>"Thank you! See you then"]
    I --> L
```
