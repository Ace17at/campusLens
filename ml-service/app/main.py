from __future__ import annotations

import hmac
import io
import logging
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.ml_models import ModelRegistry

settings = get_settings()
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("campuslens.ml")

registry = ModelRegistry(settings)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    registry.load()
    yield


app = FastAPI(
    title="CampusLens ML Service",
    version="1.0.0",
    description="CLIP + MiniLM + OpenCV + KMeans microservice for CampusLens",
    lifespan=lifespan,
)


MAX_IMAGE_BYTES = 5 * 1024 * 1024


def verify_api_key(
    cfg: Annotated[Settings, Depends(get_settings)],
    x_api_key: str | None = Header(default=None, alias="x-api-key"),
) -> None:
    if not x_api_key or not hmac.compare_digest(
        x_api_key.encode("utf-8"), cfg.ml_api_key.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing x-api-key header.",
        )


async def _read_upload_limited(file: UploadFile) -> bytes:
    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image exceeds the 5 MB size limit.",
        )
    return raw


def _decode_upload(raw_bytes: bytes) -> Image.Image:
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Empty image payload.",
        )
    try:
        img = Image.open(io.BytesIO(raw_bytes))
        img.load()
        return img
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid image file: {exc}",
        ) from exc


def _require_models() -> None:
    if not registry.ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"ML models unavailable: {registry.load_error or 'initializing'}",
        )


class EmbedTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    mode: Literal["text", "clip", "both"] = "text"


class SimilarityRequest(BaseModel):
    text_a: str = Field(..., min_length=1, max_length=2000)
    text_b: str = Field(..., min_length=1, max_length=2000)


@app.get("/", include_in_schema=False)
def root_probe():
    """Unauthenticated platform readiness probe for Hugging Face Spaces."""
    return {
        "service": "campuslens-ml",
        "models_loaded": registry.ready,
    }


@app.get("/health", dependencies=[Depends(verify_api_key)])
def health():
    if not registry.ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Models not ready: {registry.load_error or 'loading'}",
        )
    return {
        "status": "ok",
        "models_loaded": True,
        "clip_model": settings.clip_model_name,
        "text_model": settings.text_model_name,
        "labels": settings.label_list,
    }


@app.post("/embed/image", dependencies=[Depends(verify_api_key)])
async def embed_image(file: Annotated[UploadFile, File(...)]):
    _require_models()
    start = time.perf_counter()
    raw = await _read_upload_limited(file)
    img = _decode_upload(raw)
    embedding = registry.embed_image(img)
    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "embedding": embedding,
        "dim": len(embedding),
        "model": settings.clip_model_name,
        "latency_ms": latency_ms,
    }


@app.post("/embed/text", dependencies=[Depends(verify_api_key)])
def embed_text(payload: EmbedTextRequest):
    _require_models()
    start = time.perf_counter()
    clean_text = payload.text.strip()
    if not clean_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Text must not be blank.",
        )

    if payload.mode == "both":
        text_emb = registry.embed_text_minilm(clean_text)
        clip_emb = registry.embed_text_clip(clean_text)
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "text_embedding": text_emb,
            "clip_embedding": clip_emb,
            "latency_ms": latency_ms,
        }

    if payload.mode == "clip":
        emb = registry.embed_text_clip(clean_text)
        model_name = settings.clip_model_name
    else:
        emb = registry.embed_text_minilm(clean_text)
        model_name = settings.text_model_name

    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "embedding": emb,
        "dim": len(emb),
        "model": model_name,
        "latency_ms": latency_ms,
    }


@app.post("/analyze/image", dependencies=[Depends(verify_api_key)])
async def analyze_image(file: Annotated[UploadFile, File(...)]):
    _require_models()
    start = time.perf_counter()
    raw = await _read_upload_limited(file)
    img = _decode_upload(raw)
    result = registry.analyze_image(img)
    result["latency_ms"] = round((time.perf_counter() - start) * 1000, 2)
    return result


@app.post("/similarity/text", dependencies=[Depends(verify_api_key)])
def similarity_text(payload: SimilarityRequest):
    _require_models()
    start = time.perf_counter()
    sim = registry.text_similarity(payload.text_a.strip(), payload.text_b.strip())
    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "similarity": sim,
        "model": settings.text_model_name,
        "latency_ms": latency_ms,
    }
