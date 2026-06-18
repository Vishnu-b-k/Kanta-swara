# Phase 2: Workflow Engine

---

## 1. Core Concept

The Workflow Engine is a **deterministic state machine executor**. It receives a workflow definition (JSON) from the Agent Builder and executes it node-by-node during a call.

**The LLM does NOT control conversation flow. The Workflow Engine does.**

```
Agent Builder (Frontend)
        │
        ▼
  Workflow JSON ──→ Validation ──→ Storage (PostgreSQL)
                                        │
                                        ▼
                               Runtime Execution
                               (State Machine)
                                        │
                                        ▼
                            Node → Intent Match → Transition
```

---

## 2. Workflow Schema Design

### Node Types

| Type | Purpose | Example |
|------|---------|---------|
| `greeting` | Opening node, plays greeting | "Hello! This is Sarah from Acme Corp." |
| `question` | Asks a question, expects response | "Can I know your name?" |
| `information` | Delivers information, no response expected | "Your appointment is confirmed for..." |
| `action` | Executes a tool/API call | Create lead, book appointment |
| `condition` | Evaluates a condition and branches | If lead.score > 50, go to offer node |
| `transfer` | Transfers to human agent | Escalate to supervisor |
| `end` | Terminates the call | "Thank you, goodbye!" |
| `sub_workflow` | Executes another workflow | Run "appointment_booking" sub-flow |
| `wait` | Waits for external event | Wait for CRM webhook response |
| `collect` | Collects structured data | Collect name, email, phone in sequence |

### Transition Types

| Type | Trigger | Example |
|------|---------|---------|
| `intent` | Detected intent matches | User says "yes" → `intent:affirmative` |
| `condition` | Variable condition is true | `{{lead.score}} > 50` |
| `timeout` | No response within N seconds | 10 seconds silence → reprompt |
| `fallback` | No intent matches | Default → reprompt or transfer |
| `error` | Action fails | API error → error handling node |
| `always` | Unconditional | After action → next node |

---

