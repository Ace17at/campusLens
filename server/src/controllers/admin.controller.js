const { z } = require('zod');
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const Match = require('../models/Match');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { notifyUser } = require('../services/notifications.service');

const moderateItemSchema = z.object({
  moderationStatus: z.enum(['approved', 'flagged', 'removed']).optional(),
  status: z.enum(['open', 'matched', 'claimed', 'returned', 'closed', 'expired']).optional(),
  moderationNote: z.string().trim().max(500).optional(),
});

async function getStats(_req, res, next) {
  try {
    const [
      totalItems,
      lostCount,
      foundCount,
      returnedCount,
      claimedCount,
      openCount,
      matchedCount,
      totalUsers,
      totalMatches,
      totalClaims,
      pendingClaims,
      byCategory,
      byZone,
      timelineRaw,
    ] = await Promise.all([
      Item.countDocuments({ moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ type: 'lost', moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ type: 'found', moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ status: 'returned', moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ status: 'claimed', moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ status: 'open', moderationStatus: { $ne: 'removed' } }),
      Item.countDocuments({ status: 'matched', moderationStatus: { $ne: 'removed' } }),
      User.countDocuments({}),
      Match.countDocuments({}),
      Claim.countDocuments({}),
      Claim.countDocuments({ status: { $in: ['pending', 'likely_valid', 'needs_review'] } }),
      Item.aggregate([
        { $match: { moderationStatus: { $ne: 'removed' } } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Item.aggregate([
        { $match: { moderationStatus: { $ne: 'removed' } } },
        { $group: { _id: '$zone', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Item.aggregate([
        {
          $match: {
            moderationStatus: { $ne: 'removed' },
            createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
          },
        },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              type: '$type',
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]),
    ]);

    const timelineMap = new Map();
    for (const row of timelineRaw) {
      const date = row._id.date;
      if (!timelineMap.has(date)) {
        timelineMap.set(date, { date, lost: 0, found: 0 });
      }
      timelineMap.get(date)[row._id.type] = row.count;
    }

    const recoveryRate =
      totalItems > 0 ? Number((((returnedCount + claimedCount) / totalItems) * 100).toFixed(1)) : 0;

    res.status(200).json({
      summary: {
        totalItems,
        lostCount,
        foundCount,
        returnedCount,
        claimedCount,
        openCount,
        matchedCount,
        recoveryRate,
        totalUsers,
        totalMatches,
        totalClaims,
        pendingClaims,
      },
      byCategory: byCategory.map((c) => ({ category: c._id, count: c.count })),
      byZone: byZone.map((z) => ({ zone: z._id, count: z.count })),
      timeline: Array.from(timelineMap.values()),
    });
  } catch (err) {
    next(err);
  }
}

async function getQueue(req, res, next) {
  try {
    const showAll = req.query.all === 'true';
    const itemFilter = showAll ? {} : { moderationStatus: 'flagged' };

    const [items, disputedClaims] = await Promise.all([
      Item.find(itemFilter)
        .select('-imageEmbedding -textEmbedding')
        .populate('reporter', 'name email role')
        .sort({ updatedAt: -1 })
        .limit(50),
      Claim.find({ status: { $in: ['needs_review', 'likely_valid'] } })
        .populate({ path: 'item', select: '-imageEmbedding -textEmbedding' })
        .populate('claimant', 'name email role')
        .sort({ updatedAt: -1 })
        .limit(50),
    ]);

    res.status(200).json({ items, claims: disputedClaims });
  } catch (err) {
    next(err);
  }
}

async function moderateItem(req, res, next) {
  try {
    const updates = moderateItemSchema.parse(req.body);
    const item = await Item.findById(req.params.id);
    if (!item) {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    if (updates.moderationStatus !== undefined) {
      item.moderationStatus = updates.moderationStatus;
    }
    if (updates.status !== undefined) {
      item.status = updates.status;
    }
    if (updates.moderationNote !== undefined) {
      item.moderationNote = updates.moderationNote;
    }

    await item.save();

    if (updates.moderationStatus && updates.moderationStatus !== 'approved') {
      await notifyUser({
        userId: item.reporter,
        type: 'item_moderated',
        payload: {
          itemId: item._id,
          title: item.title,
          moderationStatus: item.moderationStatus,
          moderationNote: item.moderationNote,
        },
      });
    }

    const clean = await Item.findById(item._id)
      .select('-imageEmbedding -textEmbedding')
      .populate('reporter', 'name email role');

    res.status(200).json({ item: clean });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStats,
  getQueue,
  moderateItem,
};
