const { z } = require('zod');
const Item = require('../models/Item');
const mlClient = require('../services/mlClient.service');
const { env } = require('../config/env');
const { logger } = require('../utils/logger');
const {
  cosineSimilarity,
  rescaleSimilarity,
  atlasVectorQuery,
} = require('../services/matching.service');

const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  type: z.enum(['lost', 'found']).optional(),
  category: z.string().trim().optional(),
  zone: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

function lexicalOverlapScore(query, item) {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;

  const haystack = `${item.title} ${item.description} ${item.category} ${item.zone} ${(item.colors || []).join(' ')}`.toLowerCase();
  let hits = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) hits += 1;
  }
  return hits / tokens.length;
}

async function searchItems(req, res, next) {
  try {
    const parsed = searchQuerySchema.parse(req.query);
    const filter = {
      moderationStatus: 'approved',
      status: { $in: ['open', 'matched', 'claimed'] },
    };
    if (parsed.type) filter.type = parsed.type;
    if (parsed.category) filter.category = parsed.category;
    if (parsed.zone) filter.zone = parsed.zone;

    let queryVecs = null;
    let semanticMode = true;

    try {
      queryVecs = await mlClient.embedText(parsed.q, 'both');
    } catch (err) {
      semanticMode = false;
      logger.warn({ err: err.message }, 'ML search embeddings unavailable; using keyword fallback');
    }

    if (!semanticMode || !queryVecs) {
      const escaped = parsed.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const terms = parsed.q
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
        .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

      const regexList = terms.length > 0 ? terms : [escaped];
      filter.$or = regexList.flatMap((term) => [
        { title: { $regex: term, $options: 'i' } },
        { description: { $regex: term, $options: 'i' } },
        { zone: { $regex: term, $options: 'i' } },
        { colors: { $regex: term, $options: 'i' } },
        { category: { $regex: term, $options: 'i' } },
      ]);

      const skip = (parsed.page - 1) * parsed.limit;
      const [items, total] = await Promise.all([
        Item.find(filter)
          .select('-imageEmbedding -textEmbedding')
          .populate('reporter', 'name email role')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parsed.limit),
        Item.countDocuments(filter),
      ]);

      return res.status(200).json({
        mode: 'keyword_fallback',
        items: items.map((it) => ({ item: it, score: lexicalOverlapScore(parsed.q, it) })),
        pagination: {
          page: parsed.page,
          limit: parsed.limit,
          total,
          pages: Math.ceil(total / parsed.limit) || 1,
        },
      });
    }

    const qText = queryVecs.text_embedding || [];
    const qClip = queryVecs.clip_embedding || [];

    let candidates = null;
    if (env.USE_ATLAS_VECTOR_SEARCH) {
      try {
        const [imgRes, txtRes] = await Promise.all([
          qClip.length === 512
            ? atlasVectorQuery({
                indexName: 'image_embedding_index',
                path: 'imageEmbedding',
                queryVector: qClip,
                filter,
                limit: 30,
              })
            : [],
          qText.length === 384
            ? atlasVectorQuery({
                indexName: 'text_embedding_index',
                path: 'textEmbedding',
                queryVector: qText,
                filter,
                limit: 30,
              })
            : [],
        ]);
        const map = new Map();
        for (const doc of [...imgRes, ...txtRes]) {
          map.set(String(doc._id), doc);
        }
        candidates = Array.from(map.values());
      } catch (err) {
        logger.warn({ err: err.message }, 'Atlas search fallback to in-process');
      }
    }

    if (!candidates) {
      candidates = await Item.find(filter)
        .populate('reporter', 'name email role')
        .sort({ createdAt: -1 })
        .limit(300)
        .lean();
    }

    const scored = candidates
      .map((item) => {
        const hasImg = Array.isArray(item.imageEmbedding) && item.imageEmbedding.length === 512;
        const hasTxt = Array.isArray(item.textEmbedding) && item.textEmbedding.length === 384;

        // CLIP text-to-image cosine typically lies in [0.16, 0.34]
        const clipSim = hasImg
          ? rescaleSimilarity(cosineSimilarity(qClip, item.imageEmbedding), 0.16, 0.34)
          : 0;
        const txtSim = hasTxt
          ? Math.max(0, Math.min(1, cosineSimilarity(qText, item.textEmbedding)))
          : 0;
        const lexSim = lexicalOverlapScore(parsed.q, item);

        const total = hasImg
          ? 0.45 * clipSim + 0.40 * txtSim + 0.15 * lexSim
          : 0.75 * txtSim + 0.25 * lexSim;

        const cleanItem = { ...item };
        delete cleanItem.imageEmbedding;
        delete cleanItem.textEmbedding;
        delete cleanItem.hiddenDetail;
        delete cleanItem.hiddenDetailEmbedding;

        return {
          item: cleanItem,
          score: Number(total.toFixed(4)),
          breakdown: {
            imageToText: Number(clipSim.toFixed(4)),
            textToText: Number(txtSim.toFixed(4)),
            lexical: Number(lexSim.toFixed(4)),
          },
        };
      })
      .filter((entry) => entry.score >= 0.2 || entry.breakdown.lexical > 0)
      .sort((a, b) => b.score - a.score);

    const total = scored.length;
    const start = (parsed.page - 1) * parsed.limit;
    const paginated = scored.slice(start, start + parsed.limit);

    return res.status(200).json({
      mode: 'semantic_hybrid',
      items: paginated,
      pagination: {
        page: parsed.page,
        limit: parsed.limit,
        total,
        pages: Math.ceil(total / parsed.limit) || 1,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { searchItems };