## 3. Complete Workflow JSON Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "KantaSwara Workflow Definition",
  "type": "object",
  "required": ["id", "name", "version", "startNodeId", "nodes", "transitions"],
  "properties": {
    "id": {
      "type": "string",
      "format": "uuid",
      "description": "Unique workflow identifier"
    },
    "name": {
      "type": "string",
      "minLength": 1,
      "maxLength": 100
    },
    "description": {
      "type": "string",
      "maxLength": 500
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "startNodeId": {
      "type": "string",
      "description": "ID of the first node to execute"
    },
    "variables": {
      "type": "object",
      "description": "Workflow-level variable definitions with defaults",
      "additionalProperties": {
        "type": "object",
        "properties": {
          "type": { "enum": ["string", "number", "boolean", "array", "object"] },
          "default": {},
          "required": { "type": "boolean" },
          "description": { "type": "string" }
        },
        "required": ["type"]
      }
    },
    "globalSettings": {
      "type": "object",
      "properties": {
        "maxTurns": { "type": "integer", "default": 50 },
        "maxDurationSeconds": { "type": "integer", "default": 300 },
        "silenceTimeoutSeconds": { "type": "integer", "default": 10 },
        "globalFallbackNodeId": { "type": "string" },
        "globalErrorNodeId": { "type": "string" },
        "language": { "type": "string", "default": "en-US" }
      }
    },
    "intents": {
      "type": "array",
      "description": "Global intent definitions reusable across nodes",
      "items": {
        "type": "object",
        "required": ["id", "name", "examples"],
        "properties": {
          "id": { "type": "string" },
          "name": { "type": "string" },
          "description": { "type": "string" },
          "examples": {
            "type": "array",
            "items": { "type": "string" },
            "minItems": 3
          },
          "entities": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "name": { "type": "string" },
                "type": { "enum": ["string", "number", "date", "time", "email", "phone", "custom"] },
                "required": { "type": "boolean" }
              }
            }
          }
        }
      }
    },
    "nodes": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "type", "name"],
        "properties": {
          "id": {
            "type": "string",
            "description": "Unique node identifier"
          },
          "type": {
            "enum": [
              "greeting", "question", "information", "action",
              "condition", "transfer", "end", "sub_workflow",
              "wait", "collect"
            ]
          },
          "name": {
            "type": "string",
            "description": "Human-readable node name for the builder UI"
          },
          "prompt": {
            "type": "object",
            "description": "What the agent says at this node",
            "properties": {
              "text": {
                "type": "string",
                "description": "Template with {{variable}} interpolation"
              },
              "llmInstruction": {
                "type": "string",
                "description": "Instruction for LLM to generate natural response"
              },
              "useRag": {
                "type": "boolean",
                "default": false,
                "description": "Whether to augment with RAG context"
              },
              "ragQuery": {
                "type": "string",
                "description": "Custom RAG query template"
              },
              "tone": {
                "enum": ["professional", "friendly", "empathetic", "urgent"],
                "default": "professional"
              }
            }
          },
          "expectedIntents": {
            "type": "array",
            "description": "Intent IDs this node expects",
            "items": { "type": "string" }
          },
          "actions": {
            "type": "array",
            "description": "Actions to execute at this node",
            "items": {
              "type": "object",
              "required": ["type"],
              "properties": {
                "type": {
                  "enum": [
                    "set_variable", "create_lead", "update_lead",
                    "book_appointment", "send_webhook", "send_sms",
                    "log_event", "transfer_call", "end_call"
                  ]
                },
                "trigger": {
                  "enum": ["on_enter", "on_exit", "on_intent", "on_condition"],
                  "default": "on_enter"
                },
                "config": {
                  "type": "object",
                  "description": "Action-specific configuration"
                },
                "onError": {
                  "enum": ["ignore", "retry", "goto_error_node"],
                  "default": "ignore"
                }
              }
            }
          },
          "validation": {
            "type": "object",
            "description": "Response validation rules",
            "properties": {
              "required": { "type": "boolean" },
              "pattern": { "type": "string" },
              "minLength": { "type": "integer" },
              "maxLength": { "type": "integer" },
              "allowedValues": { "type": "array", "items": { "type": "string" } },
              "retryPrompt": { "type": "string" },
              "maxRetries": { "type": "integer", "default": 3 }
              }
          },
          "guardrails": {
            "type": "object",
            "description": "Node-level guardrail overrides",
            "properties": {
              "forbiddenTopics": { "type": "array", "items": { "type": "string" } },
              "mustInclude": { "type": "array", "items": { "type": "string" } },
              "maxResponseLength": { "type": "integer" },
              "requireFactCheck": { "type": "boolean" }
            }
          },
          "metadata": {
            "type": "object",
            "description": "UI metadata (position, color, notes)",
            "properties": {
              "position": {
                "type": "object",
                "properties": {
                  "x": { "type": "number" },
                  "y": { "type": "number" }
                }
              },
              "color": { "type": "string" },
              "notes": { "type": "string" }
            }
          }
        }
      }
    },
    "transitions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "from", "to", "type"],
        "properties": {
          "id": { "type": "string" },
          "from": { "type": "string", "description": "Source node ID" },
          "to": { "type": "string", "description": "Target node ID" },
          "type": {
            "enum": ["intent", "condition", "timeout", "fallback", "error", "always"]
          },
          "intentId": {
            "type": "string",
            "description": "Required when type is 'intent'"
          },
          "condition": {
            "type": "object",
            "description": "Required when type is 'condition'",
            "properties": {
              "field": { "type": "string" },
              "operator": {
                "enum": ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "not_contains", "exists", "not_exists", "in", "not_in"]
              },
              "value": {},
              "logic": { "enum": ["and", "or"] },
              "conditions": {
                "type": "array",
                "description": "Nested conditions for complex logic"
              }
            }
          },
          "timeoutSeconds": {
            "type": "integer",
            "description": "Required when type is 'timeout'"
          },
          "priority": {
            "type": "integer",
            "default": 0,
            "description": "Higher priority transitions are evaluated first"
          },
          "metadata": {
            "type": "object",
            "properties": {
              "label": { "type": "string" },
              "color": { "type": "string" }
            }
          }
        }
      }
    },
    "fallbacks": {
      "type": "object",
      "description": "Global fallback configuration",
      "properties": {
        "maxConsecutiveFallbacks": { "type": "integer", "default": 3 },
        "fallbackPrompt": { "type": "string" },
        "escalationNodeId": { "type": "string" }
      }
    }
  }
}
```

---

## 4. Example Workflow: Lead Qualification

```json
{
  "id": "wf_lead_qualification_v1",
  "name": "Lead Qualification",
  "description": "Qualifies inbound leads by collecting name, interest, budget, and timeline",
  "version": 1,
  "startNodeId": "node_greeting",
  "variables": {
    "lead_name": { "type": "string", "required": true },
    "lead_interest": { "type": "string", "required": true },
    "lead_budget": { "type": "string", "required": false },
    "lead_timeline": { "type": "string", "required": false },
    "lead_score": { "type": "number", "default": 0 },
    "qualification_status": { "type": "string", "default": "pending" }
  },
  "globalSettings": {
    "maxTurns": 30,
    "maxDurationSeconds": 180,
    "silenceTimeoutSeconds": 8,
    "globalFallbackNodeId": "node_fallback",
    "globalErrorNodeId": "node_error",
    "language": "en-US"
  },
  "intents": [
    {
      "id": "intent_affirmative",
      "name": "Affirmative",
      "examples": ["yes", "yeah", "sure", "absolutely", "of course", "yep", "yes please"]
    },
    {
      "id": "intent_negative",
      "name": "Negative",
      "examples": ["no", "nope", "not interested", "no thanks", "not really"]
    },
    {
      "id": "intent_provide_name",
      "name": "Provide Name",
      "examples": ["my name is John", "I'm Sarah", "this is Mike", "call me David"],
      "entities": [{ "name": "person_name", "type": "string", "required": true }]
    },
    {
      "id": "intent_ask_pricing",
      "name": "Ask Pricing",
      "examples": ["how much does it cost", "what's the price", "pricing", "what are your rates"]
    },
    {
      "id": "intent_speak_human",
      "name": "Request Human",
      "examples": ["speak to a person", "transfer me", "human agent", "talk to someone real"]
    }
  ],
  "nodes": [
    {
      "id": "node_greeting",
      "type": "greeting",
      "name": "Welcome Greeting",
      "prompt": {
        "text": "Hello! This is Sarah from Acme Solutions. Thank you for your interest. May I know your name?",
        "tone": "friendly"
      },
      "expectedIntents": ["intent_provide_name", "intent_speak_human"],
      "actions": [
        {
          "type": "log_event",
          "trigger": "on_enter",
          "config": { "event": "call_started" }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 100 }, "color": "#4CAF50" }
    },
    {
      "id": "node_ask_interest",
      "type": "question",
      "name": "Ask Interest",
      "prompt": {
        "text": "Great to meet you, {{lead_name}}! What product or service are you interested in?",
        "tone": "friendly"
      },
      "expectedIntents": ["intent_ask_pricing", "intent_speak_human"],
      "actions": [
        {
          "type": "set_variable",
          "trigger": "on_intent",
          "config": { "variable": "lead_interest", "source": "user_response" }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 250 }, "color": "#2196F3" }
    },
    {
      "id": "node_ask_budget",
      "type": "question",
      "name": "Ask Budget",
      "prompt": {
        "text": "That's great! Do you have a budget range in mind for this?",
        "llmInstruction": "Ask about budget naturally. If they seem hesitant, reassure them it's just to provide accurate information.",
        "tone": "professional"
      },
      "expectedIntents": ["intent_negative", "intent_speak_human"],
      "actions": [
        {
          "type": "set_variable",
          "trigger": "on_intent",
          "config": { "variable": "lead_budget", "source": "user_response" }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 400 }, "color": "#2196F3" }
    },
    {
      "id": "node_ask_timeline",
      "type": "question",
      "name": "Ask Timeline",
      "prompt": {
        "text": "When are you looking to get started?",
        "tone": "professional"
      },
      "expectedIntents": ["intent_speak_human"],
      "actions": [
        {
          "type": "set_variable",
          "trigger": "on_intent",
          "config": { "variable": "lead_timeline", "source": "user_response" }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 550 }, "color": "#2196F3" }
    },
    {
      "id": "node_qualify",
      "type": "condition",
      "name": "Qualify Lead",
      "actions": [
        {
          "type": "set_variable",
          "trigger": "on_enter",
          "config": {
            "variable": "lead_score",
            "expression": "calculateLeadScore(lead_name, lead_interest, lead_budget, lead_timeline)"
          }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 700 }, "color": "#FF9800" }
    },
    {
      "id": "node_qualified",
      "type": "information",
      "name": "Qualified Response",
      "prompt": {
        "text": "Wonderful, {{lead_name}}! Based on your interest in {{lead_interest}}, I'd love to set up a detailed consultation with our specialist. You'll receive a confirmation email shortly.",
        "tone": "friendly"
      },
      "actions": [
        {
          "type": "create_lead",
          "trigger": "on_enter",
          "config": {
            "name": "{{lead_name}}",
            "interest": "{{lead_interest}}",
            "budget": "{{lead_budget}}",
            "timeline": "{{lead_timeline}}",
            "score": "{{lead_score}}",
            "status": "qualified"
          }
        },
        {
          "type": "set_variable",
          "trigger": "on_enter",
          "config": { "variable": "qualification_status", "value": "qualified" }
        }
      ],
      "metadata": { "position": { "x": -100, "y": 850 }, "color": "#4CAF50" }
    },
    {
      "id": "node_not_qualified",
      "type": "information",
      "name": "Not Qualified Response",
      "prompt": {
        "text": "Thank you for your time, {{lead_name}}. I'll send you some information about our services that might be helpful. Feel free to call us anytime!",
        "tone": "friendly"
      },
      "actions": [
        {
          "type": "create_lead",
          "trigger": "on_enter",
          "config": {
            "name": "{{lead_name}}",
            "interest": "{{lead_interest}}",
            "score": "{{lead_score}}",
            "status": "nurture"
          }
        }
      ],
      "metadata": { "position": { "x": 300, "y": 850 }, "color": "#F44336" }
    },
    {
      "id": "node_goodbye",
      "type": "end",
      "name": "Goodbye",
      "prompt": {
        "text": "Thank you for calling Acme Solutions, {{lead_name}}. Have a wonderful day!",
        "tone": "friendly"
      },
      "actions": [
        {
          "type": "log_event",
          "trigger": "on_enter",
          "config": { "event": "call_completed", "data": { "status": "{{qualification_status}}" } }
        }
      ],
      "metadata": { "position": { "x": 100, "y": 1000 }, "color": "#9E9E9E" }
    },
    {
      "id": "node_transfer",
      "type": "transfer",
      "name": "Transfer to Human",
      "prompt": {
        "text": "Of course! Let me connect you with one of our team members right away. Please hold for a moment.",
        "tone": "professional"
      },
      "actions": [
        {
          "type": "transfer_call",
          "trigger": "on_enter",
          "config": { "targetQueue": "sales_queue", "priority": "high" }
        }
      ],
      "metadata": { "position": { "x": 400, "y": 400 }, "color": "#9C27B0" }
    },
    {
      "id": "node_fallback",
      "type": "information",
      "name": "Fallback Handler",
      "prompt": {
        "text": "I'm sorry, I didn't quite catch that. Could you please repeat?",
        "llmInstruction": "Rephrase the last question in a simpler way. Be patient and understanding.",
        "tone": "empathetic"
      },
      "metadata": { "position": { "x": 400, "y": 100 }, "color": "#FF5722" }
    },
    {
      "id": "node_error",
      "type": "information",
      "name": "Error Handler",
      "prompt": {
        "text": "I apologize, but I'm experiencing a technical difficulty. Let me transfer you to a team member who can help.",
        "tone": "empathetic"
      },
      "metadata": { "position": { "x": 400, "y": 250 }, "color": "#F44336" }
    }
  ],
  "transitions": [
    {
      "id": "t1",
      "from": "node_greeting",
      "to": "node_ask_interest",
      "type": "intent",
      "intentId": "intent_provide_name",
      "priority": 1
    },
    {
      "id": "t1b",
      "from": "node_greeting",
      "to": "node_transfer",
      "type": "intent",
      "intentId": "intent_speak_human",
      "priority": 2
    },
    {
      "id": "t1c",
      "from": "node_greeting",
      "to": "node_greeting",
      "type": "timeout",
      "timeoutSeconds": 10,
      "priority": 0
    },
    {
      "id": "t2",
      "from": "node_ask_interest",
      "to": "node_ask_budget",
      "type": "always",
      "priority": 0
    },
    {
      "id": "t2b",
      "from": "node_ask_interest",
      "to": "node_transfer",
      "type": "intent",
      "intentId": "intent_speak_human",
      "priority": 2
    },
    {
      "id": "t3",
      "from": "node_ask_budget",
      "to": "node_ask_timeline",
      "type": "always",
      "priority": 0
    },
    {
      "id": "t4",
      "from": "node_ask_timeline",
      "to": "node_qualify",
      "type": "always",
      "priority": 0
    },
    {
      "id": "t5a",
      "from": "node_qualify",
      "to": "node_qualified",
      "type": "condition",
      "condition": { "field": "lead_score", "operator": "gte", "value": 50 },
      "priority": 1
    },
    {
      "id": "t5b",
      "from": "node_qualify",
      "to": "node_not_qualified",
      "type": "condition",
      "condition": { "field": "lead_score", "operator": "lt", "value": 50 },
      "priority": 0
    },
    {
      "id": "t6",
      "from": "node_qualified",
      "to": "node_goodbye",
      "type": "always"
    },
    {
      "id": "t7",
      "from": "node_not_qualified",
      "to": "node_goodbye",
      "type": "always"
    },
    {
      "id": "t_error",
      "from": "node_error",
      "to": "node_transfer",
      "type": "always"
    }
  ],
  "fallbacks": {
    "maxConsecutiveFallbacks": 3,
    "fallbackPrompt": "I'm having trouble understanding. Let me transfer you to someone who can help.",
    "escalationNodeId": "node_transfer"
  }
}
```

---

## 5. Workflow Runtime — State Machine Execution

```mermaid
stateDiagram-v2
    [*] --> Loading: Start Call
    Loading --> Executing: Workflow Loaded

    state Executing {
        [*] --> EnterNode
        EnterNode --> ExecuteOnEnterActions: Run on_enter actions
        ExecuteOnEnterActions --> GeneratePrompt: Build & speak prompt
        GeneratePrompt --> WaitForInput: STT listening

        WaitForInput --> ProcessInput: User speaks
        WaitForInput --> HandleTimeout: Silence timeout
        
        ProcessInput --> DetectIntent: Run intent detection
        DetectIntent --> EvaluateTransitions: Match transitions
        
        EvaluateTransitions --> ExecuteOnExitActions: Transition found
        EvaluateTransitions --> HandleFallback: No match
        
        ExecuteOnExitActions --> EnterNode: Move to next node
        HandleFallback --> IncrementFallbackCounter
        IncrementFallbackCounter --> GeneratePrompt: Retry < max
        IncrementFallbackCounter --> Escalation: Retry >= max
        
        HandleTimeout --> GeneratePrompt: Reprompt
    }

    Executing --> Completed: End node reached
    Executing --> Transferred: Transfer node
    Executing --> Error: Unrecoverable error
    
    Completed --> [*]
    Transferred --> [*]
    Error --> [*]
