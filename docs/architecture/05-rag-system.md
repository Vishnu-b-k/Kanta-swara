# Phase 5: RAG System

---

## 1. RAG Pipeline Overview

```mermaid
graph TB
    subgraph Ingestion ["Document Ingestion Pipeline"]
        UPLOAD["Upload Document<br/>(PDF, TXT, CSV)"]
        EXTRACT["Text Extraction"]
        CHUNK["Chunking Engine"]
        EMBED["Embedding Generator<br/>(Gemini text-embedding)"]
        STORE["ChromaDB<br/>(tenant-namespaced)"]
    end

    subgraph Retrieval ["Runtime Retrieval Pipeline"]
        QUERY["Query from Workflow"]
        Q_EMBED["Query Embedding"]
        SEARCH["Similarity Search<br/>(ChromaDB)"]
        FILTER["Metadata Filter"]
        RERANK["MMR Re-ranking"]
        CONTEXT["Retrieved Context → LLM"]
    end

    UPLOAD --> EXTRACT
    EXTRACT --> CHUNK
    CHUNK --> EMBED
    EMBED --> STORE

    QUERY --> Q_EMBED
    Q_EMBED --> SEARCH
    SEARCH --> FILTER
    FILTER --> RERANK
    RERANK --> CONTEXT
```

---

## 2. Document Ingestion

### Upload Flow

```mermaid
sequenceDiagram
    participant User as Dashboard User
    participant API as NestJS API
    participant Storage as Supabase Storage
    participant Queue as BullMQ
    participant Worker as Processing Worker
    participant Chroma as ChromaDB

    User->>API: POST /knowledge/documents (file upload)
    API->>API: Validate file (type, size, tenant quota)
    API->>Storage: Upload file to /{tenantId}/knowledge/{docId}
    Storage-->>API: File URL
    API->>API: Create document record (status: processing)
    API->>Queue: Add to 'document-processing' queue
    API-->>User: 202 Accepted (processing)

    Queue->>Worker: Process document
    Worker->>Storage: Download file
    Worker->>Worker: Extract text
    Worker->>Worker: Chunk text
    Worker->>Worker: Generate embeddings (Gemini)
    Worker->>Chroma: Store chunks + embeddings
    Worker->>API: Update document status → ready
    API-->>User: WebSocket notification (document ready)
```

### Text Extraction

```typescript
// apps/api/src/modules/knowledge/processors/pdf.processor.ts

@Injectable()
export class PDFProcessor implements DocumentProcessor {
  async extract(fileBuffer: Buffer): Promise<ExtractedDocument> {
    const pdfData = await pdfParse(fileBuffer);
    
    return {
      text: pdfData.text,
      metadata: {
        pages: pdfData.numpages,
        info: pdfData.info,
      },
    };
  }
}

// apps/api/src/modules/knowledge/processors/csv.processor.ts

@Injectable()
export class CSVProcessor implements DocumentProcessor {
  async extract(fileBuffer: Buffer): Promise<ExtractedDocument> {
    const records = parse(fileBuffer.toString(), {
      columns: true,
      skip_empty_lines: true,
    });

    // Convert each row to a natural language description
    const textParts = records.map((row: Record<string, string>, idx: number) => {
      const fields = Object.entries(row)
        .map(([key, value]) => `${key}: ${value}`)
        .join(', ');
      return `Record ${idx + 1}: ${fields}`;
    });

    return {
      text: textParts.join('\n\n'),
      metadata: {
        rowCount: records.length,
        columns: Object.keys(records[0] || {}),
      },
    };
  }
}
```

---

## 3. Chunking Strategy

### Recursive Character Splitter with Semantic Boundaries

