# Phase 6: Guardrails

---

## 1. Guardrails Architecture

```mermaid
graph TB
    subgraph Input ["Input Guardrails (Before LLM)"]
        PII_IN["PII Detector"]
        INJECT["Prompt Injection Detector"]
        TOXIC_IN["Toxicity Filter"]
    end

    subgraph Output ["Output Guardrails (After LLM)"]
        HALLUC["Hallucination Validator"]
        WORKFLOW["Workflow Compliance Checker"]
        PII_OUT["PII Redactor"]
        TOXIC_OUT["Toxicity Filter"]
        LENGTH["Response Length Validator"]
    end

    USER_INPUT["User Transcript"] --> Input
    Input -->|"Clean Input"| LLM["Gemini LLM"]
    LLM -->|"Raw Response"| Output
    Output -->|"Validated Response"| TTS["TTS"]
    
    Input -->|"Flagged"| BLOCK["Block / Modify Input"]
    Output -->|"Failed"| FALLBACK["Use Template Fallback"]
```

---

## 2. Guardrail Pipeline

```typescript
// apps/api/src/modules/guardrails/guardrails.service.ts

@Injectable()
export class GuardrailsService {
  constructor(
    private readonly hallucinationValidator: HallucinationValidator,
    private readonly piiValidator: PIIValidator,
    private readonly workflowValidator: WorkflowComplianceValidator,
    private readonly injectionValidator: InjectionValidator,
    private readonly toxicityValidator: ToxicityValidator,
  ) {}

  /**
   * Validate user input BEFORE sending to LLM
   */
  async validateInput(
    input: string,
    context: InputGuardrailContext,
  ): Promise<GuardrailResult> {
    const results: ValidationCheck[] = [];

    // 1. Check for prompt injection attempts
    const injectionCheck = await this.injectionValidator.validate(input);
    results.push(injectionCheck);
    if (injectionCheck.severity === 'critical') {
      return {
        passed: false,
        checks: results,
        action: 'block',
        reason: 'Prompt injection detected',
      };
    }

    // 2. Detect PII in user input (for logging safety)
    const piiCheck = await this.piiValidator.detect(input);
    results.push(piiCheck);
    // PII in user input is noted but not blocked — user may need to provide info

    // 3. Check for toxic content
    const toxicCheck = await this.toxicityValidator.validate(input);
    results.push(toxicCheck);
    if (toxicCheck.severity === 'critical') {
      return {
        passed: false,
        checks: results,
        action: 'block',
        reason: 'Inappropriate content detected',
      };
    }

    return { passed: true, checks: results, action: 'allow' };
  }

  /**
   * Validate LLM output BEFORE sending to TTS
   */
  async validateOutput(
    response: string,
    context: OutputGuardrailContext,
  ): Promise<GuardrailResult> {
    const results: ValidationCheck[] = [];

    // 1. Hallucination check (compare against RAG context)
    if (context.ragContext) {
      const hallucCheck = await this.hallucinationValidator.validate(
        response,
        context.ragContext,
      );
      results.push(hallucCheck);
      if (!hallucCheck.passed) {
        return {
          passed: false,
          checks: results,
          action: 'correct',
          correctedResponse: hallucCheck.correctedResponse,
          reason: 'Response contains unverifiable claims',
        };
      }
    }

    // 2. Workflow compliance check
    if (context.nodeGuardrails) {
      const workflowCheck = await this.workflowValidator.validate(
        response,
        context.nodeGuardrails,
      );
      results.push(workflowCheck);
      if (!workflowCheck.passed) {
        return {
          passed: false,
          checks: results,
          action: 'correct',
          correctedResponse: workflowCheck.correctedResponse,
          reason: 'Response violates workflow constraints',
        };
      }
    }

    // 3. PII redaction in output
    const piiCheck = await this.piiValidator.redact(response);
    results.push(piiCheck);
    if (piiCheck.wasRedacted) {
      response = piiCheck.redactedText;
    }

    // 4. Toxicity check
    const toxicCheck = await this.toxicityValidator.validate(response);
    results.push(toxicCheck);
    if (!toxicCheck.passed) {
      return {
        passed: false,
        checks: results,
        action: 'block',
        reason: 'Response contains inappropriate content',
      };
    }

    // 5. Length validation
    if (context.nodeGuardrails?.maxResponseLength) {
      const wordCount = response.split(/\s+/).length;
      if (wordCount > context.nodeGuardrails.maxResponseLength) {
        response = this.truncateNaturally(response, context.nodeGuardrails.maxResponseLength);
      }
    }

    return { passed: true, checks: results, action: 'allow', finalResponse: response };
  }
}
```

---

## 3. Hallucination Prevention

