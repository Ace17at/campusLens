const Item = require('../models/Item');
const Match = require('../models/Match');
const { env } = require('../config/env');
const { logger } = require('../utils/logger');
const { notifyUser } = require('./notifications.service');

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'by', 'for',
  'of', 'to', 'with', 'and', 'or', 'near', 'from', 'my', 'found', 'lost', 'item',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function lexicalTextSimilarity(textA, textB) {
  const aTokens = new Set(tokenize(textA));
  const bTokens = new Set(tokenize(textB));
  if (aTokens.size === 0 || bTokens.size === 0) return 0;

  let intersection = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) intersection += 1;
  }
  if (intersection === 0) return 0;

  // Blend Jaccard and Dice so partial descriptions score realistically in [0, 1]
  const union = aTokens.size + bTokens.size - intersection;
  const jaccard = intersection / union;
  const dice = (2 * intersection) / (aTokens.size + bTokens.size);
  return Math.min(1, 0.4 * jaccard + 0.6 * dice);
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!denom) return 0;
  return dot / denom;
}

function rescaleSimilarity(rawCos, minVal = env.CLIP_SIM_MIN, maxVal = env.CLIP_SIM_MAX) {
  if (maxVal <= minVal) return Math.max(0, Math.min(1, rawCos));
  const scaled = (rawCos - minVal) / (maxVal - minVal);
  return Math.max(0, Math.min(1, scaled));
}

function computeHybridScore({
  imageSim = 0,
  textSim = 0,
  categoryMatch = 0,
  zoneMatch = 0,
  hasBothImages = true,
}) {
  const wI = env.MATCH_WEIGHT_IMAGE;
  const wT = env.MATCH_WEIGHT_TEXT;
  const wC = env.MATCH_WEIGHT_CATEGORY;
  const wL = env.MATCH_WEIGHT_ZONE;

  let total;
  let effectiveImage = imageSim;

  if (hasBothImages) {
    total = wI * imageSim + wT * textSim + wC * categoryMatch + wL * zoneMatch;
  } else {
    const remainingWeight = wT + wC + wL;
    effectiveImage = 0;
    if (remainingWeight <= 0) {
      total = 0;
    } else {
      total =
        (wT / remainingWeight) * textSim +
        (wC / remainingWeight) * categoryMatch +
        (wL / remainingWeight) * zoneMatch;
    }
  }

  const roundedTotal = Number(total.toFixed(4));
  let tier = null;
  if (roundedTotal >= env.MATCH_STRONG_THRESHOLD) {
    tier = 'strong';
  } else if (roundedTotal >= env.MATCH_POSSIBLE_THRESHOLD) {
    tier = 'possible';
  }

  return {
    scores: {
      image: Number(effectiveImage.toFixed(4)),
      text: Number(textSim.toFixed(4)),
      category: categoryMatch,
      zone: zoneMatch,
      total: roundedTotal,
    },
    tier,
  };
}

function scoreItemPair(itemA, itemB) {
  const hasBothImages =
    Array.isArray(itemA.imageEmbedding) &&
    itemA.imageEmbedding.length > 0 &&
    Array.isArray(itemB.imageEmbedding) &&
    itemB.imageEmbedding.length > 0;

  const rawImageCos = hasBothImages
    ? cosineSimilarity(itemA.imageEmbedding, itemB.imageEmbedding)
    : 0;
  const imageSim = hasBothImages ? rescaleSimilarity(rawImageCos) : 0;

  const hasBothText =
    Array.isArray(itemA.textEmbedding) &&
    itemA.textEmbedding.length > 0 &&
    Array.isArray(itemB.textEmbedding) &&
    itemB.textEmbedding.length > 0;
  const textSim = hasBothText
    ? Math.max(0, Math.min(1, cosineSimilarity(itemA.textEmbedding, itemB.textEmbedding)))
    : lexicalTextSimilarity(
        `${itemA.title} ${itemA.description} ${(itemA.colors || []).join(' ')}`,
        `${itemB.title} ${itemB.description} ${(itemB.colors || []).join(' ')}`,
      );

  const categoryMatch =
    itemA.category &&
    itemB.category &&
    itemA.category.toLowerCase() === itemB.category.toLowerCase()
      ? 1
      : 0;

  const zoneMatch =
    itemA.zone && itemB.zone && itemA.zone.toLowerCase() === itemB.zone.toLowerCase() ? 1 : 0;

  return computeHybridScore({
    imageSim,
    textSim,
    categoryMatch,
    zoneMatch,
    hasBothImages,
  });
}

async function atlasVectorQuery({ indexName, path, queryVector, filter, limit = 20 }) {
  return Item.aggregate([
    {
      $vectorSearch: {
        index: indexName,
        path,
        queryVector,
        numCandidates: limit * 4,
        limit,
        filter,
      },
    },
    {
      $project: {
        hiddenDetail: 0,
        hiddenDetailEmbedding: 0,
      },
    },
  ]);
}

