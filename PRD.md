# CampusLens — Product Requirements Document

## 1. Overview
Campus lost-and-found today means WhatsApp groups, scattered posts and no way to search by what an item looks like. CampusLens lets students report lost or found items with photos. A deep-learning pipeline matches them by visual and semantic similarity, auto-tags uploads, and verifies ownership through a hidden-detail question before an item is handed over.

### Goals
- **G1**: Report an item in under 60 seconds, with category and colours pre-filled by AI.
- **G2**: Top-3 match accuracy of at least 80% on the bundled synthetic evaluation set (measure it and report the real number in the README).
- **G3**: Full deployment on free tiers (Vercel, Render, Hugging Face Spaces, Atlas, Cloudinary).
- **G4**: ML service p95 latency under 3 seconds per embedding request on CPU.

### Non-goals
Payments, native mobile apps, face recognition (privacy), in-app chat.

## 2. Users
| Role | Needs |
| --- | --- |
| Student (loser or finder) | Report fast, see likely matches, claim safely, get notified |
| Campus admin | Moderate reports, resolve disputes, view recovery statistics |

## 3. Features
| ID | Feature | AI/ML involved | Priority |
| --- | --- | --- | --- |
| F1 | Auth: register/login, JWT access token plus refresh token in httpOnly cookie, roles, optional campus email-domain restriction | none | Must |
| F2 | Report Lost / Report Found: up to 4 images, title, description, category, campus zone, date | none | Must |
| F3 | Image quality gate: reject blurry or tiny images | OpenCV Laplacian variance, resolution check | Must |
| F4 | Auto-tagging: predicts category and dominant colours, pre-fills the form | CLIP zero-shot classification, KMeans colour clustering | Must |
| F5 | Smart match: ranked candidate matches for every report | CLIP image embeddings, MiniLM text embeddings, hybrid scoring, Atlas vector search | Must |
| F6 | Natural-language search, such as "black wallet near library" | CLIP text-to-image plus MiniLM text-to-text | Must |
| F7 | Ownership verification: finder sets a hidden detail, claimant answers a question about it | MiniLM semantic similarity | Must |
| F8 | Notifications: in-app via Socket.IO plus email | none | Should |
| F9 | Admin dashboard: moderation queue, recovery rate, charts | none | Should |
| F10 | Item lifecycle: open, matched, claimed, returned or closed, with auto-expiry after N days | none | Should |

## 4. AI/ML design
### 4.1 Models (all CPU-friendly, pre-trained, no GPU needed)
| Purpose | Model | Output |
| --- | --- | --- |
| Image and text-to-image embedding | `clip-ViT-B-32` (`sentence-transformers`) | 512-d vector |
| Text embedding | `all-MiniLM-L6-v2` | 384-d vector |
| Zero-shot category | CLIP with prompts like `"a photo of a {label}"` over a configurable label list | label plus confidence |
| Dominant colours | KMeans (k=3) on resized pixels, mapped to named colours | up to 3 colour names |
| Blur check | OpenCV Laplacian variance, threshold configurable | pass or fail plus score |

Models are downloaded at Docker build time, so the service never downloads weights at runtime. If a model fails to load, the service must return a clear 503 and the Node API must degrade gracefully (the report is saved and matched later by a retry job).

### 4.2 Hybrid match score
`score = 0.55·I + 0.30·T + 0.10·C + 0.05·L`

- `I` image similarity: cosine between CLIP image embeddings, rescaled with a configurable linear map so unrelated images land near 0 and near-duplicates near 1.
- `T` text similarity: cosine between MiniLM embeddings of title plus description.
- `C` category match (`1` or `0`). `L` same campus zone (`1` or `0`).
- If one side has no image, drop `I` and rescale the remaining weights to sum to 1.
- Thresholds (env-configurable): `>= 0.70` strong, `0.55` to `0.70` possible, below `0.55` hidden.

Dry run (illustrative numbers, one lost report "black earbuds case, library" compared with three found items):

| Found item | I | T | C | L | Calculation | Score | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A: black case at library desk | 0.82 | 0.74 | 1 | 1 | 0.451 + 0.222 + 0.10 + 0.05 | 0.82 | Strong |
| B: blue bottle, canteen | 0.41 | 0.52 | 0 | 0 | 0.226 + 0.156 + 0 + 0 | 0.38 | Hidden |
| C: black pouch, gym | 0.67 | 0.61 | 0 | 0 | 0.369 + 0.183 + 0 + 0 | 0.55 | Possible (borderline) |

Retrieval: Atlas `$vectorSearch` on the image embedding and the text embedding fetches the top 20 candidates of the opposite type, then the hybrid score re-ranks them. When running against a local MongoDB without vector search, fall back to in-process cosine similarity so local development still works.

### 4.3 Ownership verification (F7)
The finder enters a hidden detail (for example "the lock screen is a photo of a beach"). It is stored server-side, never sent to clients, and embedded with MiniLM. A claimant is shown only a generic prompt ("Describe something that only the owner would know") and writes an answer. Similarity `>= 0.60` marks the claim `likely_valid` and notifies the finder to confirm the handover. Otherwise it is `needs_review`. A claimant gets at most 3 attempts per item.

### 4.4 Evaluation (must ship)
`ml-service/eval/` contains a script that builds a synthetic set (generated images plus paired descriptions, 60 or more pairs), runs the matcher, and prints top-1 and top-3 accuracy plus a confusion summary. The README reports the real numbers produced, with no invented figures.

## 5. Architecture
```
React (Vite, Tailwind) → Express API → MongoDB Atlas (data + vector search)
                              │
                              ├→ Cloudinary (images)
                              ├→ FastAPI ML service (embeddings, tagging, blur check) over HTTPS with shared API key
                              └→ Socket.IO and email (notifications)
```

Monorepo layout: `client/`, `server/`, `ml-service/`, `docs/`, `.github/workflows/`, plus root `docker-compose.yml`, `README.md`, `.gitignore`, `.env.example` files per service.

## 6. Data model (Mongoose)
| Collection | Key fields |
| --- | --- |
| User | `name`, `email` (unique), `passwordHash`, `role`, `createdAt` |
| Item | `type` (`lost` or `found`), `title`, `description`, `category`, `colors[]`, `zone`, `eventDate`, `images[{url, publicId}]`, `imageEmbedding[512]`, `textEmbedding[384]`, `hiddenDetail` (`select:false`), `hiddenDetailEmbedding` (`select:false`), `status`, `reporter`, `expiresAt` |
| Match | `lostItem`, `foundItem`, `scores{image, text, category, zone, total}`, `tier` (`strong` or `possible`), `status` |
| Claim | `item`, `claimant`, `answer`, `similarity`, `attempts`, `status` (`pending`, `likely_valid`, `needs_review`, `approved`, `rejected`) |
| Notification | `user`, `type`, `payload`, `readAt` |

Indexes: unique `email`, `{type, status, createdAt}`, TTL or cron for expiry, and Atlas vector indexes on both embedding fields (index definitions documented in `docs/atlas-vector-index.json`).

## 7. API surface (`/api/v1`)
| Group | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Items | `POST /items`, `GET /items` (filters and pagination), `GET /items/:id`, `PATCH /items/:id`, `DELETE /items/:id`, `POST /items/analyze-image` (returns tags, colours, blur result) |
| Search | `GET /search?q=` |
| Matches | `GET /items/:id/matches`, `POST /matches/:id/dismiss` |
| Claims | `POST /items/:id/claims`, `GET /claims/mine`, `PATCH /claims/:id` (finder or admin decision) |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read` |
| Admin | `GET /admin/stats`, `GET /admin/queue`, `PATCH /admin/items/:id` |
| System | `GET /health` |

ML service (internal): `POST /embed/image`, `POST /embed/text`, `POST /analyze/image`, `POST /similarity/text`, `GET /health`, all protected by the `x-api-key` header.

## 8. Frontend pages
Landing, Login and Register, Dashboard (my reports and matches), Report Lost, Report Found (with live AI auto-tag preview), Browse and Search, Item Detail (matches, claim form), My Claims, Notifications, Admin (queue and charts), 404. Requirements: responsive, dark and light mode, loading skeletons, error toasts, accessible forms.

## 9. Non-functional requirements
- **Security**: helmet, CORS allowlist, rate limiting (stricter on auth and claims), zod validation on every route, mongo-sanitize, bcrypt, httpOnly secure cookies, 5 MB and image-MIME limits on uploads, no secrets in the repo, hidden details never returned by any API.
- **Reliability**: centralised error handler, request timeouts and retry with backoff to the ML service, graceful degradation when it is down.
- **Observability**: structured logs (pino), `/health` endpoints, request IDs.
- **Testing**: Jest and Supertest (server), pytest (ML service), Vitest and Testing Library (client smoke tests). CI runs lint and tests on every push.

## 10. Deployment plan
| Service | Platform | Notes |
| --- | --- | --- |
| client | Vercel | `vercel.json` SPA rewrites, `VITE_API_URL` |
| server | Render (web service) | `render.yaml`, health check `/health`, WebSocket support |
| ml-service | Hugging Face Space (Docker SDK) | Listens on port 7860, model weights baked into the image, needs more RAM than Render's free tier gives CLIP |
| database | MongoDB Atlas | Vector indexes created from `docs/atlas-vector-index.json` |
| images | Cloudinary | Upload via server SDK |

Required env vars are listed in each `.env.example` and in the README deployment table.

## 11. Definition of done
- [ ] `docker compose up` brings the entire stack up locally with seeded demo data.
- [ ] A user can register, report a lost item, see AI-suggested tags, and see ranked matches.
- [ ] A claim with a correct answer is marked likely valid, and a wrong one is not.
- [ ] All tests and lint pass locally and in GitHub Actions.
- [ ] Deployment configs exist for Vercel, Render and Hugging Face, with a step-by-step guide.
- [ ] README contains architecture, setup, env tables, API docs, real evaluation numbers and troubleshooting.
- [ ] Code is committed in logical commits and pushed to GitHub.
