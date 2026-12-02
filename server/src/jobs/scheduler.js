const cron = require('node-cron');
const Item = require('../models/Item');
const mlClient = require('../services/mlClient.service');
const storage = require('../services/storage.service');
const { findAndPersistMatchesForItem } = require('../services/matching.service');
const { logger } = require('../utils/logger');

async function retryPendingEmbeddings(limit = 20) {
  const candidates = await Item.find({
    embeddingStatus: { $in: ['pending', 'failed'] },
    status: { $in: ['open', 'matched'] },
  })
    .select('+hiddenDetail +hiddenDetailEmbedding')
    .limit(limit);

  let updatedCount = 0;

  for (const item of candidates) {
    try {
      let ok = true;

      if (!item.textEmbedding || item.textEmbedding.length === 0) {
        const res = await mlClient.embedText(`${item.title}. ${item.description}`, 'text');
        if (Array.isArray(res.embedding)) {
          item.textEmbedding = res.embedding;
        } else {
          ok = false;
        }
      }

      if (item.images && item.images.length > 0 && (!item.imageEmbedding || item.imageEmbedding.length === 0)) {
        const buf = await storage.readImageBytes(item.images[0]);
        if (buf) {
          const emb = await mlClient.embedImage(buf);
          if (Array.isArray(emb)) {
            item.imageEmbedding = emb;
          } else {
            ok = false;
          }
        }
      }

      if (
        item.hiddenDetail &&
        (!item.hiddenDetailEmbedding || item.hiddenDetailEmbedding.length === 0)
      ) {
        const hdRes = await mlClient.embedText(item.hiddenDetail, 'text');
        if (Array.isArray(hdRes.embedding)) {
          item.hiddenDetailEmbedding = hdRes.embedding;
        } else {
          ok = false;
        }
      }

      if (ok) {
        item.embeddingStatus = 'ready';
        await item.save();
        await findAndPersistMatchesForItem(item).catch(() => {});
        updatedCount += 1;
      }
    } catch (err) {
      logger.debug({ itemId: item._id, err: err.message }, 'Retry embedding still unavailable');
    }
  }

  return updatedCount;
}

async function expireOldItems() {
  const now = new Date();
  const res = await Item.updateMany(
    {
      expiresAt: { $lte: now },
      status: { $in: ['open', 'matched'] },
    },
    { $set: { status: 'expired' } },
  );
  return res.modifiedCount || 0;
}

function startScheduler() {
  const embeddingTask = cron.schedule('*/2 * * * *', () => {
    retryPendingEmbeddings().catch((err) => {
      logger.error({ err }, 'Embedding retry cron failed');
    });
  });

  const expiryTask = cron.schedule('0 * * * *', () => {
    expireOldItems().catch((err) => {
      logger.error({ err }, 'Item expiry cron failed');
    });
  });

  return () => {
    embeddingTask.stop();
    expiryTask.stop();
  };
}

module.exports = {
  retryPendingEmbeddings,
  expireOldItems,
  startScheduler,
};
