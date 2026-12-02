# CampusLens

**AI-powered campus lost & found platform** built with the MERN stack, Socket.IO, Cloudinary, and a CPU-friendly FastAPI ML microservice (`clip-ViT-B-32`, `all-MiniLM-L6-v2`, OpenCV, and KMeans).

CampusLens replaces fragmented WhatsApp groups with a fast, visual-first recovery workflow: snap a photo to auto-tag category and dominant colours in under 60 seconds, retrieve ranked lost/found matches using hybrid visual + semantic embeddings, and verify true ownership through a private hidden-detail challenge before handover.

---

## Key Features

- **Under-60s Reporting & Quality Gate (`F2`, `F3`, `F4`)**: Upload up to 4 photos; OpenCV Laplacian variance & resolution checks reject blurry/tiny images, CLIP zero-shot classification predicts category with confidence, and KMeans (`k=3`) pre-fills dominant named colours.
- **Hybrid Smart Matching (`F5`)**: Combines `clip-ViT-B-32` (`512-d`) visual similarity, `all-MiniLM-L6-v2` (`384-d`) semantic text similarity, category match, and campus zone match (`0.55·I + 0.30·T + 0.10·C + 0.05·L`), with weight rescaling when photos are omitted.
- **Atlas Vector Search + Local Fallback**: Uses MongoDB Atlas `$vectorSearch` in production (`docs/atlas-vector-index.json`) and transparently falls back to in-process cosine similarity on local MongoDB.
- **Natural-Language Search (`F6`)**: Search queries such as `"black wallet near library"` combine CLIP text-to-image and MiniLM text-to-text embeddings.
- **Hidden-Detail Ownership Verification (`F7`)**: Finders enter a private detail (`select: false`, never serialized to clients). Claimants answer a generic prompt (max 3 attempts); MiniLM similarity `>= 0.60` flags the claim `likely_valid`.
- **Real-Time Notifications & Admin Analytics (`F8`, `F9`, `F10`)**: Socket.IO instant alerts + optional SMTP emails, item expiry cron, moderation queue, and Recharts analytics dashboard.
- **Graceful ML Degradation**: If the ML service is temporarily offline or cold-starting, reports are still saved and a background cron retries embeddings and matching automatically.

---

## Architecture

```mermaid
flowchart LR
    U["React 18 + Vite + Tailwind\n(Vercel)"] -->|REST + JWT + Socket.IO| API["Express API + Cron\n(Render)"]
    API -->|Mongoose + $vectorSearch| DB[("MongoDB Atlas\n(or local mongod)")]
    API -->|Images| CL["Cloudinary\n(or local disk fallback)"]
    API -->|HTTPS + x-api-key| ML["FastAPI ML Service\nCLIP + MiniLM + OpenCV\n(Hugging Face Docker Space)"]
    API -->|Socket.IO + SMTP| U
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend (`client/`)** | React 18, Vite, Tailwind CSS, React Router, TanStack Query, Axios, React Hook Form + Zod, Recharts, Socket.IO Client, Vitest + Testing Library |
| **Backend (`server/`)** | Node 20+, Express, Mongoose, Zod, JWT + httpOnly refresh cookies, bcrypt, Helmet, CORS, Rate Limiting, Multer, Cloudinary, Socket.IO, Nodemailer, Pino, node-cron, Jest + Supertest |
| **ML Service (`ml-service/`)** | Python 3.11+, FastAPI, Uvicorn, `sentence-transformers` (`clip-ViT-B-32`, `all-MiniLM-L6-v2`), PyTorch CPU, OpenCV headless, scikit-learn, Pillow, pytest, Ruff |
| **Database & Ops** | MongoDB / Atlas Vector Search, Docker + Docker Compose, GitHub Actions CI |

---

## Screenshots

### Landing & Semantic Search (Light Mode)
![CampusLens Landing Page](docs/screenshots/landing-light.png)

### Report Found Item & Live AI Auto-Tagging (Dark Mode)
![CampusLens Report Found Page](docs/screenshots/report-found-dark.png)

### Admin Analytics & Moderation Queue
![CampusLens Admin Dashboard](docs/screenshots/admin-analytics.png)

---

## Local Setup

### Option 1 — Docker Compose (Full Stack + Seeded Data)
```bash
docker compose up --build
```
Services start on:
- **Client**: `http://localhost:5173`
- **Server API**: `http://localhost:5000`
- **ML Service**: `http://localhost:7860`
- **MongoDB**: `mongodb://localhost:27017/campuslens`

### Option 2 — Manual Local Development
1. **ML Service**:
   ```bash
   cd ml-service
   python -m venv .venv
   # Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
   pip install --index-url https://download.pytorch.org/whl/cpu torch
   pip install -r requirements.txt
   cp .env.example .env
   uvicorn app.main:app --host 127.0.0.1 --port 7860
   ```
2. **Server API** (requires MongoDB running on `127.0.0.1:27017`):
   ```bash
   cd server
   npm install
   cp .env.example .env
   npm run seed
   npm run dev
   ```
3. **Frontend**:
   ```bash
   cd client
   npm install
   cp .env.example .env
   npm run dev
   ```

