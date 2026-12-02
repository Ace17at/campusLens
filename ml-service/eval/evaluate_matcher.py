"""Synthetic evaluation suite for CampusLens hybrid lost-and-found matching.

Generates 64 paired lost/found items across 8 categories with realistic visual
variations (camera angle/crop/lighting/background changes) and paraphrased
student descriptions, runs the real CLIP + MiniLM models, measures Top-1 and
Top-3 retrieval accuracy, p95 embedding latency, and prints a confusion summary.
"""

from __future__ import annotations

import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

# Ensure app module is importable when run directly
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings  # noqa: E402
from app.ml_models import ModelRegistry  # noqa: E402

COLOR_PALETTE = {
    "black": (24, 24, 28),
    "blue": (38, 100, 205),
    "red": (196, 44, 44),
    "green": (44, 140, 72),
    "brown": (122, 74, 42),
    "silver": (188, 194, 202),
    "yellow": (225, 190, 42),
    "purple": (126, 62, 168),
}

ZONES = [
    "Main Library",
    "Engineering Block",
    "Student Canteen",
    "Sports Complex",
    "Science Hall",
    "Hostel Courtyard",
]

TEMPLATES = [
    ("wallet", "leather wallet with card slots", "bifold pocket wallet for cards and cash"),
    ("bottle", "insulated water bottle flask", "reusable metal hydration thermos"),
    ("electronics", "wireless earbuds charging case", "compact bluetooth earphones case"),
    ("bag", "campus laptop backpack", "padded shoulder rucksack for books"),
    ("book", "hardcover textbook notebook", "thick spiral study binder with notes"),
    ("keys", "brass keys on lanyard keychain", "dorm room key ring with metal fob"),
    ("accessories", "prescription eyeglasses case", "hard shell spectacles holder"),
    ("clothing", "zip-up campus hoodie", "cotton pullover sweatshirt"),
]