```

---

## 6. Runtime Execution Engine

### WorkflowExecutor Class

```typescript
// apps/api/src/modules/workflow/engine/workflow-executor.ts

interface WorkflowState {
  sessionId: string;
  tenantId: string;
  workflowId: string;
  currentNodeId: string;
  previousNodeId: string | null;
  variables: Record<string, any>;
  turnCount: number;
  fallbackCount: number;
  startedAt: Date;
  history: NodeVisit[];
}

interface NodeVisit {
  nodeId: string;
  enteredAt: Date;
  exitedAt: Date | null;
  intent: string | null;
  userInput: string | null;
  agentResponse: string | null;
  transitionId: string | null;
}

class WorkflowExecutor {
  constructor(
    private readonly stateManager: StateManager,
    private readonly nodeProcessor: NodeProcessor,
    private readonly transitionEvaluator: TransitionEvaluator,
    private readonly variableResolver: VariableResolver,
    private readonly intentDetector: IntentDetector,
    private readonly ragService: RAGService,
    private readonly llmService: LLMService,
    private readonly guardrailsService: GuardrailsService,
    private readonly toolExecutor: ToolExecutor,
    private readonly eventPublisher: EventPublisher,
  ) {}

  /**
   * Initialize a new workflow session
   */
  async initSession(
    sessionId: string,
    tenantId: string,
    workflowId: string,
    workflow: WorkflowDefinition,
  ): Promise<WorkflowState> {
    const state: WorkflowState = {
      sessionId,
      tenantId,
      workflowId,
      currentNodeId: workflow.startNodeId,
      previousNodeId: null,
      variables: this.initializeVariables(workflow.variables),
      turnCount: 0,
      fallbackCount: 0,
      startedAt: new Date(),
      history: [],
    };

    await this.stateManager.save(sessionId, state);
    await this.eventPublisher.publish('workflow.session.started', { sessionId, tenantId });
    
    return state;
  }

