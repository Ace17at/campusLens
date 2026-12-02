---
title: CampusLens ML Service
emoji: 🔍
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# CampusLens ML Service

FastAPI microservice serving CPU-optimized `clip-ViT-B-32`, `all-MiniLM-L6-v2`, OpenCV Laplacian blur gating, and KMeans dominant colour extraction.

## Hugging Face Space Setup
1. Create a new Space choosing **Docker** SDK (CPU basic free tier, 16 GB RAM).
2. Upload the contents of `ml-service/` (`Dockerfile`, `requirements.txt`, `app/`, `eval/`).
3. In **Settings → Variables and secrets**, add Secret `ML_API_KEY` matching your backend server's `ML_API_KEY`.
4. All endpoints (`/health`, `/embed/image`, `/embed/text`, `/analyze/image`, `/similarity/text`) require the `x-api-key` header.
5. Model weights are baked into the Docker image at build time so the container never downloads weights at runtime.
