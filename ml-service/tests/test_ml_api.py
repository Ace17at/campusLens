import io
import os

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

# Ensure predictable test API key before importing app
os.environ.setdefault("ML_API_KEY", "test-secret-key")
os.environ.setdefault("BLUR_LAPLACIAN_THRESHOLD", "45.0")

from app.main import app, registry  # noqa: E402


def _make_sharp_image(color=(25, 45, 160), size=(256, 256)) -> bytes:
    img = Image.new("RGB", size, (240, 240, 240))
    draw = ImageDraw.Draw(img)
    # Draw crisp geometric object with sharp edges and contrast
    draw.rectangle([48, 64, 208, 192], fill=color, outline=(10, 10, 10), width=4)
    draw.line([(48, 128), (208, 128)], fill=(255, 255, 255), width=3)
    draw.ellipse([108, 104, 148, 144], fill=(230, 180, 40), outline=(0, 0, 0), width=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_blurry_image(size=(256, 256)) -> bytes:
    img = Image.new("RGB", size, (128, 128, 128))
    draw = ImageDraw.Draw(img)
    draw.rectangle([70, 70, 180, 180], fill=(135, 135, 135))
    img = img.filter(ImageFilter.GaussianBlur(radius=14))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_tiny_image() -> bytes:
    img = Image.new("RGB", (64, 64), (30, 30, 30))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


HEADERS = {"x-api-key": "test-secret-key"}


def test_auth_required_on_all_endpoints(client: TestClient):
    assert client.get("/health").status_code == 401
    assert client.post("/embed/text", json={"text": "wallet"}).status_code == 401
    assert client.post("/similarity/text", json={"text_a": "a", "text_b": "b"}).status_code == 401
    img_bytes = _make_sharp_image()
    assert (
        client.post(
            "/embed/image",
            files={"file": ("item.png", img_bytes, "image/png")},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/analyze/image",
            files={"file": ("item.png", img_bytes, "image/png")},
        ).status_code
        == 401
    )


def test_health_ready(client: TestClient):
    res = client.get("/health", headers=HEADERS)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["models_loaded"] is True


def test_embed_image_and_dimensions(client: TestClient):
    img_bytes = _make_sharp_image()
    res = client.post(
        "/embed/image",
        headers=HEADERS,
        files={"file": ("bottle.png", img_bytes, "image/png")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["dim"] == 512
    assert len(data["embedding"]) == 512


def test_embed_text_modes(client: TestClient):
    res_text = client.post(
        "/embed/text",
        headers=HEADERS,
        json={"text": "black leather wallet near library", "mode": "text"},
    )
    assert res_text.status_code == 200
    assert res_text.json()["dim"] == 384

    res_clip = client.post(
        "/embed/text",
        headers=HEADERS,
        json={"text": "black leather wallet", "mode": "clip"},
    )
    assert res_clip.status_code == 200
    assert res_clip.json()["dim"] == 512

    res_both = client.post(
        "/embed/text",
        headers=HEADERS,
        json={"text": "black leather wallet", "mode": "both"},
    )
    assert res_both.status_code == 200
    both = res_both.json()
    assert len(both["text_embedding"]) == 384
    assert len(both["clip_embedding"]) == 512


def test_analyze_image_sharp_vs_blurry_vs_tiny(client: TestClient):
    sharp = _make_sharp_image(color=(30, 95, 200))
    res = client.post(
        "/analyze/image",
        headers=HEADERS,
        files={"file": ("sharp.png", sharp, "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["quality"]["passed"] is True
    assert body["category"]["label"] in registry.settings.label_list
    assert 0.0 <= body["category"]["confidence"] <= 1.0
    assert len(body["colors"]) >= 1
    assert len(body["embedding"]) == 512

    blurry = _make_blurry_image()
    res_blur = client.post(
        "/analyze/image",
        headers=HEADERS,
        files={"file": ("blur.png", blurry, "image/png")},
    )
    assert res_blur.status_code == 200
    assert res_blur.json()["quality"]["passed"] is False

    tiny = _make_tiny_image()
    res_tiny = client.post(
        "/analyze/image",
        headers=HEADERS,
        files={"file": ("tiny.png", tiny, "image/png")},
    )
    assert res_tiny.status_code == 200
    assert res_tiny.json()["quality"]["passed"] is False


def test_similarity_text(client: TestClient):
    same = client.post(
        "/similarity/text",
        headers=HEADERS,
        json={
            "text_a": "lock screen is a photo of a sunny beach",
            "text_b": "wallpaper shows a beach with ocean waves",
        },
    ).json()["similarity"]
    diff = client.post(
        "/similarity/text",
        headers=HEADERS,
        json={
            "text_a": "lock screen is a photo of a sunny beach",
            "text_b": "red metal thermos with physics stickers",
        },
    ).json()["similarity"]
    assert same > diff
    assert same > 0.45


def test_503_when_models_unavailable(client: TestClient):
    prev_ready = registry.ready
    prev_err = registry.load_error
    try:
        registry.ready = False
        registry.load_error = "Simulated model load failure"
        res = client.post("/embed/text", headers=HEADERS, json={"text": "test"})
        assert res.status_code == 503
        assert "Simulated model load failure" in res.json()["detail"]
    finally:
        registry.ready = prev_ready
        registry.load_error = prev_err


def test_rejects_oversized_image_upload(client: TestClient):
    oversized = b"0" * (5 * 1024 * 1024 + 10)
    res = client.post(
        "/analyze/image",
        headers=HEADERS,
        files={"file": ("huge.png", oversized, "image/png")},
    )
    assert res.status_code == 413
