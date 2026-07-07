---
title: Factory Floor RAG
emoji: 🏭
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# **Maintenance Management System — Factory Floor RAG & Diagnostics Suite** 🏭🤖


**Maintenance Management System** is an advanced, industrial-grade **Retrieval-Augmented Generation (RAG)** system and maintenance diagnostics dashboard. Designed for factory floors, it transforms complex technical reference manuals and equipment documentation into interactive, machine-isolated knowledge bases. Technicians can chat with machines, extract automated checklists, log activities, and receive real-time system email notifications.

---

## **🚀 Key Features**

*   🔍 **Isolated Multi-Machine RAG**: Each piece of equipment has its own private database namespace. Ingested manual PDFs are processed, chunked, and stored separately by `machine_id` in Pinecone.
*   📸 **Adaptive Groq Vision OCR**: Automatically identifies scanned PDF pages and diagrams (pages with < 150 characters). It renders the page to a PNG in-memory, encodes it, and uses **Groq Vision (Llama 3.2 Vision)** to transcribe text offline without missing any scanned text.
*   ⚡ **Process-Based Background Ingestion**: Handles heavy PDF ingestion (OCR, chunking, embedding, vector database synchronization) in a separate OS process pool (`ProcessPoolExecutor`). This keeps the web server unblocked and responsive for all other users.
*   ⚡ **Hybrid Retrieval**: Combines semantic embeddings (**Pinecone** dense search with `BAAI/bge-large-en-v1.5` embeddings) and keyword precision (**BM25** sparse search) to locate manual reference materials.
*   🔝 **Cross-Encoder Reranking**: Integrates **FlashRank** to evaluate and sort context passages, ensuring the LLM receives the most relevant context.
*   🧠 **Automated Task & Alert Extraction**: Analyzes manual texts using **Groq (Llama 3.3 70B)** to automatically generate maintenance checklists and safety warnings.
*   📨 **Supabase Database-Backed Logging & Emails**: Technicians can log maintenance tasks. Completing tasks triggers HTML email alerts and updates the logs dynamically, with all records stored securely in **Supabase PostgreSQL**.
*   👤 **Keycloak / OpenRemote Tenant Isolation**: Dynamic user-isolated database views ensure that technicians only see and modify machines they have active access permissions to in the linked OpenRemote instance.

---

## **🏗️ System Architecture**

The application operates as a three-tier RAG-enabled system. Below is a detailed visual representation of the system architecture, core workflows, and pipelines.

### **1. Overall System Architecture & Data Flow**

```mermaid
graph TD
    %% Styling Definitions
    classDef client fill:#10b981,stroke:#047857,stroke-width:2px,color:#fff;
    classDef server fill:#f59e0b,stroke:#b45309,stroke-width:2px,color:#fff;
    classDef storage fill:#ec4899,stroke:#be185d,stroke-width:2px,color:#fff;
    classDef ai fill:#8b5cf6,stroke:#6d28d9,stroke-width:2px,color:#fff;

    %% Frontend Components
    UI[Custom/React Web App] ::: client
    Workspace[Machine Workspace] ::: client
    Chat[Chat Panel UI] ::: client
    History[History Drawer] ::: client

    %% Backend Services
    API[FastAPI Server] ::: server
    RAG[RAG Search Engine] ::: server
    Email[SMTP Email Service] ::: server

    %% AI Modules
    Groq[Groq Llama 3.3 LLM] ::: ai
    Embedder[SentenceTransformer - BAAI/bge-large-en-v1.5] ::: ai
    Pinecone[Pinecone Vector Database] ::: storage

    %% Storage Layer
    OpenRemote[(OpenRemote Postgres - Assets)] ::: storage
    Supabase[(Supabase Postgres - Machine States & Emails)] ::: storage

    %% Connections
    UI --> Workspace
    Workspace --> Chat
    Workspace --> History
    Chat <-->|"/chat API (SSE Stream)"| API
    API <--> RAG
    RAG <-->|Fetch Vector Chunks| Pinecone
    RAG <-->|Vector Embedding| Embedder
    API <-->|Generate Answer| Groq
    API <-->|Query Assets & Permissions| OpenRemote
    API <-->|Save Logs / Fetch Warnings| Supabase
    API <-->|Send Alerts & Save History| Supabase
    API <-->|Send Email Notifications| Email
```

---

### **2. Core RAG Workflows**

#### **A. Document Ingestion & Vector Indexing Pipeline**
When a technician uploads a PDF reference manual, it goes through an adaptive digestion process in a separate OS process:

