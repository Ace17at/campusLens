const { z } = require('zod');
const Claim = require('../models/Claim');
const Item = require('../models/Item');
const Match = require('../models/Match');
const AppError = require('../utils/AppError');
const { env } = require('../config/env');
const { logger } = require('../utils/logger');
const mlClient = require('../services/mlClient.service');
const { cosineSimilarity, lexicalTextSimilarity } = require('../services/matching.service');
const { notifyUser } = require('../services/notifications.service');

const createClaimSchema = z.object({
  answer: z.string().trim().min(3).max(1000),
});

const reviewClaimSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNote: z.string().trim().max(500).optional(),
  markReturned: z.boolean().optional(),
});

async function submitClaim(req, res, next) {
  try {
    const { answer } = createClaimSchema.parse(req.body);
    const item = await Item.findById(req.params.id).select('+hiddenDetail +hiddenDetailEmbedding');

    if (!item || item.moderationStatus === 'removed') {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    if (item.reporter.toString() === req.user._id.toString()) {
      throw new AppError('You cannot submit a claim on your own report', 400, 'SELF_CLAIM');
    }

    if (!['open', 'matched'].includes(item.status)) {
      throw new AppError(
        `This item is currently ${item.status} and cannot accept claims`,
        400,
        'ITEM_NOT_CLAIMABLE',
      );
    }

    const existing = await Claim.findOne({ item: item._id, claimant: req.user._id });
    if (existing) {
      if (existing.status === 'approved') {
        throw new AppError('Your claim for this item is already approved', 400, 'ALREADY_APPROVED');
      }
      if (existing.attempts >= env.CLAIM_MAX_ATTEMPTS) {
        throw new AppError(
          `Maximum verification attempts (${env.CLAIM_MAX_ATTEMPTS}) reached for this item`,
          429,
          'MAX_CLAIM_ATTEMPTS',
        );
      }
    }

    let similarity = 0;
    let status = 'needs_review';

    if (item.hiddenDetail) {
      try {
        similarity = await mlClient.similarityText(item.hiddenDetail, answer);
      } catch (err) {
        logger.warn({ err: err.message }, 'ML similarityText failed; using fallback scoring');
        let resolved = false;
        if (Array.isArray(item.hiddenDetailEmbedding) && item.hiddenDetailEmbedding.length > 0) {
          try {
            const ansVecRes = await mlClient.embedText(answer, 'text');
            if (Array.isArray(ansVecRes.embedding)) {
              similarity = cosineSimilarity(item.hiddenDetailEmbedding, ansVecRes.embedding);
              resolved = true;
            }
          } catch {
            resolved = false;
          }
        }
        if (!resolved) {
          similarity = lexicalTextSimilarity(item.hiddenDetail, answer);
        }
      }
      similarity = Number(Math.max(0, Math.min(1, similarity)).toFixed(4));
      status = similarity >= env.CLAIM_SIMILARITY_THRESHOLD ? 'likely_valid' : 'needs_review';
    }

    let claim;
    if (existing) {
      existing.answer = answer;
      existing.similarity = similarity;
      existing.attempts += 1;
      existing.status = status;
      existing.reviewedBy = null;
      existing.reviewNote = null;
      claim = await existing.save();
    } else {
      claim = await Claim.create({
        item: item._id,
        claimant: req.user._id,
        answer,
        similarity,
        attempts: 1,
        status,
      });
    }

    const populated = await Claim.findById(claim._id)
      .populate({
        path: 'item',
        select: '-imageEmbedding -textEmbedding',
        populate: { path: 'reporter', select: 'name role' },
      })
      .populate('claimant', 'name role');

    await notifyUser({
      userId: item.reporter,
      type: 'claim_submitted',
      payload: {
        claimId: claim._id,
        itemId: item._id,
        itemTitle: item.title,
        claimStatus: claim.status,
        similarity: claim.similarity,
      },
      emailSubject: `CampusLens: New claim on "${item.title}"`,
      emailText: `A student submitted a verification claim on "${item.title}" (status: ${claim.status}).`,
    });

    res.status(existing ? 200 : 201).json({
      claim: populated,
      attemptsRemaining: Math.max(0, env.CLAIM_MAX_ATTEMPTS - claim.attempts),
    });
  } catch (err) {
    next(err);
  }
}

async function listMyClaims(req, res, next) {
  try {
    const incoming = req.query.forMyItems === 'true';

    if (incoming) {
      const myItems = await Item.find({ reporter: req.user._id }).select('_id');
      const itemIds = myItems.map((it) => it._id);
      const claims = await Claim.find({ item: { $in: itemIds } })
        .sort({ updatedAt: -1 })
        .populate({
          path: 'item',
          select: '-imageEmbedding -textEmbedding',
        })
        .populate('claimant', 'name email role');
      return res.status(200).json({ claims });
    }

    const claims = await Claim.find({ claimant: req.user._id })
      .sort({ updatedAt: -1 })
      .populate({
        path: 'item',
        select: '-imageEmbedding -textEmbedding',
        populate: { path: 'reporter', select: 'name role' },
      })
      .populate('claimant', 'name role');

    return res.status(200).json({ claims });
  } catch (err) {
    return next(err);
  }
}

async function listItemClaims(req, res, next) {
  try {
    const item = await Item.findById(req.params.id).select('reporter moderationStatus');
    if (!item || item.moderationStatus === 'removed') {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    const isOwner = item.reporter.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError('Only the item reporter or admin can inspect all claims', 403, 'FORBIDDEN');
    }

    const claims = await Claim.find({ item: item._id })
      .sort({ similarity: -1, updatedAt: -1 })
      .populate('claimant', 'name email role');

    return res.status(200).json({ claims });
  } catch (err) {
    return next(err);
  }
}

async function reviewClaim(req, res, next) {
  try {
    const { status, reviewNote, markReturned } = reviewClaimSchema.parse(req.body);
    const claim = await Claim.findById(req.params.id).populate('item');
    if (!claim || !claim.item) {
      throw new AppError('Claim not found', 404, 'CLAIM_NOT_FOUND');
    }

    const isOwner = claim.item.reporter.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError('Not authorized to review this claim', 403, 'FORBIDDEN');
    }

    claim.status = status;
    claim.reviewedBy = req.user._id;
    claim.reviewNote = reviewNote || null;
    await claim.save();

    if (status === 'approved') {
      const nextItemStatus = markReturned ? 'returned' : 'claimed';
      await Item.updateOne({ _id: claim.item._id }, { $set: { status: nextItemStatus } });
      await Match.updateMany(
        { $or: [{ lostItem: claim.item._id }, { foundItem: claim.item._id }] },
        { $set: { status: 'claimed' } },
      );
      await Claim.updateMany(
        { item: claim.item._id, _id: { $ne: claim._id }, status: { $ne: 'rejected' } },
        { $set: { status: 'rejected', reviewNote: 'Another claim was approved' } },
      );
    }

    const updated = await Claim.findById(claim._id)
      .populate({
        path: 'item',
        select: '-imageEmbedding -textEmbedding',
      })
      .populate('claimant', 'name email role');

    await notifyUser({
      userId: claim.claimant,
      type: 'claim_reviewed',
      payload: {
        claimId: claim._id,
        itemId: claim.item._id,
        itemTitle: claim.item.title,
        status: claim.status,
        reviewNote: claim.reviewNote,
      },
      emailSubject: `CampusLens: Your claim on "${claim.item.title}" was ${claim.status}`,
      emailText: `Your claim on "${claim.item.title}" was marked ${claim.status}.`,
    });

    return res.status(200).json({ claim: updated });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  submitClaim,
  listMyClaims,
  listItemClaims,
  reviewClaim,
};
