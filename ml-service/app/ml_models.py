from __future__ import annotations

import logging

import cv2
import numpy as np
from PIL import Image
from sentence_transformers import SentenceTransformer

from app.colors import extract_dominant_colors
from app.config import Settings

logger = logging.getLogger(__name__)

# Human-friendly CLIP label templates
LABEL_PROMPT_MAP = {
    "electronics": "electronic device, phone, earbuds, laptop, charger, or headphones",
    "wallet": "wallet, purse, or cardholder",
    "keys": "set of keys or keychain",
    "id_card": "student ID card, badge, or access card",
    "bag": "backpack, handbag, tote bag, or pouch",
    "bottle": "water bottle, flask, or tumbler",
    "book": "book, notebook, or textbook",
    "clothing": "jacket, hoodie, cap, or piece of clothing",
    "accessories": "glasses, watch, jewelry, or umbrella",
    "other": "everyday personal item",
}


def _normalize(vec: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(vec)
    if norm == 0:
        return vec
    return vec / norm


class ModelRegistry:
    """Loads and serves CLIP and MiniLM models once at application startup."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.clip_model: SentenceTransformer | None = None
        self.text_model: SentenceTransformer | None = None
        self.label_embeddings: np.ndarray | None = None
        self.load_error: str | None = None
        self.ready: bool = False

    def load(self) -> None:
        try:
            logger.info("Loading CLIP model: %s", self.settings.clip_model_name)
            self.clip_model = SentenceTransformer(self.settings.clip_model_name)

            logger.info("Loading text model: %s", self.settings.text_model_name)
            self.text_model = SentenceTransformer(self.settings.text_model_name)

            prompts = [
                f"a photo of a {LABEL_PROMPT_MAP.get(label, label)}"
                for label in self.settings.label_list
            ]
            label_vecs = self.clip_model.encode(prompts, normalize_embeddings=True)
            self.label_embeddings = np.asarray(label_vecs, dtype=np.float32)

            self.ready = True
            self.load_error = None
            logger.info("All ML models loaded successfully.")
        except Exception as exc:  # pragma: no cover - defensive runtime guard
            self.ready = False
            self.load_error = str(exc)
            logger.exception("Failed to load ML models: %s", exc)

    def ensure_ready(self) -> None:
        if not self.ready or self.clip_model is None or self.text_model is None:
            raise RuntimeError(self.load_error or "ML models are not loaded")

    def embed_image(self, image: Image.Image) -> list[float]:
        self.ensure_ready()
        rgb = image.convert("RGB")
        vec = self.clip_model.encode(rgb, normalize_embeddings=True)
        arr = _normalize(np.asarray(vec, dtype=np.float32))
        return [round(float(x), 6) for x in arr]

    def embed_text_minilm(self, text: str) -> list[float]:
        self.ensure_ready()
        vec = self.text_model.encode(text, normalize_embeddings=True)
        arr = _normalize(np.asarray(vec, dtype=np.float32))
        return [round(float(x), 6) for x in arr]

    def embed_text_clip(self, text: str) -> list[float]:
        self.ensure_ready()
        vec = self.clip_model.encode(text, normalize_embeddings=True)
        arr = _normalize(np.asarray(vec, dtype=np.float32))
        return [round(float(x), 6) for x in arr]

    def text_similarity(self, text_a: str, text_b: str) -> float:
        self.ensure_ready()
        vecs = self.text_model.encode([text_a, text_b], normalize_embeddings=True)
        sim = float(np.dot(vecs[0], vecs[1]))
        return round(max(-1.0, min(1.0, sim)), 4)

    def check_image_quality(self, image: Image.Image) -> dict:
        width, height = image.size
        gray = cv2.cvtColor(np.asarray(image.convert("RGB")), cv2.COLOR_RGB2GRAY)
        blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())

        reason: str | None = None
        passed = True
        if width < self.settings.min_image_width or height < self.settings.min_image_height:
            passed = False
            reason = (
                f"Image resolution {width}x{height} is below minimum "
                f"{self.settings.min_image_width}x{self.settings.min_image_height}."
            )
        elif blur_score < self.settings.blur_laplacian_threshold:
            passed = False
            reason = (
                f"Image is too blurry (sharpness {blur_score:.1f} < "
                f"{self.settings.blur_laplacian_threshold:.1f})."
            )

        return {
            "passed": passed,
            "blur_score": round(blur_score, 2),
            "blur_threshold": self.settings.blur_laplacian_threshold,
            "width": width,
            "height": height,
            "reason": reason,
        }

    def analyze_image(self, image: Image.Image) -> dict:
        self.ensure_ready()
        quality = self.check_image_quality(image)
        embedding = self.embed_image(image)
        img_vec = np.asarray(embedding, dtype=np.float32)

        logits = np.dot(self.label_embeddings, img_vec) * 25.0
        exp_logits = np.exp(logits - np.max(logits))
        probs = exp_logits / np.sum(exp_logits)

        labels = self.settings.label_list
        scores = {
            label: round(float(prob), 4)
            for label, prob in zip(labels, probs, strict=True)
        }
        best_idx = int(np.argmax(probs))
        colors = extract_dominant_colors(image, k=3)

        return {
            "quality": quality,
            "category": {
                "label": labels[best_idx],
                "confidence": round(float(probs[best_idx]), 4),
                "scores": scores,
            },
            "colors": colors,
            "embedding": embedding,
        }