def draw_synthetic_item(
    category: str,
    primary_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    seed: int,
    variant: str,
) -> Image.Image:
    rng = np.random.default_rng(seed)
    bg = (228, 224, 215) if variant == "lost" else (208, 216, 224)
    img = Image.new("RGB", (256, 256), bg)
    draw = ImageDraw.Draw(img)

    # Subtle surface texture
    for _ in range(18):
        x0, y0 = int(rng.integers(0, 220)), int(rng.integers(0, 220))
        draw.line([(x0, y0), (x0 + 25, y0 + 8)], fill=(195, 195, 195), width=1)

    dx = 0 if variant == "lost" else int(rng.integers(-12, 13))
    dy = 0 if variant == "lost" else int(rng.integers(-12, 13))

    if category == "wallet":
        draw.rounded_rectangle([54 + dx, 82 + dy, 202 + dx, 174 + dy], radius=12, fill=primary_rgb, outline=(15, 15, 15), width=3)
        draw.line([(54 + dx, 102 + dy), (202 + dx, 102 + dy)], fill=accent_rgb, width=3)
        draw.rectangle([156 + dx, 118 + dy, 192 + dx, 138 + dy], fill=accent_rgb)
    elif category == "bottle":
        draw.rounded_rectangle([96 + dx, 58 + dy, 160 + dx, 214 + dy], radius=16, fill=primary_rgb, outline=(20, 20, 20), width=3)
        draw.rectangle([108 + dx, 36 + dy, 148 + dx, 58 + dy], fill=accent_rgb, outline=(20, 20, 20), width=2)
        draw.rectangle([98 + dx, 118 + dy, 158 + dx, 146 + dy], fill=accent_rgb)
    elif category == "electronics":
        draw.rounded_rectangle([74 + dx, 76 + dy, 182 + dx, 180 + dy], radius=26, fill=primary_rgb, outline=(20, 20, 20), width=3)
        draw.line([(74 + dx, 116 + dy), (182 + dx, 116 + dy)], fill=accent_rgb, width=3)
        draw.ellipse([123 + dx, 130 + dy, 133 + dx, 140 + dy], fill=(50, 220, 90))
    elif category == "bag":
        draw.rounded_rectangle([68 + dx, 54 + dy, 188 + dx, 208 + dy], radius=22, fill=primary_rgb, outline=(20, 20, 20), width=3)
        draw.rounded_rectangle([84 + dx, 128 + dy, 172 + dx, 192 + dy], radius=10, fill=accent_rgb, outline=(20, 20, 20), width=2)
        draw.arc([104 + dx, 32 + dy, 152 + dx, 70 + dy], 180, 360, fill=(30, 30, 30), width=5)
    elif category == "book":
        draw.rectangle([66 + dx, 46 + dy, 190 + dx, 210 + dy], fill=primary_rgb, outline=(20, 20, 20), width=3)
        draw.rectangle([66 + dx, 46 + dy, 84 + dx, 210 + dy], fill=accent_rgb, outline=(20, 20, 20), width=2)
        draw.rectangle([100 + dx, 76 + dy, 172 + dx, 108 + dy], fill=(245, 245, 245))
    elif category == "keys":
        draw.ellipse([86 + dx, 58 + dy, 136 + dx, 108 + dy], outline=accent_rgb, width=6)
        draw.rectangle([108 + dx, 106 + dy, 122 + dx, 196 + dy], fill=primary_rgb, outline=(20, 20, 20), width=2)
        draw.rectangle([122 + dx, 166 + dy, 142 + dx, 192 + dy], fill=primary_rgb)
        draw.rectangle([136 + dx, 102 + dy, 152 + dx, 184 + dy], fill=accent_rgb)
    elif category == "accessories":
        draw.rounded_rectangle([46 + dx, 92 + dy, 210 + dx, 164 + dy], radius=24, fill=primary_rgb, outline=(20, 20, 20), width=3)
        draw.ellipse([72 + dx, 108 + dy, 118 + dx, 148 + dy], outline=accent_rgb, width=4)
        draw.ellipse([138 + dx, 108 + dy, 184 + dx, 148 + dy], outline=accent_rgb, width=4)
    else:  # clothing
        draw.polygon(
            [(76 + dx, 62 + dy), (180 + dx, 62 + dy), (212 + dx, 120 + dy), (182 + dx, 138 + dy), (174 + dx, 206 + dy), (82 + dx, 206 + dy), (74 + dx, 138 + dy), (44 + dx, 120 + dy)],
            fill=primary_rgb,
            outline=(20, 20, 20),
        )
        draw.rectangle([118 + dx, 64 + dy, 138 + dx, 204 + dy], fill=accent_rgb)

    # Distinctive badge / sticker mark so same-category items of identical color still differ
    mark_x = 128 + (seed % 5) * 6 - 12 + dx
    mark_y = 128 + ((seed // 5) % 4) * 6 - 9 + dy
    if seed % 2 == 0:
        draw.ellipse([mark_x - 8, mark_y - 8, mark_x + 8, mark_y + 8], fill=(250, 250, 250), outline=(20, 20, 20), width=2)
    else:
        draw.polygon([(mark_x, mark_y - 9), (mark_x + 9, mark_y + 7), (mark_x - 9, mark_y + 7)], fill=(250, 250, 250), outline=(20, 20, 20))

    if variant == "found":
        angle = float(rng.uniform(-7.0, 7.0))
        img = img.rotate(angle, fillcolor=bg)
        img = ImageEnhance.Brightness(img).enhance(float(rng.uniform(0.88, 1.12)))
        img = img.filter(ImageFilter.GaussianBlur(radius=0.4))

    return img


def rescale_clip_sim(raw_cos: float, sim_min: float = 0.20, sim_max: float = 0.90) -> float:
    return max(0.0, min(1.0, (raw_cos - sim_min) / (sim_max - sim_min)))


def run_evaluation() -> dict:
    settings = get_settings()
    registry = ModelRegistry(settings)
    registry.load()
    registry.ensure_ready()

    color_names = list(COLOR_PALETTE.keys())[:4]  # 4 colors x 2 variants x 8 categories = 64 pairs
    lost_items = []
    found_items = []
    latencies_ms = []

    pair_idx = 0
    for cat_idx, (category, lost_phrase, found_phrase) in enumerate(TEMPLATES):
        for c_idx, c_name in enumerate(color_names):
            for sub_idx in range(2):
                accent_name = list(COLOR_PALETTE.keys())[(c_idx + 4 + sub_idx * 2 + cat_idx) % len(COLOR_PALETTE)]
                zone = ZONES[(pair_idx + sub_idx * 2 + cat_idx) % len(ZONES)]
                detail_note = "with white stripe" if sub_idx == 0 else "with gold emblem"

                lost_img = draw_synthetic_item(category, COLOR_PALETTE[c_name], COLOR_PALETTE[accent_name], seed=pair_idx + 1, variant="lost")
                found_img = draw_synthetic_item(category, COLOR_PALETTE[c_name], COLOR_PALETTE[accent_name], seed=pair_idx + 1, variant="found")

                lost_desc = f"Lost {c_name} {lost_phrase} {detail_note} and {accent_name} trim near {zone}"
                found_desc = f"Found {c_name} {found_phrase} {detail_note} and {accent_name} detail at {zone}"

                t0 = time.perf_counter()
                l_img_emb = np.asarray(registry.embed_image(lost_img), dtype=np.float32)
                latencies_ms.append((time.perf_counter() - t0) * 1000)

                t1 = time.perf_counter()
                l_txt_emb = np.asarray(registry.embed_text_minilm(lost_desc), dtype=np.float32)
                latencies_ms.append((time.perf_counter() - t1) * 1000)

                f_img_emb = np.asarray(registry.embed_image(found_img), dtype=np.float32)
                f_txt_emb = np.asarray(registry.embed_text_minilm(found_desc), dtype=np.float32)

                lost_items.append({
                    "id": pair_idx,
                    "category": category,
                    "zone": zone,
                    "img_emb": l_img_emb,
                    "txt_emb": l_txt_emb,
                })
                found_items.append({
                    "id": pair_idx,
                    "category": category,
                    "zone": zone,
                    "img_emb": f_img_emb,
                    "txt_emb": f_txt_emb,
                })
                pair_idx += 1

    top1_hits = 0
    top3_hits = 0
    rr_sum = 0.0
    confusion: dict[str, Counter] = defaultdict(Counter)

    for lost in lost_items:
        scored = []
        for found in found_items:
            raw_i = float(np.dot(lost["img_emb"], found["img_emb"]))
            i_score = rescale_clip_sim(raw_i)
            t_score = max(0.0, float(np.dot(lost["txt_emb"], found["txt_emb"])))
            c_score = 1.0 if lost["category"] == found["category"] else 0.0
            z_score = 1.0 if lost["zone"] == found["zone"] else 0.0
            total = 0.55 * i_score + 0.30 * t_score + 0.10 * c_score + 0.05 * z_score
            scored.append((total, found))

        scored.sort(key=lambda x: x[0], reverse=True)
        ranked_ids = [item["id"] for _, item in scored]
        rank = ranked_ids.index(lost["id"]) + 1
        top1_pred = scored[0][1]

        confusion[lost["category"]][top1_pred["category"]] += 1
        if rank == 1:
            top1_hits += 1
        if rank <= 3:
            top3_hits += 1
        rr_sum += 1.0 / rank

    n = len(lost_items)
    p95_ms = float(np.percentile(latencies_ms, 95))
    mean_ms = float(np.mean(latencies_ms))

    results = {
        "pairs": n,
        "top1_accuracy": round((top1_hits / n) * 100, 2),
        "top3_accuracy": round((top3_hits / n) * 100, 2),
        "mrr": round(rr_sum / n, 4),
        "mean_embed_ms": round(mean_ms, 2),
        "p95_embed_ms": round(p95_ms, 2),
        "confusion": {k: dict(v) for k, v in confusion.items()},
    }
    return results


if __name__ == "__main__":
    res = run_evaluation()
    print(f"Synthetic pairs evaluated: {res['pairs']}")
    print(f"Top-1 Accuracy: {res['top1_accuracy']}%")
    print(f"Top-3 Accuracy: {res['top3_accuracy']}%")
    print(f"MRR: {res['mrr']}")
    print(f"Mean embedding latency: {res['mean_embed_ms']} ms")
    print(f"p95 embedding latency: {res['p95_embed_ms']} ms")
    print("Top-1 Category Confusion Summary:")
    for true_cat, preds in res["confusion"].items():
        print(f"  {true_cat}: {preds}")