async function retrieveOppositeCandidates(sourceItem, limit = 20) {
  const targetType = sourceItem.type === 'lost' ? 'found' : 'lost';
  const baseFilter = {
    type: targetType,
    status: { $in: ['open', 'matched'] },
    moderationStatus: 'approved',
  };

  if (env.USE_ATLAS_VECTOR_SEARCH) {
    try {
      const queries = [];
      if (Array.isArray(sourceItem.imageEmbedding) && sourceItem.imageEmbedding.length === 512) {
        queries.push(
          atlasVectorQuery({
            indexName: 'image_embedding_index',
            path: 'imageEmbedding',
            queryVector: sourceItem.imageEmbedding,
            filter: baseFilter,
            limit,
          }),
        );
      }
      if (Array.isArray(sourceItem.textEmbedding) && sourceItem.textEmbedding.length === 384) {
        queries.push(
          atlasVectorQuery({
            indexName: 'text_embedding_index',
            path: 'textEmbedding',
            queryVector: sourceItem.textEmbedding,
            filter: baseFilter,
            limit,
          }),
        );
      }

      if (queries.length > 0) {
        const resultLists = await Promise.all(queries);
        const dedup = new Map();
        for (const list of resultLists) {
          for (const doc of list) {
            dedup.set(String(doc._id), doc);
          }
        }
        return Array.from(dedup.values());
      }
    } catch (err) {
      logger.warn(
        { err: err.message },
        'Atlas $vectorSearch unavailable; falling back to in-process similarity',
      );
    }
  }

  // Local MongoDB fallback: fetch recent active opposite-type items and rank top-N in process
  const pool = await Item.find(baseFilter).sort({ createdAt: -1 }).limit(300).lean();

  if (
    (!sourceItem.imageEmbedding || sourceItem.imageEmbedding.length === 0) &&
    (!sourceItem.textEmbedding || sourceItem.textEmbedding.length === 0)
  ) {
    const srcText = `${sourceItem.title} ${sourceItem.description} ${(sourceItem.colors || []).join(' ')}`;
    return pool
      .map((candidate) => ({
        candidate,
        lex: lexicalTextSimilarity(
          srcText,
          `${candidate.title} ${candidate.description} ${(candidate.colors || []).join(' ')}`,
        ),
      }))
      .sort((a, b) => b.lex - a.lex)
      .slice(0, limit)
      .map((entry) => entry.candidate);
  }

  const ranked = pool
    .map((candidate) => ({
      candidate,
      quickScore:
        0.6 * rescaleSimilarity(cosineSimilarity(sourceItem.imageEmbedding, candidate.imageEmbedding)) +
        0.4 * Math.max(0, cosineSimilarity(sourceItem.textEmbedding, candidate.textEmbedding)),
    }))
    .sort((a, b) => b.quickScore - a.quickScore)
    .slice(0, limit)
    .map((entry) => entry.candidate);

  return ranked;
}

async function findAndPersistMatchesForItem(sourceItem) {
  if (!sourceItem || !['open', 'matched'].includes(sourceItem.status)) {
    return [];
  }

  const candidates = await retrieveOppositeCandidates(sourceItem, 20);
  const createdOrUpdated = [];

  for (const candidate of candidates) {
    const result = scoreItemPair(sourceItem, candidate);
    if (!result.tier) continue;

    const lostItemId = sourceItem.type === 'lost' ? sourceItem._id : candidate._id;
    const foundItemId = sourceItem.type === 'found' ? sourceItem._id : candidate._id;

    const existing = await Match.findOne({ lostItem: lostItemId, foundItem: foundItemId });
    if (existing) {
      existing.scores = result.scores;
      existing.tier = result.tier;
      await existing.save();
      createdOrUpdated.push(existing);
    } else {
      const match = await Match.create({
        lostItem: lostItemId,
        foundItem: foundItemId,
        scores: result.scores,
        tier: result.tier,
      });
      createdOrUpdated.push(match);

      // Notify both reporters of the newly discovered match
      const lostTitle = sourceItem.type === 'lost' ? sourceItem.title : candidate.title;
      const foundTitle = sourceItem.type === 'found' ? sourceItem.title : candidate.title;
      const notifyPayload = {
        matchId: match._id,
        lostItemId,
        foundItemId,
        tier: result.tier,
        score: result.scores.total,
        lostTitle,
        foundTitle,
      };
      await Promise.allSettled([
        notifyUser({
          userId: sourceItem.reporter,
          type: 'match_found',
          payload: { ...notifyPayload, itemId: sourceItem._id },
          emailSubject: `CampusLens: Possible match found for "${sourceItem.title}"`,
          emailText: `We found a ${result.tier} match (${Math.round(result.scores.total * 100)}%) for your report "${sourceItem.title}".`,
        }),
        notifyUser({
          userId: candidate.reporter,
          type: 'match_found',
          payload: { ...notifyPayload, itemId: candidate._id },
          emailSubject: `CampusLens: Possible match found for "${candidate.title}"`,
          emailText: `We found a ${result.tier} match (${Math.round(result.scores.total * 100)}%) for your report "${candidate.title}".`,
        }),
      ]);
    }

    if (candidate.status === 'open') {
      await Item.updateOne({ _id: candidate._id, status: 'open' }, { $set: { status: 'matched' } });
    }
  }

  if (createdOrUpdated.length > 0 && sourceItem.status === 'open') {
    await Item.updateOne({ _id: sourceItem._id, status: 'open' }, { $set: { status: 'matched' } });
    sourceItem.status = 'matched';
  }

  return createdOrUpdated;
}

module.exports = {
  cosineSimilarity,
  lexicalTextSimilarity,
  rescaleSimilarity,
  computeHybridScore,
  scoreItemPair,
  retrieveOppositeCandidates,
  findAndPersistMatchesForItem,
  atlasVectorQuery,
};
