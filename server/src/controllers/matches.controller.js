const Item = require('../models/Item');
const Match = require('../models/Match');
const AppError = require('../utils/AppError');
const { findAndPersistMatchesForItem } = require('../services/matching.service');

async function getItemMatches(req, res, next) {
  try {
    const item = await Item.findById(req.params.id).lean();
    if (!item || item.moderationStatus === 'removed') {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    const filter =
      item.type === 'lost'
        ? { lostItem: item._id, status: { $ne: 'dismissed' } }
        : { foundItem: item._id, status: { $ne: 'dismissed' } };

    let matches = await Match.find(filter)
      .sort({ 'scores.total': -1 })
      .populate({
        path: 'lostItem',
        select: '-imageEmbedding -textEmbedding',
        populate: { path: 'reporter', select: 'name role' },
      })
      .populate({
        path: 'foundItem',
        select: '-imageEmbedding -textEmbedding',
        populate: { path: 'reporter', select: 'name role' },
      });

    // If an item had no persisted matches yet (e.g., created while ML was offline), evaluate on demand
    if (matches.length === 0 && ['open', 'matched'].includes(item.status)) {
      const anyExisting = await Match.exists(
        item.type === 'lost' ? { lostItem: item._id } : { foundItem: item._id },
      );
      if (!anyExisting) {
        await findAndPersistMatchesForItem(item).catch(() => {});
        matches = await Match.find(filter)
          .sort({ 'scores.total': -1 })
          .populate({
            path: 'lostItem',
            select: '-imageEmbedding -textEmbedding',
            populate: { path: 'reporter', select: 'name role' },
          })
          .populate({
            path: 'foundItem',
            select: '-imageEmbedding -textEmbedding',
            populate: { path: 'reporter', select: 'name role' },
          });
      }
    }

    res.status(200).json({ matches });
  } catch (err) {
    next(err);
  }
}

async function dismissMatch(req, res, next) {
  try {
    const match = await Match.findById(req.params.id)
      .populate('lostItem', 'reporter')
      .populate('foundItem', 'reporter');

    if (!match) {
      throw new AppError('Match not found', 404, 'MATCH_NOT_FOUND');
    }

    const userId = req.user._id.toString();
    const isLostOwner = match.lostItem?.reporter?.toString() === userId;
    const isFoundOwner = match.foundItem?.reporter?.toString() === userId;
    if (!isLostOwner && !isFoundOwner && req.user.role !== 'admin') {
      throw new AppError('Not authorized to dismiss this match', 403, 'FORBIDDEN');
    }

    match.status = 'dismissed';
    if (!match.dismissedBy.some((id) => id.toString() === userId)) {
      match.dismissedBy.push(req.user._id);
    }
    await match.save();

    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getItemMatches,
  dismissMatch,
};
