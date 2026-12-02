const { z } = require('zod');
const Item = require('../models/Item');
const AppError = require('../utils/AppError');
const { env } = require('../config/env');
const { logger } = require('../utils/logger');
const storage = require('../services/storage.service');
const mlClient = require('../services/mlClient.service');
const { findAndPersistMatchesForItem } = require('../services/matching.service');

const VALID_CATEGORIES = [
  'electronics',
  'wallet',
  'keys',
  'id_card',
  'bag',
  'bottle',
  'book',
  'clothing',
  'accessories',
  'other',
];

function parseColors(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .flatMap((c) => String(c).split(','))
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 5);
  }
  return String(raw)
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 5);
}

const createItemSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(5).max(2000),
  category: z.string().trim().min(1).max(40).default('other'),
  colors: z.union([z.array(z.string()), z.string()]).optional(),
  zone: z.string().trim().min(2).max(100),
  eventDate: z.coerce.date().optional(),
  hiddenDetail: z.string().trim().max(1000).optional(),
});

const updateItemSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  colors: z.union([z.array(z.string()), z.string()]).optional(),
  zone: z.string().trim().min(2).max(100).optional(),
  eventDate: z.coerce.date().optional(),
  status: z.enum(['open', 'matched', 'claimed', 'returned', 'closed']).optional(),
});

const listItemsQuerySchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
  category: z.string().trim().optional(),
  zone: z.string().trim().optional(),
  status: z.enum(['open', 'matched', 'claimed', 'returned', 'closed', 'expired']).optional(),
  color: z.string().trim().optional(),
  mine: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

async function analyzeImage(req, res, next) {
  try {
    const file =
      req.file ||
      (req.files && req.files.image && req.files.image[0]) ||
      (req.files && req.files.file && req.files.file[0]);

    if (!file) {
      throw new AppError('Image file is required', 400, 'MISSING_IMAGE');
    }
    if (!storage.isValidImageBuffer(file.buffer)) {
      throw new AppError('Invalid or corrupted image file signature', 400, 'INVALID_IMAGE_SIGNATURE');
    }

    try {
      const analysis = await mlClient.analyzeImage(
        file.buffer,
        file.originalname,
        file.mimetype,
      );
      return res.status(200).json({
        quality: analysis.quality,
        category: analysis.category,
        colors: analysis.colors,
      });
    } catch (err) {
      logger.warn({ err: err.message }, 'ML analyze-image failed; returning fallback');
      return res.status(503).json({
        error: {
          code: 'ML_UNAVAILABLE',
          message: 'AI auto-tagging is temporarily unavailable. You can still fill tags manually.',
        },
      });
    }
  } catch (err) {
    return next(err);
  }
}