  /**
   * Process a conversation turn
   * Called each time the user speaks
   */
  async processTurn(
    sessionId: string,
    userInput: string,
    workflow: WorkflowDefinition,
  ): Promise<TurnResult> {
    // 1. Load current state
    const state = await this.stateManager.load(sessionId);
    const currentNode = this.getNode(workflow, state.currentNodeId);

    // 2. Detect intent from user input
    const intentResult = await this.intentDetector.detect(
      userInput,
      currentNode.expectedIntents,
      workflow.intents,
    );

    // 3. Extract entities and set variables
    if (intentResult.entities) {
      for (const [key, value] of Object.entries(intentResult.entities)) {
        state.variables[key] = value;
      }
    }

    // 4. Execute on_intent actions
    await this.executeActions(currentNode.actions, 'on_intent', state);

    // 5. Evaluate transitions
    const transition = await this.transitionEvaluator.evaluate(
      workflow.transitions.filter(t => t.from === state.currentNodeId),
      intentResult,
      state.variables,
    );

    if (!transition) {
      // No matching transition → fallback
      return this.handleFallback(state, currentNode, workflow);
    }

    // 6. Execute on_exit actions
    await this.executeActions(currentNode.actions, 'on_exit', state);

    // 7. Transition to next node
    state.previousNodeId = state.currentNodeId;
    state.currentNodeId = transition.to;
    state.fallbackCount = 0;
    state.turnCount++;

    // 8. Record history
    state.history.push({
      nodeId: state.previousNodeId,
      enteredAt: new Date(),
      exitedAt: new Date(),
      intent: intentResult.intentId,
      userInput,
      agentResponse: null,
      transitionId: transition.id,
    });

    // 9. Process new node
    const nextNode = this.getNode(workflow, state.currentNodeId);
    const response = await this.processNode(nextNode, state, workflow);

    // 10. Save state
    await this.stateManager.save(sessionId, state);

    // 11. Publish event
    await this.eventPublisher.publish('workflow.node.entered', {
      sessionId,
      nodeId: state.currentNodeId,
      previousNodeId: state.previousNodeId,
    });

    return {
      response: response.text,
      audioConfig: response.audioConfig,
      nodeType: nextNode.type,
      isTerminal: nextNode.type === 'end',
      isTransfer: nextNode.type === 'transfer',
      state: {
        currentNodeId: state.currentNodeId,
        turnCount: state.turnCount,
        variables: state.variables,
      },
    };
  }

