# CampusLens ML Evaluation Report

Measured directly by running `ml-service/eval/evaluate_matcher.py` against the real `clip-ViT-B-32` and `all-MiniLM-L6-v2` models on CPU.

## Benchmark Setup
- **Dataset**: 64 synthetic lost/found item pairs across 8 categories (`wallet`, `bottle`, `electronics`, `bag`, `book`, `keys`, `accessories`, `clothing`), 4 primary colours, and 2 distinct intra-category variants per `(category, color)` with rotated/brightness-shifted/blurred found photos and paraphrased descriptions across 6 campus zones.
- **Scoring formula**:
  `score = 0.55 * I + 0.30 * T + 0.10 * C + 0.05 * L`
  where `I` is CLIP image cosine similarity linearly rescaled from `[0.20, 0.90]` to `[0, 1]`, `T` is MiniLM cosine similarity, `C` is category match (`1` or `0`), and `L` is campus zone match (`1` or `0`).

## Measured Results (CPU)
| Metric | Value | Target (PRD) |
| --- | --- | --- |
| Synthetic pairs evaluated | 64 | >= 60 |
| Top-1 Accuracy | 98.44% | — |
| Top-3 Accuracy | 100.0% | >= 80% (G2) |
| Mean Reciprocal Rank (MRR) | 0.9922 | — |
| Mean embedding latency | 153.25 ms | — |
| p95 embedding latency | 292.99 ms | < 3000 ms (G4) |

## Top-1 Category Confusion Summary
| True Category | Predicted Top-1 Category Counts |
| --- | --- |
| `wallet` | `{'wallet': 8}` |
| `bottle` | `{'bottle': 8}` |
| `electronics` | `{'electronics': 8}` |
| `bag` | `{'bag': 8}` |
| `book` | `{'book': 8}` |
| `keys` | `{'keys': 8}` |
| `accessories` | `{'accessories': 8}` |
| `clothing` | `{'clothing': 8}` |
