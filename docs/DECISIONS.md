# Architectural & Engineering Decisions

This document records engineering choices made autonomously while building CampusLens against `PRD.md`.

## 1. Monorepo Structure
- Organized into `client/`, `server/`, `ml-service/`, `docs/`, and `.github/workflows/`.
- Each service has its own `.env.example`, dependency manifest, linter configuration, and test suite so it can be deployed independently (Vercel, Render, Hugging Face Spaces).

## 2. Python Runtime & Dependency Compatibility
- Local development uses Python 3.14 while Dockerfiles and CI target Python 3.11 (compatible with Hugging Face Spaces and Render/standard images). All Python code avoids 3.12+-only syntax so it runs cleanly on Python 3.11+.

## 3. Image Storage & Local Fallback
- In production, images are uploaded to Cloudinary via the server SDK.
- When Cloudinary environment variables are omitted in local development, the server automatically falls back to storing uploaded images in `server/uploads/` and serving them via `/uploads` so local development and tests work out of the box without external credentials.

## 4. Vector Search & Local MongoDB Fallback
- In production on MongoDB Atlas, `$vectorSearch` queries `image_embedding_index` and `text_embedding_index` (documented in `docs/atlas-vector-index.json`).
- When running against local MongoDB (without Atlas Search), the matching and search services detect `$vectorSearch` unavailability and transparently fall back to bounded in-process cosine similarity over candidate items.

## 5. Image Similarity Rescaling
- Raw `clip-ViT-B-32` cosine similarity between photos sits in a compressed upper band (`~0.65–0.98` for distinct vs near-identical objects).
- We apply a configurable linear map (`CLIP_SIM_MIN=0.65`, `CLIP_SIM_MAX=0.98`, clamped to `[0, 1]`) so unrelated images map near `0` and near-duplicates map near `1`, matching Section 4.2 of the PRD while avoiding false 100% scores.

## 6. Server Module System & Auth Refresh Deduplication
- `server/` uses CommonJS (`"type": "commonjs"`) for frictionless Jest + Supertest + Mongoose + Express compatibility without experimental ESM VM flags.
- `client/` deduplicates the initial `/auth/refresh` call with a module-level in-flight promise and a non-sensitive `localStorage` session hint so React 18 StrictMode double-mounts never trigger concurrent refresh-token rotation races.