  /**
   * Process a node: execute actions, generate prompt
   */
  private async processNode(
    node: WorkflowNode,
    state: WorkflowState,
    workflow: WorkflowDefinition,
  ): Promise<NodeResponse> {
    // Execute on_enter actions
    await this.executeActions(node.actions, 'on_enter', state);

    // Generate response
    let responseText: string;

    if (node.prompt?.text) {
      // Template-based response with variable interpolation
      responseText = this.variableResolver.resolve(node.prompt.text, state.variables);
    }

    if (node.prompt?.llmInstruction) {
      // LLM-generated response within constraints
      let ragContext = '';
      if (node.prompt.useRag) {
        const ragQuery = node.prompt.ragQuery
          ? this.variableResolver.resolve(node.prompt.ragQuery, state.variables)
          : responseText;
        const ragResults = await this.ragService.retrieve(state.tenantId, ragQuery);
        ragContext = ragResults.map(r => r.content).join('\n');
      }

      responseText = await this.llmService.generate({
        systemPrompt: this.buildSystemPrompt(node, workflow),
        userContext: {
          currentResponse: responseText,
          ragContext,
          variables: state.variables,
          conversationHistory: state.history.slice(-5),
        },
        instruction: node.prompt.llmInstruction,
        tone: node.prompt.tone,
        maxTokens: 150,
      });
    }

    // Apply guardrails
    const guardResult = await this.guardrailsService.validate(responseText, {
      nodeGuardrails: node.guardrails,
      ragContext: null,
      variables: state.variables,
    });

    if (!guardResult.passed) {
      responseText = guardResult.correctedResponse || node.prompt?.text || 'I understand. Let me help you with that.';
    }

    return {
      text: responseText,
      audioConfig: { tone: node.prompt?.tone || 'professional' },
    };
  }