```text
 [User Uploads PDF]
        │
        ▼ (Saves PDF synchronously to disk for instant UI display)
 [Standard PyMuPDF Text Extractor]
        │ (Runs in background ProcessPoolExecutor)
        ├──► (If normal text exists) ──► Extract Text ──┐
        │                                                ▼
        └──► (If Scanned/Images) ─────► Convert Page to PNG Image
                                                 │
                                                 ▼
                                     [Groq Llama 3.2 Vision OCR]
                                     (Transcribes text from image)
                                                 │
                                                 └───────► [Combine Text]
                                                                 │
                                                                 ▼
                                                       [Character Chunking]
                                                      (Size: 2000, Overlap: 400)
                                                                 │
                                                                 ▼
                                                       [Sentence Transformer]
                                                      (BAAI/bge-large-en-v1.5)
                                                                 │
                                                                 ▼
                                                         [Pinecone DB]
                                                    (Stored under namespace)
```

*   **Standard Text Parsing**: Extracts structured text directly from digital PDFs using `PyMuPDF`.
*   **Adaptive OCR Fallback**: For scanned documents or design blueprints, pages are rendered into in-memory PNG frames and transcribed with high-fidelity using the **Groq Llama 3.2 Vision API**.
*   **Overlapping Chunking**: Splits extracted manuals into 2,000-character segments with a 400-character overlap to keep complete procedural steps, diagrams, and tables intact.
*   **Vector Database Persistence**: Generates 1024-dimensional dense vectors using `BAAI/bge-large-en-v1.5` and stores them in isolated namespaces in Pinecone based on `machine_id`.

#### **B. Semantic Retrieval & Query Pipeline**
When a user asks a question in the chat panel, context is fetched and ranked before the LLM generates the stream:

```text
 User Types: "What is critical speed interval?"
                    │
                    ▼
         [HuggingFace Embedder] ───────► (Convert query to Vector)
                    │
                    ▼
        [Pinecone Semantic Search] <────► (Find top semantic matches)
                    │
                    ▼
       [Flashrank Hybrid Reranker] ────► (Re-orders chunks for highest accuracy)
                    │
                    ▼
        [Prompt Construct & Context] ──► (Combine System Instructions + Manual Context + Chat History)
                    │
                    ▼
           [Groq Llama 3.3 LLM] ───────► (Generates final answer)
                    │
                    ▼
          [Server-Sent Events (SSE)] ──► (Streams text token-by-token to React UI)
```

*   **Hybrid Search**: Merges vector index results (semantic match) with BM25 index matching (exact keyword lookup) to capture correct parts, limits, and values.
*   **Flashrank Reranking**: Leverages lightweight Cross-Encoders to score candidate documents, weeding out irrelevant hits and matching key safety instructions.
*   **Real-time Streaming**: Groq's Llama 3.3 model processes the query along with the prioritized manual context, streaming the response via Server-Sent Events (SSE) directly to the web client.

---

### **3. Tenant Isolation & Permissions Sync**
Dynamic user-specific access control checks prevent unauthorized viewing:

*   **OpenRemote Sync**: Queries the OpenRemote database dynamically to search for the `'Maintenance Management System'` parent ID, fetching only the child assets that the current `user_id` has access permissions to.
*   **Obsolete Machine Cleanup**: Synchronizes changes automatically. If a machine's access is removed or deleted in OpenRemote, the backend detects the change, purges the cache for that user from Supabase, and clears it from the user's dashboard view.

---

## **🛠️ Tech Stack**

### **Backend**
*   **Framework**: FastAPI (Python 3.10+)
*   **Vector Search & Database**: Pinecone Database (Namespace-isolated)
*   **Keyword Matcher**: Rank-BM25 (`BM25Okapi`)
*   **Embeddings**: Sentence-Transformers (`BAAI/bge-large-en-v1.5`)
*   **PDF Extraction & OCR**: PyMuPDF (`fitz`), `pypdf`, and Groq Vision Multimodal API
*   **Reranker**: FlashRank
*   **Inference API**: Groq Cloud API (Llama 3.3 70B Versatile)
*   **Primary Database**: Supabase PostgreSQL

### **Frontend**
*   **Framework**: React (Vite, Javascript)
*   **Styling**: Vanilla CSS (Premium Glassmorphism Design System)
*   **Streaming**: Server-Sent Events (SSE) for word-by-word streaming responses

---

## **📂 Codebase Structure**

```text
Maintenance Management System/
├── backend/
│   ├── config.py               # Application configurations (Groq models, SMTP, chunk settings)
│   ├── database.py             # Supabase & OpenRemote DB Adapter (Auto-migrations & queries)
│   ├── email_service.py        # Automated email dispatcher and Supabase transaction logging
│   ├── main.py                 # FastAPI Application routes, background tasks & controllers
│   ├── rag_engine.py           # Ingestion, OCR fallback, hybrid search, and streaming RAG
│   ├── requirements.txt        # Python dependency manifest
├── frontend/
│   ├── src/
│   │   ├── components/         
│   │   │   ├── ChatPanel/      # Conversational UI, RAG drawer, and citation rendering
│   │   │   ├── ConfirmModal/   # Reusable confirmation dialog components
│   │   │   ├── MachineWorkspace/# Left-pillar maintenance workflows and checklist forms
│   │   │   ├── Sidebar/        # Equipment navigation list
│   │   │   └── Dashboard/      # Unified factory status widgets
│   │   ├── App.jsx             # Main router and theme coordinator
│   │   └── index.css           # Premium styling tokens and variables
│   │   └── main.jsx            # React entrypoint
│   ├── vite.config.js          # Vite config with API proxy targets
│   └── package.json            # Node dependency manifest
└── README.md                   # Project documentation (This file)
```

---

## **🚀 Getting Started**

### **1. Set Up the Database Tables (Supabase)**
Create the following tables in your Supabase database using the SQL Editor:

```sql
-- Table: machine_states
CREATE TABLE machine_states (
    id VARCHAR,
    user_id VARCHAR NOT NULL DEFAULT 'global',
    status VARCHAR DEFAULT 'Operational',
    health_score INT DEFAULT 90,
    last_maintenance VARCHAR,
    upcoming_tasks JSONB DEFAULT '[]'::jsonb,
    history_logs JSONB DEFAULT '[]'::jsonb,
    safety_alerts JSONB DEFAULT '[]'::jsonb,
    PRIMARY KEY (id, user_id)
);

-- Table: sent_emails
CREATE TABLE sent_emails (
    id VARCHAR PRIMARY KEY,
    recipient VARCHAR,
    sender VARCHAR,
    subject VARCHAR,
    timestamp VARCHAR,
    body_html TEXT,
    simulated BOOLEAN,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### **2. Set Up the Backend**

1.  Navigate to the `backend` directory:
    ```bash
    cd backend
    ```
2.  Create and activate a virtual environment:
    ```bash
    python -m venv .venv
    # On Windows:
    .venv\Scripts\activate
    # On macOS/Linux:
    source .venv/bin/activate
    ```
3.  Install dependencies:
    ```bash
    pip install -r requirements.txt
    ```
4.  Configure environment variables by creating a `.env` file in the `backend/` directory:
    ```env
    GROQ_API_KEY=your_groq_api_key_here
    
    # Supabase PostgreSQL Connection
    DATABASE_URL=postgresql://postgres.xxx:xxx@aws-0-us-east-1.pooler.supabase.com:6543/postgres
    
    # OpenRemote PostgreSQL Connection
    OPENREMOTE_URL=postgresql://postgres.xxx:xxx@openremote-db:5432/postgres
    
    # (Optional) SMTP Server for Live Email Alerts
    SMTP_SERVER=smtp.gmail.com
    SMTP_PORT=587
    SMTP_USER=your_email@gmail.com
    SMTP_PASSWORD=your_app_password
    SMTP_FROM=alerts@factory.com
    NOTIFICATION_EMAIL=manager@factory.com
    ```
5.  Start the FastAPI backend server:
    ```bash
    python -m uvicorn main:app --reload
    ```
    *The server will run on `http://127.0.0.1:8000`.*

---

### **3. Set Up the Frontend**

1.  Navigate to the `frontend` directory:
    ```bash
    cd ../frontend
    ```
2.  Install packages:
    ```bash
    npm install
    ```
3.  Launch the development server:
    ```bash
    npm run dev
    ```
    *Open the dashboard at the local address printed by Vite (typically `http://localhost:5173`). Vite is configured to proxy `/api`, `/chat`, and `/ingest` to `http://127.0.0.1:8000`.*

---

## **📊 Core API Endpoints**

### **AI & RAG Operations**
*   `POST /ingest?machine_id={id}`: Ingest PDF manuals in a separate OS process (triggers OCR automatically for image/scanned pages).
*   `POST /chat`: Stream RAG response for the selected machine.
*   `GET /documents?machine_id={id}`: List all manuals ingested for a machine.
*   `DELETE /documents/{filename}?machine_id={id}`: Remove a manual from the index.

### **Diagnostics & Machine Logs**
*   `GET /api/machines?user_id={id}`: Fetch user-authorized machines, their health scores, and statuses.
*   `POST /api/machines/{machine_id}/logs?user_id={id}`: Log a new maintenance activity.
*   `DELETE /api/machines/{machine_id}/logs/{log_id}?user_id={id}`: Remove a maintenance log.
*   `GET /api/emails`: View email transaction logs stored in Supabase.
*   `DELETE /api/emails`: Clear all email logs from the database.

### **LLM Automation**
*   `POST /api/machines/{machine_id}/extract-tasks?user_id={id}`: Run Llama 3.3 to extract checklists from manuals.
*   `POST /api/machines/{machine_id}/extract-alerts?user_id={id}`: Run Llama 3.3 to extract critical limits and warnings.

---

Developed with ❤️ for factory safety and smart maintenance automation.
#   M a i n t e n e n a n c e - M a n a g e m e n t - R A G  
 