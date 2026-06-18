# Phase 3: Voice Runtime

---

## 1. Voice Pipeline Architecture

```mermaid
graph TB
    subgraph External ["External Services"]
        PHONE["📞 Customer Phone"]
        TWILIO["Twilio"]
        LIVEKIT["LiveKit Media Server"]
    end

    subgraph VoicePipeline ["Voice Pipeline (NestJS)"]
        subgraph Inbound ["Inbound Processing"]
            AUDIO_IN["Audio Buffer (Incoming)"]
            STT["Deepgram STT (Streaming)"]
            VAD["Voice Activity Detection"]
            INTENT["Intent Detector"]
        end

        subgraph Orchestration ["Orchestration"]
            WE["Workflow Engine"]
            SM["Session Manager"]
            RAG["RAG Retriever"]
        end

        subgraph Outbound ["Outbound Processing"]
            LLM["Gemini LLM (Streaming)"]
            GUARD["Guardrails"]
            TTS["Cartesia TTS (Streaming)"]
            AUDIO_OUT["Audio Buffer (Outgoing)"]
        end
    end

    PHONE -->|"PSTN"| TWILIO
    TWILIO -->|"SIP Trunk"| LIVEKIT
    LIVEKIT <-->|"WebSocket (Audio)"| AUDIO_IN
    
    AUDIO_IN --> VAD
    VAD --> STT
    STT --> INTENT
    INTENT --> WE
    WE --> SM
    WE --> RAG
    RAG --> LLM
    LLM --> GUARD
    GUARD --> TTS
    TTS --> AUDIO_OUT
    AUDIO_OUT --> LIVEKIT
```

---

## 2. Call Setup Sequence

```mermaid
sequenceDiagram
    participant Phone as Customer Phone
    participant Twilio as Twilio
    participant LK as LiveKit
    participant API as NestJS API
    participant SM as Session Manager
    participant WE as Workflow Engine
    participant Redis as Redis

    Phone->>Twilio: Incoming Call (PSTN)
    Twilio->>API: Webhook: /api/telephony/twilio/incoming
    
    Note over API: Validate Twilio signature
    Note over API: Lookup phone number → tenant + agent
    
    API->>LK: Create Room (room_id = call_{sessionId})
    LK-->>API: Room Created
    
    API->>Twilio: TwiML: <Connect><Stream url="wss://livekit..."/>
    Twilio->>LK: SIP → WebRTC Bridge
    
    API->>SM: Initialize Call Session
    SM->>Redis: Store session state
    
    API->>WE: Initialize Workflow
    WE->>Redis: Store workflow state
    WE-->>API: Initial greeting node
    
    Note over API: Begin Voice Pipeline Loop
    
    API->>LK: Join Room as AI Participant
    
    Note over LK: Bidirectional audio streaming begins
```

---

## 3. Conversation Turn — Detailed Sequence

```mermaid
sequenceDiagram
    participant LK as LiveKit
    participant AB as Audio Buffer
    participant VAD as VAD
    participant STT as Deepgram
    participant ID as Intent Detector
    participant WE as Workflow Engine
    participant RAG as RAG
    participant LLM as Gemini
    participant GR as Guardrails
    participant TTS as Cartesia

    LK->>AB: Audio frames (20ms chunks)
    AB->>VAD: Buffered audio
    
    alt Speech Detected
        VAD->>STT: Start streaming
        loop Audio Chunks
            AB->>STT: Audio chunk
            STT-->>AB: Interim transcript
        end
        VAD->>STT: End of speech signal
        STT-->>ID: Final transcript
        
        Note over ID: Classify intent + extract entities
        ID->>WE: Intent result + entities
        
        WE->>WE: Evaluate transitions
        WE->>WE: Execute on_exit actions
        WE->>WE: Transition to next node
        WE->>WE: Execute on_enter actions
        
        alt Node requires RAG
            WE->>RAG: Query knowledge base
            RAG-->>WE: Retrieved context (top 3 chunks)
        end
        
        WE->>LLM: Prompt with context
        Note over LLM: System prompt + workflow instruction<br/>+ RAG context + conversation history
        
        loop Streaming Response
            LLM-->>GR: Token chunk
            GR->>GR: Validate chunk
            GR-->>TTS: Approved chunk
            TTS-->>LK: Audio chunk
        end
        
    else Silence Detected (timeout)
        VAD->>WE: Silence timeout event
        WE->>WE: Check timeout transitions
        WE-->>TTS: Reprompt text
        TTS-->>LK: Reprompt audio
    end
```

