# KantaSwara — ChromaDB Collection Design

> Vector database design for RAG with tenant-namespaced isolation.

---

## Collections

### kb_{orgId} — Knowledge Base
- **Purpose:** Document chunks for RAG-powered responses
- **Embedding:** Gemini `models/embedding-001` (768 dimensions)
- **Chunking:** 500 tokens, 50 token overlap
- **HNSW:** space=cosine, construction_ef=200, search_ef=100, M=16
- **Metadata:** `{ document_id, document_name, file_type, chunk_index, page_number, section, agent_ids[], created_at }`

### faq_{orgId} — FAQ Pairs
- **Purpose:** Direct Q&A matching for common questions
- **HNSW:** space=cosine, construction_ef=128, search_ef=64
- **Metadata:** `{ answer, category, agent_ids[], priority, active }`
- **Matching:** Use direct answer if distance < 0.3

### intent_{orgId} — Intent Training
- **Purpose:** Few-shot intent classification examples
- **HNSW:** space=cosine, construction_ef=128, search_ef=50
- **Metadata:** `{ intent, agent_id, workflow_id, target_node_key, confidence_threshold }`

## Tenant Isolation
- Each org gets **dedicated collections** with orgId prefix
- On tenant creation: create all 3 collections
- On tenant deletion: drop all 3 collections
- On document deletion: `collection.delete(where={"document_id": docId})`

## Query Patterns
- RAG: `query(query_texts=[utterance], n_results=5, where={"agent_ids": {"$contains": agentId}})`
- FAQ: `query(query_texts=[question], n_results=3, where={"active": True})`
- Intent: `query(query_texts=[utterance], n_results=5, where={"agent_id": agentId})`