  /**
   * Handle fallback when no intent matches
   */
  private async handleFallback(
    state: WorkflowState,
    currentNode: WorkflowNode,
    workflow: WorkflowDefinition,
  ): Promise<TurnResult> {
    state.fallbackCount++;

    if (state.fallbackCount >= (workflow.fallbacks?.maxConsecutiveFallbacks || 3)) {
      // Escalate
      const escalationNodeId = workflow.fallbacks?.escalationNodeId
        || workflow.globalSettings?.globalFallbackNodeId;
      
      if (escalationNodeId) {
        state.currentNodeId = escalationNodeId;
        const node = this.getNode(workflow, escalationNodeId);
        const response = await this.processNode(node, state, workflow);
        await this.stateManager.save(state.sessionId, state);
        return {
          response: response.text,
          nodeType: node.type,
          isTerminal: node.type === 'end',
          isTransfer: node.type === 'transfer',
        };
      }
    }

    // Reprompt
    const fallbackText = currentNode.validation?.retryPrompt
      || workflow.fallbacks?.fallbackPrompt
      || "I didn't quite catch that. Could you please repeat?";

    await this.stateManager.save(state.sessionId, state);

    return {
      response: fallbackText,
      nodeType: currentNode.type,
      isTerminal: false,
      isTransfer: false,
    };
  }
}
```

### TransitionEvaluator

```typescript
// apps/api/src/modules/workflow/engine/transition-evaluator.ts