---

## 4. Twilio Integration

### Incoming Call Webhook Handler

```typescript
// apps/api/src/modules/voice/providers/telephony/twilio.provider.ts

@Injectable()
export class TwilioProvider implements TelephonyProvider {
  constructor(
    private readonly configService: ConfigService,
    private readonly sessionManager: SessionManager,
    private readonly livekitService: LiveKitProvider,
  ) {}

  /**
   * Handle incoming Twilio webhook
   * POST /api/telephony/twilio/incoming
   */
  async handleIncomingCall(req: TwilioWebhookRequest): Promise<string> {
    // 1. Validate Twilio request signature
    const isValid = twilio.validateRequest(
      this.configService.get('TWILIO_AUTH_TOKEN'),
      req.headers['x-twilio-signature'],
      req.url,
      req.body,
    );
    if (!isValid) throw new UnauthorizedException('Invalid Twilio signature');

    // 2. Lookup agent by phone number
    const phoneConfig = await this.lookupPhoneNumber(req.body.To);
    if (!phoneConfig) {
      return this.generateTwiML(`
        <Response>
          <Say>Sorry, this number is not configured. Please try again later.</Say>
          <Hangup/>
        </Response>
      `);
    }

    // 3. Create call session
    const session = await this.sessionManager.createSession({
      tenantId: phoneConfig.tenantId,
      agentId: phoneConfig.agentId,
      callDirection: 'inbound',
      callerNumber: req.body.From,
      calledNumber: req.body.To,
      twilioCallSid: req.body.CallSid,
    });

    // 4. Create LiveKit room
    const room = await this.livekitService.createRoom({
      roomName: `call_${session.id}`,
      metadata: JSON.stringify({
        sessionId: session.id,
        tenantId: phoneConfig.tenantId,
        agentId: phoneConfig.agentId,
      }),
    });

    // 5. Generate SIP participant token for Twilio
    const sipToken = await this.livekitService.generateSipParticipantToken(
      room.name,
      `caller_${session.id}`,
    );

    // 6. Return TwiML to connect Twilio to LiveKit
    return this.generateTwiML(`
      <Response>
        <Connect>
          <Stream url="${this.configService.get('LIVEKIT_WS_URL')}" />
        </Connect>
      </Response>
    `);
  }

  /**
   * Initiate outbound call via Twilio
   */
  async initiateOutboundCall(params: OutboundCallParams): Promise<CallSession> {
    // 1. Create session first
    const session = await this.sessionManager.createSession({
      tenantId: params.tenantId,
      agentId: params.agentId,
      callDirection: 'outbound',
      callerNumber: params.fromNumber,
      calledNumber: params.toNumber,
    });

    // 2. Create LiveKit room
    const room = await this.livekitService.createRoom({
      roomName: `call_${session.id}`,
    });

    // 3. Initiate Twilio call
    const twilioCall = await this.twilioClient.calls.create({
      from: params.fromNumber,
      to: params.toNumber,
      url: `${this.configService.get('API_BASE_URL')}/api/telephony/twilio/outbound-connect?sessionId=${session.id}`,
      statusCallback: `${this.configService.get('API_BASE_URL')}/api/telephony/twilio/status`,
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
    });

    session.twilioCallSid = twilioCall.sid;
    await this.sessionManager.updateSession(session);

    return session;
  }
}
```

### LiveKit Integration

