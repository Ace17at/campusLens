from collections.abc import Iterable

import numpy as np
from PIL import Image
from sklearn.cluster import KMeans

# Curated named colour palette in RGB for campus lost-and-found items
NAMED_COLORS: dict[str, tuple[int, int, int]] = {
    "black": (20, 20, 22),
    "white": (242, 242, 242),
    "gray": (128, 128, 132),
    "silver": (192, 196, 200),
    "red": (198, 40, 40),
    "maroon": (120, 24, 34),
    "orange": (230, 115, 25),
    "yellow": (235, 200, 45),
    "gold": (195, 160, 55),
    "green": (46, 139, 68),
    "olive": (105, 120, 52),
    "teal": (30, 136, 136),
    "blue": (40, 105, 210),
    "navy": (24, 42, 92),
    "purple": (124, 62, 168),
    "pink": (225, 115, 165),
    "brown": (120, 72, 42),
    "beige": (212, 192, 158),
}

_PALETTE_NAMES = list(NAMED_COLORS.keys())
_PALETTE_RGB = np.array([NAMED_COLORS[name] for name in _PALETTE_NAMES], dtype=np.float32)


def nearest_named_color(rgb: Iterable[float]) -> str:
    """Map an RGB triplet to the closest human-readable colour name."""
    vec = np.asarray(list(rgb), dtype=np.float32)
    distances = np.linalg.norm(_PALETTE_RGB - vec, axis=1)
    return _PALETTE_NAMES[int(np.argmin(distances))]


def extract_dominant_colors(image: Image.Image, k: int = 3) -> list[str]:
    """Extract up to k dominant named colours using KMeans on a resized RGB crop."""
    rgb_img = image.convert("RGB").resize((64, 64), Image.Resampling.BILINEAR)
    pixels = np.asarray(rgb_img, dtype=np.float32).reshape(-1, 3)

    # Focus slightly more on the center region if image is large enough,
    # while keeping full pixels if variance is low.
    unique_colors = np.unique(pixels.astype(np.uint8), axis=0)
    n_clusters = min(k, len(unique_colors))
    if n_clusters <= 0:
        return ["gray"]

    if n_clusters == 1:
        return [nearest_named_color(unique_colors[0])]

    kmeans = KMeans(n_clusters=n_clusters, n_init=5, random_state=42)
    labels = kmeans.fit_predict(pixels)
    counts = np.bincount(labels)
    order = np.argsort(-counts)

    seen: list[str] = []
    for idx in order:
        color_name = nearest_named_color(kmeans.cluster_centers_[idx])
        if color_name not in seen:
            seen.append(color_name)
    return seen[:k]