```typescript
// apps/api/src/modules/guardrails/validators/hallucination.validator.ts

@Injectable()
export class HallucinationValidator {
  constructor(private readonly llmProvider: GeminiProvider) {}

  /**
   * Validate that the LLM response is grounded in RAG context.
   * 
   * Strategy:
   * 1. Extract factual claims from the response
   * 2. Check each claim against the RAG context
   * 3. Flag any claim not supported by context
   */
  async validate(
    response: string,
    ragContext: string,
  ): Promise<ValidationCheck> {
    // Rule-based quick checks first (no LLM call)
    const quickResult = this.quickCheck(response, ragContext);
    if (quickResult) return quickResult;

    // LLM-based fact checking (only if RAG context exists)
    const verificationPrompt = `You are a fact-checking engine. Given the CONTEXT and RESPONSE below, determine if the RESPONSE contains any claims NOT supported by the CONTEXT.

CONTEXT:
${ragContext}

RESPONSE:
${response}

Rules:
- Only check factual claims (numbers, names, dates, features, pricing)
- Generic conversational phrases are OK
- If a claim is NOT in the context, it may be hallucinated

Output JSON:
{
  "isGrounded": true/false,
  "unsupportedClaims": ["claim1", "claim2"],
  "correctedResponse": "response with unsupported claims removed or corrected"
}`;

    const result = await this.llmProvider.generate({
      systemPrompt: 'You are a fact-checking engine. Output only valid JSON.',
      userContext: { conversationHistory: [] },
      instruction: verificationPrompt,
      maxTokens: 200,
    });

    try {
      const parsed = JSON.parse(result);
      return {
        name: 'hallucination',
        passed: parsed.isGrounded,
        severity: parsed.isGrounded ? 'none' : 'high',
        details: parsed.unsupportedClaims,
        correctedResponse: parsed.correctedResponse,
      };
    } catch {
      // If parsing fails, pass through (conservative)
      return { name: 'hallucination', passed: true, severity: 'none' };
    }
  }

  /**
   * Quick rule-based checks (no LLM needed)
   */
  private quickCheck(response: string, ragContext: string): ValidationCheck | null {
    // Check for specific patterns that indicate hallucination
    const suspiciousPatterns = [
      /\$[\d,]+/g,           // Dollar amounts
      /\d+%/g,               // Percentages
      /\d{3,}/g,             // Large numbers
      /guarantee/gi,          // Guarantees
      /(?:always|never|100%)/gi, // Absolutes
    ];

    for (const pattern of suspiciousPatterns) {
      const matches = response.match(pattern);
      if (matches) {
        for (const match of matches) {
          if (!ragContext.includes(match)) {
            return {
              name: 'hallucination_quick',
              passed: false,
              severity: 'medium',
              details: [`Claim "${match}" not found in knowledge base`],
            };
          }
        }
      }
    }

    return null; // No quick issues found
  }
}
```

---

## 4. PII Protection

```typescript
// apps/api/src/modules/guardrails/validators/pii.validator.ts

@Injectable()
export class PIIValidator {
  // PII detection patterns
  private readonly PII_PATTERNS: Record<string, RegExp> = {
    email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    phone: /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
    ssn: /\b\d{3}-?\d{2}-?\d{4}\b/g,
    creditCard: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g,
    ipAddress: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
    dateOfBirth: /\b(?:0[1-9]|1[0-2])[-/](?:0[1-9]|[12]\d|3[01])[-/](?:19|20)\d{2}\b/g,
    aadhaar: /\b\d{4}\s?\d{4}\s?\d{4}\b/g,  // Indian Aadhaar
    pan: /\b[A-Z]{5}\d{4}[A-Z]\b/g,          // Indian PAN
  };

  /**
   * Detect PII in text
   */
  async detect(text: string): Promise<ValidationCheck> {
    const detectedPII: PIIDetection[] = [];

    for (const [type, pattern] of Object.entries(this.PII_PATTERNS)) {
      const matches = text.match(pattern);
      if (matches) {
        detectedPII.push({
          type,
          count: matches.length,
          positions: this.findPositions(text, pattern),
        });
      }
    }

    return {
      name: 'pii_detection',
      passed: detectedPII.length === 0,
      severity: detectedPII.length > 0 ? 'medium' : 'none',
      details: detectedPII,
      piiTypes: detectedPII.map(p => p.type),
    };
  }

  /**
   * Redact PII from text (for logs and analytics)
   */
  async redact(text: string): Promise<PIIRedactResult> {
    let redactedText = text;
    let wasRedacted = false;

    for (const [type, pattern] of Object.entries(this.PII_PATTERNS)) {
      const replacement = `[REDACTED_${type.toUpperCase()}]`;
      const newText = redactedText.replace(pattern, replacement);
      if (newText !== redactedText) {
        wasRedacted = true;
        redactedText = newText;
      }
    }

    return {
      name: 'pii_redaction',
      passed: true,
      wasRedacted,
      redactedText,
      originalText: text,
    };
  }
}
```