```typescript
// apps/api/src/modules/voice/providers/telephony/livekit.provider.ts

@Injectable()
export class LiveKitProvider {
  private roomServiceClient: RoomServiceClient;
  private sipClient: SIPClient;

  constructor(private readonly configService: ConfigService) {
    this.roomServiceClient = new RoomServiceClient(
      configService.get('LIVEKIT_API_URL'),
      configService.get('LIVEKIT_API_KEY'),
      configService.get('LIVEKIT_API_SECRET'),
    );
  }

  /**
   * Create a LiveKit room for a call
   */
  async createRoom(params: CreateRoomParams): Promise<Room> {
    return this.roomServiceClient.createRoom({
      name: params.roomName,
      emptyTimeout: 300, // 5 min timeout
      maxParticipants: 3, // caller + AI + optional supervisor
      metadata: params.metadata,
    });
  }

  /**
   * Join room as AI participant and start voice pipeline
   */
  async joinAsAIParticipant(
    roomName: string,
    sessionId: string,
    pipeline: VoicePipeline,
  ): Promise<void> {
    const token = new AccessToken(
      this.configService.get('LIVEKIT_API_KEY'),
      this.configService.get('LIVEKIT_API_SECRET'),
      { identity: `ai_agent_${sessionId}` },
    );
    
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
    });

    const room = new Room();
    await room.connect(this.configService.get('LIVEKIT_WS_URL'), token.toJwt());

    // Subscribe to incoming audio track (customer)
    room.on('trackSubscribed', (track, publication, participant) => {
      if (track.kind === 'audio' && participant.identity.startsWith('caller_')) {
        pipeline.attachIncomingAudio(track);
      }
    });

    // Publish AI audio track
    const audioTrack = pipeline.createOutgoingAudioTrack();
    await room.localParticipant.publishTrack(audioTrack);
  }
}
```

---

## 5. Voice Pipeline — Core Implementation

```typescript
// apps/api/src/modules/voice/pipeline/voice-pipeline.ts

@Injectable()
export class VoicePipeline {
  private state: PipelineState = 'idle';
  private currentSession: VoiceSession;
  private metrics: PipelineMetrics;

  constructor(
    private readonly sttProvider: DeepgramProvider,
    private readonly ttsProvider: CartesiaProvider,
    private readonly llmProvider: GeminiProvider,
    private readonly intentDetector: IntentDetector,
    private readonly workflowExecutor: WorkflowExecutor,
    private readonly ragService: RAGService,
    private readonly guardrailsService: GuardrailsService,
    private readonly sessionManager: SessionManager,
    private readonly eventPublisher: EventPublisher,
  ) {
    this.metrics = new PipelineMetrics();
  }

  /**
   * Initialize pipeline for a call session
   */
  async initialize(session: VoiceSession): Promise<void> {
    this.currentSession = session;
    this.state = 'active';

    // Initialize STT with streaming
    await this.sttProvider.initializeStream({
      model: 'nova-2',
      language: session.language || 'en-US',
      smartFormat: true,
      interimResults: true,
      endpointing: 300, // 300ms silence = end of utterance
      utteranceEndMs: 1000,
    });

    // Initialize TTS
    await this.ttsProvider.initialize({
      voiceId: session.voiceConfig.voiceId,
      speed: session.voiceConfig.speed || 1.0,
      sampleRate: 16000,
      encoding: 'pcm_s16le',
    });

    // Initialize workflow
    const greeting = await this.workflowExecutor.initSession(
      session.id,
      session.tenantId,
      session.workflowId,
      session.workflow,
    );

    // Speak the greeting
    await this.speakResponse(greeting.response);
  }

  /**
   * Process incoming audio from the customer
   */
  async processAudio(audioChunk: Buffer): Promise<void> {
    if (this.state !== 'active') return;

    const turnStart = Date.now();

    // 1. Send to STT (streaming)
    const sttResult = await this.sttProvider.transcribe(audioChunk);
    
    if (sttResult.type === 'interim') {
      // Can use interim results for early processing
      return;
    }

    if (sttResult.type !== 'final' || !sttResult.transcript.trim()) {
      return;
    }

    this.metrics.recordSTT(Date.now() - turnStart);
    const intentStart = Date.now();

    // 2. Log user input
    await this.eventPublisher.publish('call.user.spoke', {
      sessionId: this.currentSession.id,
      transcript: sttResult.transcript,
      confidence: sttResult.confidence,
    });

    // 3. Process through workflow engine
    const turnResult = await this.workflowExecutor.processTurn(
      this.currentSession.id,
      sttResult.transcript,
      this.currentSession.workflow,
    );

    this.metrics.recordWorkflow(Date.now() - intentStart);

    // 4. Handle terminal states
    if (turnResult.isTransfer) {
      await this.handleTransfer(turnResult);
      return;
    }

    if (turnResult.isTerminal) {
      await this.speakResponse(turnResult.response);
      await this.endCall('completed');
      return;
    }

    // 5. Speak response
    await this.speakResponse(turnResult.response);

    this.metrics.recordTotal(Date.now() - turnStart);
    this.metrics.log(this.currentSession.id);
  }

  /**
   * Stream response through TTS to caller
   */
  private async speakResponse(text: string): Promise<void> {
    const ttsStart = Date.now();

    // Interrupt any currently playing audio
    await this.interruptCurrentSpeech();

    this.state = 'speaking';

    // Stream TTS in chunks for lower latency
    const audioStream = await this.ttsProvider.synthesizeStream(text);
    
    for await (const audioChunk of audioStream) {
      if (this.state === 'interrupted') break;
      this.emitAudio(audioChunk);
    }

    this.state = 'active';
    this.metrics.recordTTS(Date.now() - ttsStart);
  }

  /**
   * Handle barge-in (user interrupts while AI is speaking)
   */
  async handleBargeIn(): Promise<void> {
    if (this.state === 'speaking') {
      this.state = 'interrupted';
      await this.ttsProvider.stop();
      this.state = 'active';
    }
  }

  /**
   * Handle call end
   */
  async endCall(reason: string): Promise<void> {
    this.state = 'ended';
    
    await this.sttProvider.closeStream();
    await this.ttsProvider.close();
    
    await this.sessionManager.endSession(this.currentSession.id, reason);
    await this.eventPublisher.publish('call.ended', {
      sessionId: this.currentSession.id,
      tenantId: this.currentSession.tenantId,
      reason,
      duration: Date.now() - this.currentSession.startedAt.getTime(),
      metrics: this.metrics.toJSON(),
    });
  }
}
```