```typescript
// apps/api/src/modules/knowledge/rag/chunker.ts

@Injectable()
export class DocumentChunker {
  private readonly CHUNK_SIZE = 512;       // tokens
  private readonly CHUNK_OVERLAP = 64;     // tokens
  private readonly MIN_CHUNK_SIZE = 100;   // tokens

  /**
   * Split document text into semantically meaningful chunks
   */
  async chunk(text: string, metadata: DocumentMetadata): Promise<Chunk[]> {
    const chunks: Chunk[] = [];
    
    // Step 1: Split by semantic boundaries (priority order)
    const sections = this.splitBySections(text);
    
    for (const section of sections) {
      if (this.tokenCount(section.text) <= this.CHUNK_SIZE) {
        // Section fits in one chunk
        chunks.push(this.createChunk(section.text, {
          ...metadata,
          section: section.heading,
          chunkIndex: chunks.length,
        }));
      } else {
        // Split large section with overlap
        const subChunks = this.splitWithOverlap(section.text, section.heading, metadata, chunks.length);
        chunks.push(...subChunks);
      }
    }

    return chunks;
  }

  /**
   * Split text by semantic boundaries
   * Priority: headers > double newlines > single newlines > sentences > words
   */
  private splitBySections(text: string): Section[] {
    const sections: Section[] = [];
    
    // Try to split by markdown headers
    const headerPattern = /^#{1,3}\s+(.+)$/gm;
    const headerSplits = text.split(headerPattern);
    
    if (headerSplits.length > 1) {
      let currentHeading = 'Introduction';
      for (let i = 0; i < headerSplits.length; i++) {
        if (i % 2 === 1) {
          // This is a heading
          currentHeading = headerSplits[i].trim();
        } else {
          const content = headerSplits[i].trim();
          if (content) {
            sections.push({ heading: currentHeading, text: content });
          }
        }
      }
    } else {
      // No headers — split by paragraphs
      const paragraphs = text.split(/\n\n+/);
      for (const para of paragraphs) {
        if (para.trim()) {
          sections.push({ heading: 'Content', text: para.trim() });
        }
      }
    }

    return sections;
  }

  /**
   * Split a large section into chunks with overlap
   */
  private splitWithOverlap(
    text: string,
    heading: string,
    metadata: DocumentMetadata,
    startIndex: number,
  ): Chunk[] {
    const chunks: Chunk[] = [];
    const sentences = this.splitSentences(text);
    
    let currentChunk = '';
    let chunkIndex = startIndex;

    for (const sentence of sentences) {
      if (this.tokenCount(currentChunk + ' ' + sentence) > this.CHUNK_SIZE) {
        if (currentChunk) {
          chunks.push(this.createChunk(currentChunk.trim(), {
            ...metadata,
            section: heading,
            chunkIndex: chunkIndex++,
          }));

          // Keep overlap from end of current chunk
          const overlapText = this.getOverlapText(currentChunk, this.CHUNK_OVERLAP);
          currentChunk = overlapText + ' ' + sentence;
        } else {
          currentChunk = sentence;
        }
      } else {
        currentChunk += (currentChunk ? ' ' : '') + sentence;
      }
    }

    // Don't forget the last chunk
    if (currentChunk && this.tokenCount(currentChunk) >= this.MIN_CHUNK_SIZE) {
      chunks.push(this.createChunk(currentChunk.trim(), {
        ...metadata,
        section: heading,
        chunkIndex: chunkIndex,
      }));
    }

    return chunks;
  }

  private createChunk(text: string, metadata: ChunkMetadata): Chunk {
    return {
      id: generateUUID(),
      text,
      metadata,
      tokenCount: this.tokenCount(text),
    };
  }

  private tokenCount(text: string): number {
    // Approximate: 1 token ≈ 4 characters for English
    return Math.ceil(text.length / 4);
  }

  private splitSentences(text: string): string[] {
    return text.match(/[^.!?]+[.!?]+[\s]*/g) || [text];
  }

  private getOverlapText(text: string, tokenCount: number): string {
    const charCount = tokenCount * 4;
    return text.slice(-charCount);
  }
}
```

---

## 4. Embedding Strategy

```typescript
// apps/api/src/modules/knowledge/rag/embedder.ts

@Injectable()
export class EmbeddingService {
  private model: EmbeddingModel;

  constructor(
    private readonly configService: ConfigService,
    private readonly cacheService: CacheService,
  ) {
    const genAI = new GoogleGenerativeAI(configService.get('GEMINI_API_KEY'));
    this.model = genAI.getGenerativeModel({ model: 'text-embedding-004' });
  }

  /**
   * Generate embeddings for a batch of chunks
   */
  async embedChunks(chunks: Chunk[]): Promise<EmbeddedChunk[]> {
    const results: EmbeddedChunk[] = [];
    
    // Batch processing (max 100 per request)
    const batchSize = 100;
    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize);
      const texts = batch.map(c => c.text);
      
      const embeddings = await this.model.batchEmbedContents(
        texts.map(text => ({
          content: { parts: [{ text }] },
          taskType: 'RETRIEVAL_DOCUMENT',
        })),
      );

      for (let j = 0; j < batch.length; j++) {
        results.push({
          ...batch[j],
          embedding: embeddings.embeddings[j].values,
        });
      }
    }

    return results;
  }

  /**
   * Generate embedding for a single query
   */
  async embedQuery(query: string): Promise<number[]> {
    // Check cache first
    const cacheKey = `embed:query:${this.hashQuery(query)}`;
    const cached = await this.cacheService.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const result = await this.model.embedContent({
      content: { parts: [{ text: query }] },
      taskType: 'RETRIEVAL_QUERY',
    });

    const embedding = result.embedding.values;
    
    // Cache for 5 minutes
    await this.cacheService.setex(cacheKey, 300, JSON.stringify(embedding));

    return embedding;
  }
}
```