class TransitionEvaluator {
  /**
   * Evaluate transitions in priority order.
   * Returns the first matching transition or null.
   */
  async evaluate(
    transitions: WorkflowTransition[],
    intentResult: IntentResult,
    variables: Record<string, any>,
  ): Promise<WorkflowTransition | null> {
    // Sort by priority (highest first)
    const sorted = [...transitions].sort((a, b) => (b.priority || 0) - (a.priority || 0));

    for (const transition of sorted) {
      switch (transition.type) {
        case 'intent':
          if (intentResult.intentId === transition.intentId 
              && intentResult.confidence >= 0.7) {
            return transition;
          }
          break;

        case 'condition':
          if (this.evaluateCondition(transition.condition, variables)) {
            return transition;
          }
          break;

        case 'always':
          return transition;

        case 'fallback':
          // Only used when no other transition matches
          continue;

        case 'timeout':
          // Handled separately by the voice pipeline
          continue;

        case 'error':
          // Only triggered on action errors
          continue;
      }
    }

    // Check for fallback transition
    const fallback = sorted.find(t => t.type === 'fallback');
    return fallback || null;
  }

  private evaluateCondition(
    condition: TransitionCondition,
    variables: Record<string, any>,
  ): boolean {
    if (condition.logic && condition.conditions) {
      // Compound condition
      const results = condition.conditions.map(c => 
        this.evaluateCondition(c, variables)
      );
      return condition.logic === 'and' 
        ? results.every(Boolean) 
        : results.some(Boolean);
    }

    const fieldValue = this.resolveField(condition.field, variables);
    
    switch (condition.operator) {
      case 'eq':    return fieldValue === condition.value;
      case 'neq':   return fieldValue !== condition.value;
      case 'gt':    return fieldValue > condition.value;
      case 'gte':   return fieldValue >= condition.value;
      case 'lt':    return fieldValue < condition.value;
      case 'lte':   return fieldValue <= condition.value;
      case 'contains':     return String(fieldValue).includes(String(condition.value));
      case 'not_contains': return !String(fieldValue).includes(String(condition.value));
      case 'exists':       return fieldValue !== undefined && fieldValue !== null;
      case 'not_exists':   return fieldValue === undefined || fieldValue === null;
      case 'in':           return Array.isArray(condition.value) && condition.value.includes(fieldValue);
      case 'not_in':       return Array.isArray(condition.value) && !condition.value.includes(fieldValue);
      default: return false;
    }
  }
}
```

---

## 7. State Recovery Strategy

```mermaid
graph TB
    subgraph Normal ["Normal Flow"]
        A["State in Redis (primary)"] -->|"Every 5 turns"| B["Checkpoint to PostgreSQL"]
        A -->|"On node transition"| C["Redis SETEX with TTL"]
    end

    subgraph Recovery ["Recovery Flow"]
        D["Call Drops / Server Restart"]
        D -->|"Step 1"| E["Check Redis for state"]
        E -->|"Found"| F["Resume from Redis state"]
        E -->|"Not found"| G["Load last checkpoint from PostgreSQL"]
        G -->|"Found"| H["Resume from checkpoint"]
        G -->|"Not found"| I["Start fresh session"]
    end

    subgraph StateKeys ["Redis State Keys"]
        K1["session:{id}:state → Full WorkflowState"]
        K2["session:{id}:variables → Current variables"]
        K3["session:{id}:history → Last 10 turns"]
        K4["session:{id}:ttl → 30 min expiry"]
    end