---

## 6. STT Provider — Deepgram

```typescript
// apps/api/src/modules/voice/providers/stt/deepgram.provider.ts

@Injectable()
export class DeepgramProvider implements STTProvider {
  private client: DeepgramClient;
  private liveConnection: ListenLiveClient;

  constructor(private readonly configService: ConfigService) {
    this.client = createClient(configService.get('DEEPGRAM_API_KEY'));
  }

  async initializeStream(config: STTConfig): Promise<void> {
    this.liveConnection = this.client.listen.live({
      model: config.model || 'nova-2',
      language: config.language || 'en-US',
      smart_format: config.smartFormat ?? true,
      interim_results: config.interimResults ?? true,
      endpointing: config.endpointing || 300,
      utterance_end_ms: config.utteranceEndMs || 1000,
      vad_events: true,
      encoding: 'linear16',
      sample_rate: 16000,
      channels: 1,
    });

    return new Promise((resolve, reject) => {
      this.liveConnection.on('open', () => resolve());
      this.liveConnection.on('error', (err) => reject(err));
    });
  }

  async transcribe(audioChunk: Buffer): Promise<STTResult> {
    return new Promise((resolve) => {
      this.liveConnection.send(audioChunk);

      this.liveConnection.on('transcript', (data) => {
        const transcript = data.channel.alternatives[0];
        resolve({
          type: data.is_final ? 'final' : 'interim',
          transcript: transcript.transcript,
          confidence: transcript.confidence,
          words: transcript.words,
        });
      });

      this.liveConnection.on('utterance_end', () => {
        resolve({
          type: 'utterance_end',
          transcript: '',
          confidence: 0,
        });
      });
    });
  }

  async closeStream(): Promise<void> {
    this.liveConnection?.finish();
  }
}
```

---

## 7. TTS Provider — Cartesia

```typescript
// apps/api/src/modules/voice/providers/tts/cartesia.provider.ts

@Injectable()
export class CartesiaProvider implements TTSProvider {
  private client: CartesiaClient;
  private voiceId: string;
  private wsConnection: WebSocket;

  constructor(private readonly configService: ConfigService) {
    this.client = new CartesiaClient({
      apiKey: configService.get('CARTESIA_API_KEY'),
    });
  }

  async initialize(config: TTSConfig): Promise<void> {
    this.voiceId = config.voiceId;
    
    // Use WebSocket for streaming TTS
    this.wsConnection = await this.client.tts.websocket({
      sampleRate: config.sampleRate || 16000,
      encoding: config.encoding || 'pcm_s16le',
      container: 'raw',
    });
  }

  async *synthesizeStream(text: string): AsyncGenerator<Buffer> {
    const response = await this.wsConnection.send({
      modelId: 'sonic-english',
      voice: {
        mode: 'id',
        id: this.voiceId,
      },
      transcript: text,
    });

    for await (const chunk of response) {
      if (chunk.type === 'audio') {
        yield Buffer.from(chunk.data, 'base64');
      }
    }
  }

  async stop(): Promise<void> {
    // Send cancel signal to stop current synthesis
    await this.wsConnection.send({ type: 'cancel' });
  }

  async close(): Promise<void> {
    this.wsConnection?.close();
  }
}
```

---

## 8. LLM Provider — Gemini

```typescript
// apps/api/src/modules/voice/providers/llm/gemini.provider.ts

@Injectable()
export class GeminiProvider implements LLMProvider {
  private model: GenerativeModel;

  constructor(private readonly configService: ConfigService) {
    const genAI = new GoogleGenerativeAI(configService.get('GEMINI_API_KEY'));
    this.model = genAI.getGenerativeModel({
      model: 'gemini-2.0-flash', // Fast model for voice latency
    });
  }

  async generate(params: LLMGenerateParams): Promise<string> {
    const chat = this.model.startChat({
      history: this.buildChatHistory(params.userContext.conversationHistory),
      generationConfig: {
        maxOutputTokens: params.maxTokens || 150,
        temperature: 0.3, // Low temp for predictable outputs
        topP: 0.8,
      },
      systemInstruction: params.systemPrompt,
    });

    const prompt = this.buildPrompt(params);
    const result = await chat.sendMessage(prompt);
    return result.response.text();
  }

  async *generateStream(params: LLMGenerateParams): AsyncGenerator<string> {
    const chat = this.model.startChat({
      history: this.buildChatHistory(params.userContext.conversationHistory),
      generationConfig: {
        maxOutputTokens: params.maxTokens || 150,
        temperature: 0.3,
        topP: 0.8,
      },
      systemInstruction: params.systemPrompt,
    });

    const prompt = this.buildPrompt(params);
    const result = await chat.sendMessageStream(prompt);

    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) yield text;
    }
  }

  private buildPrompt(params: LLMGenerateParams): string {
    let prompt = '';

    if (params.instruction) {
      prompt += `INSTRUCTION: ${params.instruction}\n\n`;
    }

    if (params.userContext.ragContext) {
      prompt += `RELEVANT KNOWLEDGE:\n${params.userContext.ragContext}\n\n`;
    }

    if (params.userContext.currentResponse) {
      prompt += `TEMPLATE: ${params.userContext.currentResponse}\n\n`;
    }

    prompt += `TONE: ${params.tone || 'professional'}\n`;
    prompt += `RULES:\n`;
    prompt += `- Keep response concise (1-3 sentences for voice)\n`;
    prompt += `- Only use information from the RELEVANT KNOWLEDGE section\n`;
    prompt += `- Do not make up facts or information\n`;
    prompt += `- Stay within the conversation topic\n`;
    prompt += `- Sound natural and conversational\n`;

    return prompt;
  }
}
```

---

## 9. Intent Detection