---

## 5. Tenant Isolation Strategy (ChromaDB)

```mermaid
graph TB
    subgraph ChromaDB ["ChromaDB Instance"]
        subgraph Collections ["Collections (per tenant per agent)"]
            C1["tenant_abc_agent_1"]
            C2["tenant_abc_agent_2"]
            C3["tenant_xyz_agent_1"]
        end
    end

    subgraph Metadata ["Chunk Metadata"]
        M1["tenantId: 'abc'<br/>agentId: 'agent_1'<br/>documentId: 'doc_123'<br/>section: 'Pricing'<br/>chunkIndex: 0<br/>source: 'pricing.pdf'"]
    end

    C1 --> M1
```

### Collection Naming Convention
```
Collection: tenant_{tenantId}_agent_{agentId}
```

### Why Per-Agent Collections?
- Each agent may have different knowledge bases
- Agent A (sales) has pricing docs
- Agent B (support) has troubleshooting docs
- Prevents cross-contamination of knowledge
- Easy to delete all knowledge for an agent

### ChromaDB Service

```typescript
// apps/api/src/modules/knowledge/rag/retriever.ts

@Injectable()
export class KnowledgeRetriever {
  private client: ChromaClient;

  constructor(private readonly configService: ConfigService) {
    this.client = new ChromaClient({
      path: configService.get('CHROMADB_URL'), // http://chromadb:8000
    });
  }

  /**
   * Get or create a tenant-scoped collection
   */
  private async getCollection(tenantId: string, agentId: string): Promise<Collection> {
    const collectionName = `tenant_${tenantId}_agent_${agentId}`;
    
    return this.client.getOrCreateCollection({
      name: collectionName,
      metadata: {
        tenantId,
        agentId,
        'hnsw:space': 'cosine', // Cosine similarity
      },
    });
  }

  /**
   * Store embedded chunks
   */
  async storeChunks(
    tenantId: string,
    agentId: string,
    chunks: EmbeddedChunk[],
  ): Promise<void> {
    const collection = await this.getCollection(tenantId, agentId);

    await collection.add({
      ids: chunks.map(c => c.id),
      embeddings: chunks.map(c => c.embedding),
      documents: chunks.map(c => c.text),
      metadatas: chunks.map(c => ({
        tenantId,
        agentId,
        documentId: c.metadata.documentId,
        section: c.metadata.section,
        chunkIndex: c.metadata.chunkIndex,
        source: c.metadata.source,
      })),
    });
  }

  /**
   * Retrieve relevant chunks for a query
   */
  async retrieve(
    tenantId: string,
    agentId: string,
    query: string,
    options: RetrievalOptions = {},
  ): Promise<RetrievalResult[]> {
    const collection = await this.getCollection(tenantId, agentId);
    const embedder = new EmbeddingService(this.configService, null);
    
    const queryEmbedding = await embedder.embedQuery(query);

    // Build metadata filter
    const whereFilter: any = { tenantId };
    if (options.documentId) {
      whereFilter.documentId = options.documentId;
    }

    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: options.topK || 5,
      where: whereFilter,
      include: ['documents', 'metadatas', 'distances'],
    });

    // Convert to result objects
    const retrievedChunks: RetrievalResult[] = results.ids[0].map((id, idx) => ({
      id,
      content: results.documents[0][idx],
      metadata: results.metadatas[0][idx],
      score: 1 - (results.distances[0][idx] || 0), // Convert distance to similarity
    }));

    // Apply MMR re-ranking for diversity
    if (options.useMmr !== false) {
      return this.mmrRerank(retrievedChunks, queryEmbedding, options.topK || 3);
    }

    return retrievedChunks.slice(0, options.topK || 3);
  }

  /**
   * Maximal Marginal Relevance re-ranking
   * Balances relevance with diversity to avoid redundant chunks
   */
  private mmrRerank(
    results: RetrievalResult[],
    queryEmbedding: number[],
    topK: number,
    lambda: number = 0.7, // 0.7 = 70% relevance, 30% diversity
  ): RetrievalResult[] {
    const selected: RetrievalResult[] = [];
    const remaining = [...results];

    while (selected.length < topK && remaining.length > 0) {
      let bestScore = -Infinity;
      let bestIdx = 0;

      for (let i = 0; i < remaining.length; i++) {
        const relevance = remaining[i].score;
        
        // Calculate max similarity to already selected chunks
        let maxSimilarity = 0;
        for (const sel of selected) {
          const sim = this.cosineSimilarity(
            remaining[i].content,
            sel.content,
          );
          maxSimilarity = Math.max(maxSimilarity, sim);
        }

        const mmrScore = lambda * relevance - (1 - lambda) * maxSimilarity;
        
        if (mmrScore > bestScore) {
          bestScore = mmrScore;
          bestIdx = i;
        }
      }

      selected.push(remaining[bestIdx]);
      remaining.splice(bestIdx, 1);
    }

    return selected;
  }

  /**
   * Delete all knowledge for a specific document
   */
  async deleteDocument(
    tenantId: string,
    agentId: string,
    documentId: string,
  ): Promise<void> {
    const collection = await this.getCollection(tenantId, agentId);
    
    await collection.delete({
      where: { documentId },
    });
  }

  /**
   * Delete entire agent knowledge base
   */
  async deleteAgentKnowledge(tenantId: string, agentId: string): Promise<void> {
    const collectionName = `tenant_${tenantId}_agent_${agentId}`;
    
    try {
      await this.client.deleteCollection({ name: collectionName });
    } catch (error) {
      // Collection may not exist
    }
  }
}
```

