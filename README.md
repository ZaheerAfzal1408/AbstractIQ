# **AbstractIQ — High-Performance AI Research Assistant** 🚀

**AbstractIQ** is an advanced **RAG (Retrieval-Augmented Generation)** system designed to transform your static research papers and PDF documents into interactive, searchable knowledge bases. Built for speed and accuracy, it leverages hybrid search and reranking to provide precise answers with direct citations.

---

### **🚀 Key Features**
*   🔍 **Advanced Hybrid Search**: Combines the semantic power of **FAISS (Vector Search)** with the keyword precision of **BM25**.
*   ⚡ **Sub-Second Inference**: Powered by **Groq (Llama 3.3 70B)** for near-instant responses.
*   🔝 **FlashRank Reranking**: Utilizes a cross-encoder reranker to ensure the most relevant context is always used by the LLM.
*   🔗 **Smart Citations**: Every answer includes direct source links back to the original PDF and page metadata.
*   🌊 **Real-Time Streaming**: Implemented with **Server-Sent Events (SSE)** for a smooth, interactive chat experience.
*   ✨ **Premium UI/UX**: A modern, responsive **Glassmorphism** interface built with React & Vite.

---

### **🛠 Tech Stack**
*   **Backend**: FastAPI, Python, PyPDF
*   **AI Engine**: Sentence Transformers (`all-MiniLM-L6-v2`), FlashRank, Groq Cloud API
*   **Vector Engine**: FAISS (Facebook AI Similarity Search)
*   **Frontend**: React.js, Vite, Vanilla CSS (Glassmorphism)
*   **Communication**: Server-Sent Events (SSE) for token-by-token streaming

---

### **🧠 How It Works (RAG Pipeline)**
1.  **Ingestion**: PDFs are extracted, chunked, and embedded into a high-dimensional vector space.
2.  **Indexing**: Chunks are stored in a FAISS vector index and a BM25 keyword index for dual-mode lookup.
3.  **Retrieval**: When a query is asked, the system fetches candidate chunks from both indices and fuses them.
4.  **Reranking**: **FlashRank** evaluates these candidates and picks the top 5 most relevant pieces of information.
5.  **Generation**: The context is injected into a specialized prompt and sent to **Llama 3.3** via Groq for final generation.

---

### **🚀 Getting Started**

**1. Clone the repository**
```bash
git clone https://github.com/ZaheerAfzal1408/AbstractIQ.git
cd AbstractIQ
```

**2. Setup Backend**
```bash
cd backend
# Create and activate virtual environment (.venv)
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

pip install -r requirements.txt
# Add your GROQ_API_KEY in a .env file
python -m uvicorn main:app --reload
```

**3. Setup Frontend**
```bash
cd frontend
npm install
npm run dev
```

---

### **🛡 License**
Licensed under the [MIT License](LICENSE).

---

Developed with ❤️ for the research community by an **MS AI Student**.