```typescript
// apps/api/src/modules/voice/intent/intent-detector.ts

@Injectable()
export class IntentDetector {
  constructor(
    private readonly llmProvider: GeminiProvider,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Detect intent from user transcript.
   * Uses a combination of:
   * 1. Exact keyword matching (fast, no LLM call)
   * 2. LLM-based classification (when keyword matching fails)
   */
  async detect(
    transcript: string,
    expectedIntentIds: string[],
    allIntents: IntentDefinition[],
  ): Promise<IntentResult> {
    const expectedIntents = allIntents.filter(i => expectedIntentIds.includes(i.id));

    // Step 1: Try keyword/pattern matching (< 5ms)
    const keywordMatch = this.matchByKeywords(transcript, expectedIntents);
    if (keywordMatch && keywordMatch.confidence >= 0.85) {
      return keywordMatch;
    }

    // Step 2: LLM-based classification (< 200ms with flash model)
    const llmResult = await this.classifyWithLLM(transcript, expectedIntents);
    
    // Step 3: Extract entities if intent matched
    if (llmResult.intentId) {
      const intent = expectedIntents.find(i => i.id === llmResult.intentId);
      if (intent?.entities) {
        llmResult.entities = await this.extractEntities(transcript, intent.entities);
      }
    }

    return llmResult;
  }

  private matchByKeywords(
    transcript: string,
    intents: IntentDefinition[],
  ): IntentResult | null {
    const normalized = transcript.toLowerCase().trim();
    
    for (const intent of intents) {
      for (const example of intent.examples) {
        const normalizedExample = example.toLowerCase().trim();
        
        // Exact match
        if (normalized === normalizedExample) {
          return { intentId: intent.id, confidence: 1.0, method: 'keyword_exact' };
        }
        
        // Contains match
        if (normalized.includes(normalizedExample) || normalizedExample.includes(normalized)) {
          return { intentId: intent.id, confidence: 0.85, method: 'keyword_contains' };
        }
      }
    }
    
    return null;
  }

  private async classifyWithLLM(
    transcript: string,
    intents: IntentDefinition[],
  ): Promise<IntentResult> {
    const intentDescriptions = intents.map(i =>
      `- ${i.id}: "${i.name}" (examples: ${i.examples.slice(0, 3).join(', ')})`
    ).join('\n');

    const prompt = `Classify the following user utterance into one of these intents.
    
INTENTS:
${intentDescriptions}
- none: No matching intent

USER SAID: "${transcript}"

Respond with ONLY the intent ID and a confidence score (0-1), in this format:
INTENT: <intent_id>
CONFIDENCE: <score>`;

    const response = await this.llmProvider.generate({
      systemPrompt: 'You are an intent classification engine. Respond only in the specified format.',
      userContext: { conversationHistory: [] },
      instruction: prompt,
      maxTokens: 30,
    });

    return this.parseIntentResponse(response);
  }
}
```

---

## 10. Latency Budget Analysis

```
┌────────────────────────────────────────────────────────────┐
│                    LATENCY BUDGET                          │
│                    Target: < 1500ms                        │
├──────────────────┬─────────┬──────────────────────────────┤
│ Stage            │ Budget  │ Optimization Strategy         │
├──────────────────┼─────────┼──────────────────────────────┤
│ Network (Twilio  │  50ms   │ Regional Twilio endpoint     │
│ → LiveKit)       │         │                              │
├──────────────────┼─────────┼──────────────────────────────┤
│ STT (Deepgram)   │ 300ms   │ Streaming, nova-2 model,    │
│                  │         │ 300ms endpointing            │
├──────────────────┼─────────┼──────────────────────────────┤
│ Intent Detection │  30ms   │ Keyword match first,         │
│                  │         │ LLM only if needed           │
├──────────────────┼─────────┼──────────────────────────────┤
│ Workflow Engine  │  20ms   │ In-memory state machine,     │
│                  │         │ Redis-cached state           │
├──────────────────┼─────────┼──────────────────────────────┤
│ RAG Retrieval    │ 150ms   │ Pre-computed embeddings,     │
│                  │         │ top-k=3, cached results      │
├──────────────────┼─────────┼──────────────────────────────┤
│ LLM (Gemini     │ 400ms   │ gemini-2.0-flash, streaming, │
│ Flash)           │         │ low max_tokens (150)         │
├──────────────────┼─────────┼──────────────────────────────┤
│ Guardrails       │  50ms   │ Rule-based, no LLM call     │
├──────────────────┼─────────┼──────────────────────────────┤
│ TTS (Cartesia)   │ 250ms   │ WebSocket streaming,         │
│                  │         │ chunked synthesis            │
├──────────────────┼─────────┼──────────────────────────────┤
│ Network (LiveKit │  50ms   │ Same-region deployment       │
│ → Twilio)        │         │                              │
├──────────────────┼─────────┼──────────────────────────────┤
│ TOTAL            │ 1300ms  │ Within budget ✅             │
└──────────────────┴─────────┴──────────────────────────────┘
```