### Demo Accounts (Created by `npm run seed`)
| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@campuslens.edu` | `AdminPass123!` |
| **Student (Alice)** | `alice@campuslens.edu` | `StudentPass123!` |
| **Student (Bob)** | `bob@campuslens.edu` | `StudentPass123!` |

---

## Environment Variables

Each service ships with a complete `.env.example`:
- [`client/.env.example`](client/.env.example) (`VITE_API_URL`, `VITE_SOCKET_URL`)
- [`server/.env.example`](server/.env.example) (Database, JWT secrets, ML service, matching weights/thresholds, Cloudinary, optional SMTP)
- [`ml-service/.env.example`](ml-service/.env.example) (`ML_API_KEY`, model names, category labels, blur & resolution thresholds)

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the full variable-by-variable table and step-by-step free-tier deployment guide (Atlas → Cloudinary → Hugging Face Space → Render → Vercel).

---

## API Reference (`/api/v1`)

| Group | Method & Path | Description |
| --- | --- | --- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Registration (with optional `ALLOWED_EMAIL_DOMAIN`), JWT access + httpOnly refresh cookie |
| **Items** | `POST /items`, `GET /items`, `GET /items/:id`, `PATCH /items/:id`, `DELETE /items/:id`, `POST /items/analyze-image` | Item CRUD, up to 4 images, live blur gate + CLIP/KMeans auto-tagging |
| **Search** | `GET /search?q=` | Semantic hybrid search (CLIP text-to-image + MiniLM text-to-text) with keyword fallback |
| **Matches** | `GET /items/:id/matches`, `POST /matches/:id/dismiss` | Ranked candidate matches with visual/text/category/zone score breakdown |
| **Claims** | `POST /items/:id/claims`, `GET /claims/mine`, `GET /items/:id/claims`, `PATCH /claims/:id` | Hidden-detail semantic verification (3-attempt limit) and handover approval |
| **Notifications** | `GET /notifications`, `PATCH /notifications/:id/read` | In-app notifications synced with Socket.IO |
| **Admin** | `GET /admin/stats`, `GET /admin/queue`, `PATCH /admin/items/:id` | Recovery KPIs, chart time-series, and moderation actions (`admin` role) |
| **System** | `GET /health` (also `/api/v1/health`) | Service + DB readiness probe |

**ML Service Internal Endpoints** (protected by `x-api-key`):
`GET /health`, `POST /embed/image`, `POST /embed/text`, `POST /analyze/image`, `POST /similarity/text`.

---

## AI/ML Design & Real Evaluation Results

Measured directly via `python eval/evaluate_matcher.py` on CPU (`clip-ViT-B-32` + `all-MiniLM-L6-v2`) across **64 synthetic lost/found pairs** spanning 8 item categories (`wallet`, `bottle`, `electronics`, `bag`, `book`, `keys`, `accessories`, `clothing`), 4 primary colours, and 2 distinct intra-category variants per `(category, color)` with rotated/brightness-shifted/blurred found photos and paraphrased descriptions (full breakdown in [`docs/EVALUATION.md`](docs/EVALUATION.md)):

| Metric | Measured Result | PRD Goal |
| --- | --- | --- |
| Synthetic pairs evaluated | **64** | `>= 60` |
| Top-1 Accuracy | **98.44%** | — |
| Top-3 Accuracy | **100.0%** | `>= 80%` (G2) |
| Mean Reciprocal Rank (MRR) | **0.9922** | — |
| Mean embedding latency (CPU) | **153.25 ms** | — |
| p95 embedding latency (CPU) | **292.99 ms** | `< 3000 ms` (G4) |

---

## Running Tests & Linting

```bash
# ML Service (from ml-service/)
ruff check .
pytest -v
python eval/evaluate_matcher.py

# Server (from server/, requires MongoDB on 127.0.0.1:27017)
npm run lint
npm test

# Client (from client/)
npm run lint
npm test
npm run build
```

---

## Troubleshooting

- **ML service returns `503`**: Model weights may still be loading on cold start, or `ML_API_KEY` mismatches between `server` and `ml-service`. Reports still save with `embeddingStatus: "failed"` and are automatically retried every 2 minutes by the scheduler.
- **CORS error in browser**: Ensure `CLIENT_URL` in `server/.env` matches the exact browser origin (e.g., `http://localhost:5173` or `https://your-app.vercel.app`).
- **Local MongoDB without Atlas Vector Search**: Keep `USE_ATLAS_VECTOR_SEARCH=false` in `server/.env`; CampusLens automatically computes cosine similarity in process.
- **Cloudinary disabled in dev**: Leave `CLOUDINARY_*` blank in `server/.env` to use automatic local disk storage under `server/uploads/`.

---

## Additional Documentation

- [`PRD.md`](PRD.md) — Product Requirements Document
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — Engineering & Architecture Decisions
- [`docs/EVALUATION.md`](docs/EVALUATION.md) — Full ML Evaluation Metrics & Confusion Summary
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Free-Tier Deployment Guide (Atlas, Cloudinary, HF Spaces, Render, Vercel)
- [`docs/atlas-vector-index.json`](docs/atlas-vector-index.json) — MongoDB Atlas Vector Search Index Definitions