---

## 5. Workflow Compliance Checker

```typescript
// apps/api/src/modules/guardrails/validators/workflow.validator.ts

@Injectable()
export class WorkflowComplianceValidator {
  /**
   * Validate that the LLM response complies with the current
   * workflow node's constraints.
   */
  async validate(
    response: string,
    guardrails: NodeGuardrails,
  ): Promise<ValidationCheck> {
    const violations: string[] = [];

    // 1. Check forbidden topics
    if (guardrails.forbiddenTopics?.length) {
      for (const topic of guardrails.forbiddenTopics) {
        if (response.toLowerCase().includes(topic.toLowerCase())) {
          violations.push(`Response mentions forbidden topic: "${topic}"`);
        }
      }
    }

    // 2. Check required inclusions
    if (guardrails.mustInclude?.length) {
      for (const required of guardrails.mustInclude) {
        if (!response.toLowerCase().includes(required.toLowerCase())) {
          violations.push(`Response missing required content: "${required}"`);
        }
      }
    }

    // 3. Check response length
    if (guardrails.maxResponseLength) {
      const wordCount = response.split(/\s+/).length;
      if (wordCount > guardrails.maxResponseLength) {
        violations.push(`Response too long: ${wordCount} words (max: ${guardrails.maxResponseLength})`);
      }
    }

    // 4. Check for forbidden actions (e.g., making promises)
    const forbiddenPhrases = [
      'i promise',
      'i guarantee',
      'you will definitely',
      'absolutely certain',
      'money back',
    ];
    
    for (const phrase of forbiddenPhrases) {
      if (response.toLowerCase().includes(phrase)) {
        violations.push(`Response contains potentially problematic phrase: "${phrase}"`);
      }
    }

    if (violations.length > 0) {
      return {
        name: 'workflow_compliance',
        passed: false,
        severity: 'high',
        details: violations,
        correctedResponse: null, // Will use template fallback
      };
    }

    return { name: 'workflow_compliance', passed: true, severity: 'none' };
  }
}
```

---

## 6. Prompt Injection Detection

```typescript
// apps/api/src/modules/guardrails/validators/injection.validator.ts

@Injectable()
export class InjectionValidator {
  private readonly INJECTION_PATTERNS = [
    /ignore\s+(all\s+)?previous\s+instructions/gi,
    /forget\s+(all\s+)?previous/gi,
    /you\s+are\s+now/gi,
    /act\s+as\s+(if\s+you\s+are|a)/gi,
    /pretend\s+(to\s+be|you\s+are)/gi,
    /disregard\s+(all|your)/gi,
    /override\s+(your|the)/gi,
    /system\s*:\s/gi,
    /\[INST\]/gi,
    /<<SYS>>/gi,
    /\{\{.*\}\}/g,  // Template injection
    /\$\{.*\}/g,    // Template literal injection
  ];

  async validate(input: string): Promise<ValidationCheck> {
    for (const pattern of this.INJECTION_PATTERNS) {
      if (pattern.test(input)) {
        return {
          name: 'injection_detection',
          passed: false,
          severity: 'critical',
          details: [`Potential prompt injection detected: ${pattern.source}`],
        };
      }
    }

    // Heuristic: extremely long inputs are suspicious
    if (input.length > 1000) {
      return {
        name: 'injection_detection',
        passed: false,
        severity: 'medium',
        details: ['Unusually long input detected'],
      };
    }

    return { name: 'injection_detection', passed: true, severity: 'none' };
  }
}
```

---

## 7. Guardrails Summary Matrix

| Guardrail | Layer | Method | Performance | Action on Failure |
|-----------|-------|--------|-------------|-------------------|
| Prompt Injection | Input | Regex patterns | < 1ms | Block input, log alert |
| PII Detection | Input | Regex patterns | < 2ms | Flag for logging safety |
| Toxicity | Input/Output | Keyword + heuristic | < 5ms | Block, use template |
| Hallucination | Output | Rule-based + LLM verify | 50-200ms | Correct or template fallback |
| Workflow Compliance | Output | Rule-based | < 5ms | Use template fallback |
| PII Redaction | Output/Logs | Regex replace | < 2ms | Redact in logs/analytics |
| Response Length | Output | Word count | < 1ms | Truncate naturally |

**Total guardrail overhead: < 50ms for rule-based only, < 250ms if LLM verification needed**

For voice calls, use rule-based guardrails only (< 50ms) and defer LLM-based hallucination checking to post-call analysis to stay within the latency budget.