### Latency Optimization Techniques

| Technique | Savings | Description |
|-----------|---------|-------------|
| **Streaming STT** | -500ms | Don't wait for full utterance; process interim results |
| **Streaming TTS** | -400ms | Start speaking first TTS chunk before full synthesis |
| **Keyword Intent** | -200ms | Skip LLM intent classification for obvious matches |
| **LLM Streaming** | -300ms | Stream LLM output directly to TTS without waiting |
| **Prompt Caching** | -100ms | Cache system prompts in Gemini context caching |
| **RAG Cache** | -150ms | Cache frequent query results in Redis |
| **Barge-in** | UX | Let user interrupt; immediately stop TTS and listen |

---

## 11. Failure Recovery

```mermaid
graph TB
    subgraph STT_Failure ["STT Failure"]
        STT_ERR["Deepgram Error / Timeout"]
        STT_ERR --> STT_RETRY["Retry with backoff (2 attempts)"]
        STT_RETRY --> STT_FALLBACK["Fallback: Ask user to repeat"]
        STT_FALLBACK --> STT_TRANSFER["After 3 failures: Transfer to human"]
    end

    subgraph LLM_Failure ["LLM Failure"]
        LLM_ERR["Gemini Error / Timeout"]
        LLM_ERR --> LLM_TEMPLATE["Fallback: Use node template text"]
        LLM_TEMPLATE --> LLM_STATIC["If no template: Use static response"]
    end

    subgraph TTS_Failure ["TTS Failure"]
        TTS_ERR["Cartesia Error / Timeout"]
        TTS_ERR --> TTS_RETRY["Retry with backoff (2 attempts)"]
        TTS_RETRY --> TTS_FALLBACK["Fallback: Use Twilio built-in TTS"]
    end

    subgraph Call_Failure ["Call Failure"]
        CALL_DROP["Call Dropped / Network Error"]
        CALL_DROP --> SAVE_STATE["Save state to Redis + PostgreSQL"]
        SAVE_STATE --> CALLBACK["Schedule callback in retry queue"]
    end
```

### Recovery Matrix

| Component | Failure Mode | Recovery Action | Timeout |
|-----------|-------------|-----------------|---------|
| Deepgram STT | API error | Retry 2x, then reprompt | 5s |
| Deepgram STT | Empty transcript | Silence timeout → reprompt | 10s |
| Gemini LLM | API error | Use template text fallback | 3s |
| Gemini LLM | Hallucination | Guardrails correct response | N/A |
| Cartesia TTS | API error | Fallback to Twilio <Say> | 3s |
| Cartesia TTS | Slow response | Stream first chunk, buffer rest | 2s |
| LiveKit | Room disconnected | Reconnect with exponential backoff | 10s |
| Twilio | Call dropped | Save state, schedule callback | N/A |
| Redis | Connection lost | Fallback to PostgreSQL state | 2s |
| Workflow Engine | Invalid state | Reset to last valid node | N/A |

---

## 12. Audio Processing Considerations

### Audio Format Pipeline
```
Twilio (μ-law 8kHz) → LiveKit (Opus) → Decode → PCM 16-bit 16kHz → Deepgram
Cartesia (PCM 16kHz) → Encode → LiveKit (Opus) → Twilio (μ-law 8kHz)
```

### Barge-in Handling
```
1. Customer starts speaking while AI is talking
2. VAD detects voice activity on incoming track
3. Immediately stop TTS synthesis
4. Clear audio output buffer
5. Process new customer input
6. Resume normal turn flow
```

### Echo Cancellation
- LiveKit handles echo cancellation natively
- Additional AEC can be applied in the audio buffer if needed
- Comfort noise generation during silence periods
