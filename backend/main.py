"""
RAG Agent — FastAPI Backend (No Tool Calling)
==============================================
Retrieval is done manually before every LLM call.
Works with any Groq model — no tool calling bugs.
"""

import os
import json
import pickle
import asyncio
from pathlib import Path
from typing import Optional

import numpy as np
import faiss
from groq import Groq
from sentence_transformers import SentenceTransformer
from pypdf import PdfReader
from dotenv import load_dotenv
from rank_bm25 import BM25Okapi
from flashrank import Ranker, RerankRequest

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

# ── Config ────────────────────────────────────────────────────────────────────
load_dotenv()
GROQ_API_KEY  = os.getenv("GROQ_API_KEY", "your-groq-key")
CHAT_MODEL    = "llama-3.3-70b-versatile"
CHUNK_SIZE    = 600
CHUNK_OVERLAP = 100
TOP_K         = 10
RERANK_K      = 5
STORE_DIR     = Path(".rag_store")
INDEX_FILE    = STORE_DIR / "index.faiss"
META_FILE     = STORE_DIR / "meta.pkl"
BM25_FILE     = STORE_DIR / "bm25.pkl"

chat_client = Groq(api_key=GROQ_API_KEY)
embedder    = SentenceTransformer("all-MiniLM-L6-v2")
ranker      = Ranker()
app         = FastAPI(title="AbstractIQ API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ══════════════════════════════════════════════════════════════════════════════
# Vector Store Helpers
# ══════════════════════════════════════════════════════════════════════════════

def load_store():
    if INDEX_FILE.exists() and META_FILE.exists():
        index = faiss.read_index(str(INDEX_FILE))
        with open(META_FILE, "rb") as f:
            meta = pickle.load(f)
        bm25 = None
        if BM25_FILE.exists():
            with open(BM25_FILE, "rb") as f:
                bm25 = pickle.load(f)
        return index, meta, bm25
    return None, [], None


def save_store(index, meta, bm25):
    STORE_DIR.mkdir(exist_ok=True)
    faiss.write_index(index, str(INDEX_FILE))
    with open(META_FILE, "wb") as f:
        pickle.dump(meta, f)
    if bm25 is not None:
        with open(BM25_FILE, "wb") as f:
            pickle.dump(bm25, f)


def embed(texts: list[str]) -> np.ndarray:
    vectors = embedder.encode(texts, normalize_embeddings=True)
    return vectors.astype("float32")


def get_filename(chunk: dict) -> str:
    return chunk.get("filename") or chunk.get("source", "Unknown")


def retrieve(query: str, index, meta: list[dict], bm25) -> list[dict]:
    if index is None or not meta:
        return []

    # ── Semantic search ──
    q_vec = embed([query])
    faiss.normalize_L2(q_vec)
    _, v_indices = index.search(q_vec, min(TOP_K * 2, index.ntotal))

    fusion_scores = {}
    for rank, idx in enumerate(v_indices[0]):
        if idx >= 0:
            fusion_scores[int(idx)] = fusion_scores.get(int(idx), 0) + 1 / (rank + 60)

    # ── BM25 keyword search ──
    if bm25 is not None:
        tokenized_query = query.lower().split()
        bm25_scores  = bm25.get_scores(tokenized_query)
        bm25_top     = min(TOP_K * 2, len(meta))
        bm25_indices = np.argsort(bm25_scores)[-bm25_top:][::-1]
        for rank, idx in enumerate(bm25_indices):
            fusion_scores[int(idx)] = fusion_scores.get(int(idx), 0) + 1 / (rank + 60)

    top_fused  = sorted(fusion_scores.items(), key=lambda x: x[1], reverse=True)[:TOP_K]
    candidates = [{"id": idx, **meta[idx]} for idx, _ in top_fused if idx < len(meta)]

    if not candidates:
        return []

    # ── Reranking ──
    passages = [{"id": c["id"], "text": c["text"], "meta": c} for c in candidates]
    request  = RerankRequest(query=query, passages=passages)
    reranked = ranker.rerank(request)

    results = []
    for r in reranked[:RERANK_K]:
        results.append({
            "id":       int(r.get("id", 0)),
            "text":     r["text"],
            "filename": get_filename(r.get("meta", {})),
            "score":    float(r.get("score", 0.0)),
        })
    return results


# ══════════════════════════════════════════════════════════════════════════════
# Ingestion
# ══════════════════════════════════════════════════════════════════════════════

def extract_text(file_bytes: bytes) -> str:
    import io
    reader = PdfReader(io.BytesIO(file_bytes))
    pages  = []
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        pages.append(f"[Page {i+1}]\n{text.strip()}")
    return "\n\n".join(pages)


def chunk_text(text: str, filename: str) -> list[dict]:
    chunks = []
    start  = 0
    while start < len(text):
        end   = start + CHUNK_SIZE
        chunk = text[start:end].strip()
        if chunk:
            chunks.append({"text": chunk, "filename": filename})
        start += CHUNK_SIZE - CHUNK_OVERLAP
    return chunks


@app.post("/ingest")
async def ingest(files: list[UploadFile] = File(...)):
    index, meta, _ = load_store()
    ingested = []

    for file in files:
        if not file.filename.lower().endswith(".pdf"):
            raise HTTPException(400, f"{file.filename} is not a PDF")

        content = await file.read()
        if len(content) > 50 * 1024 * 1024:
            raise HTTPException(400, "File too large (max 50 MB)")

        text = extract_text(content)
        if not text.strip():
            continue

        chunks = chunk_text(text, file.filename)
        if not chunks:
            continue

        vectors = embed([c["text"] for c in chunks])
        faiss.normalize_L2(vectors)

        dim = vectors.shape[1]
        if index is None:
            index = faiss.IndexFlatIP(dim)
        elif index.d != dim:
            raise HTTPException(500, "Embedding dimension mismatch. Clear the store first.")

        index.add(vectors)
        meta.extend(chunks)
        ingested.append({"filename": file.filename, "chunks": len(chunks)})

    if index is not None and meta:
        tokenized_corpus = [c["text"].lower().split() for c in meta]
        bm25 = BM25Okapi(tokenized_corpus)
        save_store(index, meta, bm25)

    return {"ingested": ingested, "total_chunks": index.ntotal if index else 0}


# ══════════════════════════════════════════════════════════════════════════════
# Documents
# ══════════════════════════════════════════════════════════════════════════════

@app.get("/documents")
async def list_documents():
    _, meta, _ = load_store()
    sources = {}
    for chunk in meta:
        fn = get_filename(chunk)
        sources[fn] = sources.get(fn, 0) + 1
    docs = [{"filename": k, "chunks": v} for k, v in sources.items()]
    return {"documents": docs, "total_chunks": len(meta)}


@app.delete("/documents")
async def clear_documents():
    for f in [INDEX_FILE, META_FILE, BM25_FILE]:
        if f.exists():
            f.unlink()
    return {"message": "Vector store cleared"}


@app.delete("/documents/{filename:path}")
async def delete_document(filename: str):
    index, meta, _ = load_store()
    if not meta:
        raise HTTPException(404, "No documents found")

    keep     = [i for i, c in enumerate(meta) if get_filename(c) != filename]
    removed  = len(meta) - len(keep)
    if removed == 0:
        raise HTTPException(404, f"Document '{filename}' not found")

    new_meta = [meta[i] for i in keep]

    if new_meta:
        vectors   = embed([c["text"] for c in new_meta])
        faiss.normalize_L2(vectors)
        new_index = faiss.IndexFlatIP(vectors.shape[1])
        new_index.add(vectors)
        new_bm25  = BM25Okapi([c["text"].lower().split() for c in new_meta])
        save_store(new_index, new_meta, new_bm25)
    else:
        await clear_documents()

    return {"message": f"Deleted '{filename}'", "removed_chunks": removed}


# ══════════════════════════════════════════════════════════════════════════════
# Agentic Chat — Manual RAG (no tool calling)
# ══════════════════════════════════════════════════════════════════════════════

SYSTEM_PROMPT = """You are AbstractIQ, a high-performance research assistant. You will be given relevant passages from uploaded PDF documents.

Your job:
- Answer the user's question using ONLY the provided context passages.
- Always cite your sources as [Source: filename].
- If the answer is not found in the passages, say: "AbstractIQ could not find this in the uploaded documents."
- Be concise, accurate, and well-structured.
"""


class ChatRequest(BaseModel):
    message: str
    history: list[dict] = []


async def sse_event(data: dict) -> str:
    return f"data: {json.dumps(data, default=str)}\n\n"


async def agent_stream(message: str, history: list[dict]):
    index, meta, bm25 = load_store()

    if index is None or index.ntotal == 0:
        yield await sse_event({"type": "error", "content": "No documents uploaded. Please upload PDFs first."})
        return

    # ── Step 1: Retrieve relevant chunks ──
    yield await sse_event({"type": "searching", "query": message})
    await asyncio.sleep(0)

    results = retrieve(message, index, meta, bm25)

    yield await sse_event({
        "type":  "retrieved",
        "query": message,
        "count": len(results),
        "data":  results,
    })
    await asyncio.sleep(0)

    if not results:
        yield await sse_event({"type": "token", "content": "I couldn't find relevant information in the uploaded documents."})
        yield await sse_event({"type": "done", "content": ""})
        return

    # ── Step 2: Build context from retrieved chunks ──
    context = "\n\n---\n\n".join(
        f"[Source: {r['filename']} | chunk {r['id']}]\n{r['text']}"
        for r in results
    )

    # ── Step 3: Build messages with context injected ──
    rag_user_message = f"""Context passages from uploaded documents:

{context}

---

User question: {message}

Answer based only on the context above."""

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]

    # Include chat history (without context injection — keep it clean)
    for h in history:
        messages.append(h)

    messages.append({"role": "user", "content": rag_user_message})

    # ── Step 4: Stream the LLM response ──
    try:
        stream = chat_client.chat.completions.create(
            model=CHAT_MODEL,
            messages=messages,
            stream=True,
            max_tokens=4096,
            temperature=0.2,   # lower = more factual
        )

        full_answer = ""
        for chunk in stream:
            delta = chunk.choices[0].delta.content or ""
            if delta:
                full_answer += delta
                yield await sse_event({"type": "token", "content": delta})
                await asyncio.sleep(0)

        yield await sse_event({"type": "done", "content": full_answer})

    except Exception as e:
        err = str(e)
        if "rate_limit" in err.lower() or "429" in err:
            yield await sse_event({"type": "error", "content": "Rate limit reached. Please wait 1–2 minutes and try again."})
        else:
            yield await sse_event({"type": "error", "content": f"Groq Error: {err}"})


@app.post("/chat")
async def chat(req: ChatRequest):
    return StreamingResponse(
        agent_stream(req.message, req.history),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )