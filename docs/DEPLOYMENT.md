# CampusLens Free-Tier Deployment Guide

Follow these steps **in order** so cross-service URLs, secrets, and CORS origins align cleanly.

---

## Step 1 — MongoDB Atlas (Database & Vector Search)
1. Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user (`campuslens_user`) and allow network access (`0.0.0.0/0` for Render free-tier dynamic IPs).
3. Copy your SRV connection string (`MONGODB_URI`), e.g.:
   `mongodb+srv://campuslens_user:<password>@cluster0.xxxxx.mongodb.net/campuslens?retryWrites=true&w=majority`
4. Create the `items` collection (or run the seed script once connected), then in Atlas **Search & Vector Search** create the two vector indexes defined in [`docs/atlas-vector-index.json`](./atlas-vector-index.json):
   - `image_embedding_index` (`512` dimensions, `cosine`, filter fields `type`, `status`, `moderationStatus`)
   - `text_embedding_index` (`384` dimensions, `cosine`, filter fields `type`, `status`, `moderationStatus`)

---

## Step 2 — Cloudinary (Image Storage)
1. Sign up for a free [Cloudinary](https://cloudinary.com/) account.
2. From the **Programmable Media Dashboard**, copy:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`

---

## Step 3 — Hugging Face Spaces (`ml-service`)
Render's free 512 MB tier cannot hold CLIP + PyTorch in memory; Hugging Face Spaces free CPU tier gives **16 GB RAM**.
1. Create a new Space on [Hugging Face](https://huggingface.co/spaces) with **Docker** SDK (`Blank` template, `CPU basic · Free`).
2. Push or upload the contents of `ml-service/` (`Dockerfile`, `requirements.txt`, `app/`, `eval/`, and `README.md` with the Space YAML header).
3. Under **Settings → Variables and secrets**, add a **Secret**:
   - `ML_API_KEY`: strong random key (e.g., `openssl rand -hex 32`)
4. Wait for the Docker build to finish (model weights download at build time).
5. Copy your Space's direct endpoint URL, e.g. `https://<username>-campuslens-ml.hf.space`.
6. Verify with:
   ```bash
   curl -H "x-api-key: <ML_API_KEY>" https://<username>-campuslens-ml.hf.space/health
   ```

---

## Step 4 — Render (`server` API + Socket.IO)
1. Create a new **Web Service** on [Render](https://render.com/) connected to your GitHub repo (or use the root [`render.yaml`](../render.yaml) Blueprint).
   - **Root Directory**: `server`
   - **Build Command**: `npm ci`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
2. Set the environment variables from the table below (temporarily set `CLIENT_URL=http://localhost:5173` until Step 5 gives you the Vercel URL).
3. Deploy and verify `https://<your-render-app>.onrender.com/health` returns `{"status":"ok","database":"connected"}`.
4. (Optional) Run `MONGODB_URI=... ML_SERVICE_URL=... ML_API_KEY=... npm run seed` locally once against Atlas to populate demo data.

---

## Step 5 — Vercel (`client` React SPA)
1. Import your GitHub repository in [Vercel](https://vercel.com/).
2. Set **Root Directory** to `client` (Vercel automatically picks up [`client/vercel.json`](../client/vercel.json) SPA rewrites).
3. Set Environment Variables:
   - `VITE_API_URL=https://<your-render-app>.onrender.com/api/v1`
   - `VITE_SOCKET_URL=https://<your-render-app>.onrender.com`
4. Deploy and copy your production URL, e.g. `https://campuslens.vercel.app`.

---

## Step 6 — Final CORS & Origin Wiring
1. Return to Render → **Environment** and update:
   - `CLIENT_URL=https://campuslens.vercel.app`
2. Trigger a redeploy on Render so `helmet`, `cors`, `Socket.IO`, and `httpOnly; Secure; SameSite=None` refresh cookies allow your Vercel domain.
3. Open `https://campuslens.vercel.app`, register an account, upload an image, and verify end-to-end AI tagging and matching!

---

## Platform Environment Variables

### `ml-service` (Hugging Face Space)
| Variable | Required | Default / Example | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `7860` | Listening port (HF Space default) |
| `ML_API_KEY` | **Yes** | `<random-hex>` | Shared secret required in `x-api-key` |
| `CLIP_MODEL_NAME` | No | `clip-ViT-B-32` | Visual & text-to-image model |
| `TEXT_MODEL_NAME` | No | `all-MiniLM-L6-v2` | Semantic text embedding model |
| `CATEGORY_LABELS` | No | `electronics,wallet,...` | Zero-shot classification labels |
| `BLUR_LAPLACIAN_THRESHOLD` | No | `45.0` | Minimum sharpness variance |
| `MIN_IMAGE_WIDTH` | No | `128` | Minimum image width (px) |
| `MIN_IMAGE_HEIGHT` | No | `128` | Minimum image height (px) |

### `server` (Render)
| Variable | Required | Default / Example | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | **Yes** | `production` | Enables secure cookies & prod checks |
| `PORT` | No | `10000` | Server port |
| `TRUST_PROXY` | **Yes** | `true` | Required behind Render reverse proxy |
| `CLIENT_URL` | **Yes** | `https://campuslens.vercel.app` | Comma-separated CORS allowlist |
| `MONGODB_URI` | **Yes** | `mongodb+srv://...` | MongoDB Atlas connection string |
| `USE_ATLAS_VECTOR_SEARCH` | **Yes** | `true` | Enables `$vectorSearch` aggregation |
| `JWT_ACCESS_SECRET` | **Yes** | `32+ char random secret` | Signs 15m access JWTs |
| `JWT_REFRESH_SECRET` | **Yes** | `32+ char random secret` | Signs 7d refresh cookie JWTs |
| `ALLOWED_EMAIL_DOMAIN` | No | `campus.edu` | Optional email domain restriction |
| `ML_SERVICE_URL` | **Yes** | `https://...hf.space` | Hugging Face Space URL |
| `ML_API_KEY` | **Yes** | `<same as ML service>` | Shared `x-api-key` secret |
| `CLOUDINARY_CLOUD_NAME` | **Yes (prod)** | `your-cloud-name` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | **Yes (prod)** | `your-api-key` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | **Yes (prod)** | `your-api-secret` | Cloudinary API secret |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` | No | — | Optional email notifications |

### `client` (Vercel)
| Variable | Required | Default / Example | Purpose |
| --- | --- | --- | --- |
| `VITE_API_URL` | **Yes** | `https://campuslens-api.onrender.com/api/v1` | Backend REST API base URL |
| `VITE_SOCKET_URL` | **Yes** | `https://campuslens-api.onrender.com` | Backend Socket.IO origin |