---

## 6. Metadata Strategy

### Chunk Metadata Schema

```typescript
interface ChunkMetadata {
  // Isolation
  tenantId: string;          // Tenant identifier
  agentId: string;           // Agent identifier
  
  // Document info
  documentId: string;        // Source document UUID
  source: string;            // Original filename
  documentType: string;      // 'pdf', 'txt', 'csv'
  
  // Chunk position
  section: string;           // Section heading
  chunkIndex: number;        // Position in document
  pageNumber?: number;       // PDF page number
  
  // Content info
  tokenCount: number;        // Chunk size in tokens
  language: string;          // Detected language
  
  // Timestamps
  ingestedAt: string;        // When the chunk was indexed
  documentUpdatedAt: string; // When source document was last modified
}
```

### Metadata-Based Filtering Examples

```typescript
// Query only from a specific document
await retriever.retrieve(tenantId, agentId, query, {
  documentId: 'doc_123',
  topK: 3,
});

// Query with section filter
await retriever.retrieve(tenantId, agentId, query, {
  sectionFilter: 'Pricing',
  topK: 3,
});
```

---

## 7. RAG Retrieval Flow (During Voice Call)

```mermaid
sequenceDiagram
    participant WE as Workflow Engine
    participant Cache as Redis Cache
    participant Embed as Embedding Service
    participant Chroma as ChromaDB
    participant Rerank as MMR Reranker

    WE->>Cache: Check cache for query
    alt Cache Hit
        Cache-->>WE: Cached chunks (< 5ms)
    else Cache Miss
        WE->>Embed: Generate query embedding
        Embed-->>WE: Query vector (768d)
        WE->>Chroma: Similarity search (top 5)
        Chroma-->>WE: 5 candidate chunks
        WE->>Rerank: MMR re-rank (top 3)
        Rerank-->>WE: 3 diverse, relevant chunks
        WE->>Cache: Cache results (TTL: 5 min)
    end
    
    WE->>WE: Format context for LLM
    Note over WE: Context = chunk1 + chunk2 + chunk3<br/>Max context: 2000 tokens
```

### RAG Cache Strategy

| Cache Key | Value | TTL | Purpose |
|-----------|-------|-----|---------|
| `rag:{tenantId}:{agentId}:{queryHash}` | Retrieved chunks | 5 min | Avoid re-querying ChromaDB for same question |
| `embed:query:{queryHash}` | Query embedding | 5 min | Avoid re-computing embedding |
| `rag:{tenantId}:{agentId}:stats` | Collection stats | 1 hour | Document count, chunk count |

---

## 8. Knowledge Base API

```typescript
// REST API Endpoints for Knowledge Management

// ═══ Document Management ═══
POST   /api/knowledge/documents          // Upload document
GET    /api/knowledge/documents          // List documents
GET    /api/knowledge/documents/:id      // Get document details
DELETE /api/knowledge/documents/:id      // Delete document + chunks

// ═══ Search / Query ═══
POST   /api/knowledge/query              // Query knowledge base
POST   /api/knowledge/query/preview      // Preview retrieval results (for testing)

// ═══ Agent Knowledge ═══
GET    /api/knowledge/agents/:agentId    // List knowledge for agent
POST   /api/knowledge/agents/:agentId/assign   // Assign document to agent
DELETE /api/knowledge/agents/:agentId/documents/:docId  // Remove from agent

// ═══ Statistics ═══
GET    /api/knowledge/stats              // Knowledge base statistics
```