```

### Recovery Rules
1. **Redis is the source of truth** during an active call
2. **PostgreSQL checkpoints** every 5 conversation turns
3. If Redis data is lost, recover from the last PostgreSQL checkpoint
4. If both are lost, the call cannot be recovered (log error, notify admin)
5. **TTL**: Session state expires after 30 minutes of inactivity

---

## 8. Branching Logic Patterns

### Linear Flow
```
Greeting → Question 1 → Question 2 → Action → End
```

### Conditional Branch
```
                    ┌─ score >= 50 → Qualified → End
Question → Score → ─┤
                    └─ score < 50  → Not Qualified → End
```

### Loop (Retry)
```
Question → Invalid Input → Retry (max 3) → Question
                                         → Transfer (after max)
```

### Parallel Actions
```
Qualify → [Create Lead + Send Email + Log Event] → Confirmation → End
```

### Sub-workflow
```
Main Flow → node_appointment → [Appointment Booking Sub-workflow] → Return to Main → End
```

---

## 9. Retry & Escalation Logic

### Retry Matrix

| Scenario | Max Retries | Backoff | Escalation |
|----------|-------------|---------|------------|
| User didn't understand question | 3 | Rephrase prompt | Transfer to human |
| API action failed | 2 | 5s exponential | Skip action, log error |
| STT returned empty | 2 | Reprompt | Transfer to human |
| LLM timeout | 1 | Fallback to template | Use static response |
| Silence (no user input) | 2 | "Are you still there?" | End call with callback |

### Escalation Ladder
```
Level 0: Reprompt (rephrase question)
    ↓
Level 1: Simplify (shorter, clearer prompt)
    ↓
Level 2: Offer alternatives ("Would you like to X or Y?")
    ↓
Level 3: Transfer to human agent
```