async function createItem(req, res, next) {
  try {
    const parsed = createItemSchema.parse(req.body);
    const files = Array.isArray(req.files) ? req.files : [];

    for (const file of files) {
      if (!storage.isValidImageBuffer(file.buffer)) {
        throw new AppError(
          'Uploaded file does not match a valid image signature',
          400,
          'INVALID_IMAGE_SIGNATURE',
        );
      }
    }

    let imageEmbedding = [];
    let textEmbedding = [];
    let hiddenDetailEmbedding = [];
    let embeddingStatus = 'ready';
    let autoCategory = parsed.category;
    let autoColors = parseColors(parsed.colors);

    // 1. If image(s) provided, run quality gate + CLIP embedding on primary image
    if (files.length > 0) {
      const primary = files[0];
      try {
        const analysis = await mlClient.analyzeImage(
          primary.buffer,
          primary.originalname,
          primary.mimetype,
        );
        if (analysis.quality && analysis.quality.passed === false) {
          throw new AppError(
            analysis.quality.reason || 'Uploaded image failed quality check',
            422,
            'IMAGE_QUALITY_FAILED',
            analysis.quality,
          );
        }
        if (Array.isArray(analysis.embedding)) {
          imageEmbedding = analysis.embedding;
        }
        if (
          (!parsed.category || parsed.category === 'other') &&
          analysis.category?.label
        ) {
          autoCategory = analysis.category.label;
        }
        if (autoColors.length === 0 && Array.isArray(analysis.colors)) {
          autoColors = analysis.colors;
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        embeddingStatus = 'failed';
        logger.warn({ err: err.message }, 'ML image analysis unavailable during item creation');
      }
    }

    // 2. Upload images to Cloudinary or local fallback after quality gate passes
    const uploadedImages = [];
    try {
      for (const file of files) {
        const uploaded = await storage.uploadBuffer(file.buffer, file.mimetype);
        uploadedImages.push(uploaded);
      }
    } catch (err) {
      for (const img of uploadedImages) {
        await storage.deleteImage(img.publicId);
      }
      throw err;
    }

    // 3. Text embedding for title + description
    const combinedText = `${parsed.title}. ${parsed.description}`;
    try {
      const textRes = await mlClient.embedText(combinedText, 'text');
      if (Array.isArray(textRes.embedding)) {
        textEmbedding = textRes.embedding;
      }
    } catch (err) {
      embeddingStatus = 'failed';
      logger.warn({ err: err.message }, 'ML text embedding unavailable during item creation');
    }

    // 4. Hidden detail embedding for ownership verification
    const cleanHidden = parsed.hiddenDetail ? parsed.hiddenDetail.trim() : '';
    if (cleanHidden) {
      try {
        const hdRes = await mlClient.embedText(cleanHidden, 'text');
        if (Array.isArray(hdRes.embedding)) {
          hiddenDetailEmbedding = hdRes.embedding;
        }
      } catch (err) {
        embeddingStatus = 'failed';
        logger.warn({ err: err.message }, 'ML hidden detail embedding failed');
      }
    }

    const expiresAt = new Date(Date.now() + env.ITEM_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    const item = await Item.create({
      type: parsed.type,
      title: parsed.title,
      description: parsed.description,
      category: VALID_CATEGORIES.includes(autoCategory) ? autoCategory : parsed.category,
      colors: autoColors,
      zone: parsed.zone,
      eventDate: parsed.eventDate || new Date(),
      images: uploadedImages,
      imageEmbedding,
      textEmbedding,
      embeddingStatus,
      hiddenDetail: cleanHidden || null,
      hiddenDetailEmbedding,
      hasHiddenDetail: Boolean(cleanHidden),
      reporter: req.user._id,
      expiresAt,
    });

    const matches = await findAndPersistMatchesForItem(item).catch((err) => {
      logger.warn({ err: err.message }, 'Initial matching failed gracefully');
      return [];
    });

    const publicItem = await Item.findById(item._id)
      .select('-imageEmbedding -textEmbedding')
      .populate('reporter', 'name role');

    res.status(201).json({ item: publicItem, matchCount: matches.length });
  } catch (err) {
    next(err);
  }
}

async function listItems(req, res, next) {
  try {
    const query = listItemsQuerySchema.parse(req.query);
    const filter = { moderationStatus: { $ne: 'removed' } };

    if (query.type) filter.type = query.type;
    if (query.category) filter.category = query.category;
    if (query.zone) filter.zone = query.zone;
    if (query.status) filter.status = query.status;
    if (query.color) filter.colors = query.color.toLowerCase();
    if (query.mine === 'true') {
      if (!req.user) {
        throw new AppError('Authentication required for mine=true filter', 401, 'UNAUTHORIZED');
      }
      filter.reporter = req.user._id;
    }
    if (query.q) {
      const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
        { zone: { $regex: escaped, $options: 'i' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      Item.find(filter)
        .select('-imageEmbedding -textEmbedding')
        .populate('reporter', 'name role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit),
      Item.countDocuments(filter),
    ]);

    res.status(200).json({
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getItemById(req, res, next) {
  try {
    const item = await Item.findById(req.params.id)
      .select('-imageEmbedding -textEmbedding')
      .populate('reporter', 'name role');

    if (!item || item.moderationStatus === 'removed') {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    res.status(200).json({ item });
  } catch (err) {
    next(err);
  }
}

async function updateItem(req, res, next) {
  try {
    const updates = updateItemSchema.parse(req.body);
    const item = await Item.findById(req.params.id);
    if (!item || item.moderationStatus === 'removed') {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    const isOwner = item.reporter.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError('Not authorized to modify this item', 403, 'FORBIDDEN');
    }

    const textChanged =
      (updates.title && updates.title !== item.title) ||
      (updates.description && updates.description !== item.description);

    if (updates.title !== undefined) item.title = updates.title;
    if (updates.description !== undefined) item.description = updates.description;
    if (updates.category !== undefined) item.category = updates.category;
    if (updates.colors !== undefined) item.colors = parseColors(updates.colors);
    if (updates.zone !== undefined) item.zone = updates.zone;
    if (updates.eventDate !== undefined) item.eventDate = updates.eventDate;
    if (updates.status !== undefined) item.status = updates.status;

    if (textChanged) {
      try {
        const textRes = await mlClient.embedText(`${item.title}. ${item.description}`, 'text');
        if (Array.isArray(textRes.embedding)) {
          item.textEmbedding = textRes.embedding;
          item.embeddingStatus = 'ready';
        }
      } catch {
        item.embeddingStatus = 'failed';
      }
    }

    await item.save();
    const clean = await Item.findById(item._id)
      .select('-imageEmbedding -textEmbedding')
      .populate('reporter', 'name role');

    res.status(200).json({ item: clean });
  } catch (err) {
    next(err);
  }
}

async function deleteItem(req, res, next) {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) {
      throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    }

    const isOwner = item.reporter.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError('Not authorized to delete this item', 403, 'FORBIDDEN');
    }

    for (const img of item.images || []) {
      await storage.deleteImage(img.publicId);
    }

    await item.deleteOne();
    res.status(200).json({ message: 'Item deleted' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  analyzeImage,
  createItem,
  listItems,
  getItemById,
  updateItem,
  deleteItem,
  VALID_CATEGORIES,
};
