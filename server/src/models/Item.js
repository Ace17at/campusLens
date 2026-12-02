const mongoose = require('mongoose');

const imageSubSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);

const itemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['lost', 'found'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'other',
    },
    colors: {
      type: [String],
      default: [],
    },
    zone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    eventDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    images: {
      type: [imageSubSchema],
      default: [],
    },
    imageEmbedding: {
      type: [Number],
      default: [],
    },
    textEmbedding: {
      type: [Number],
      default: [],
    },
    embeddingStatus: {
      type: String,
      enum: ['pending', 'ready', 'failed'],
      default: 'pending',
    },
    hiddenDetail: {
      type: String,
      select: false,
      default: null,
    },
    hiddenDetailEmbedding: {
      type: [Number],
      select: false,
      default: [],
    },
    hasHiddenDetail: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['open', 'matched', 'claimed', 'returned', 'closed', 'expired'],
      default: 'open',
    },
    moderationStatus: {
      type: String,
      enum: ['approved', 'flagged', 'removed'],
      default: 'approved',
    },
    moderationNote: {
      type: String,
      default: null,
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

itemSchema.index({ type: 1, status: 1, createdAt: -1 });
itemSchema.index({ reporter: 1, createdAt: -1 });
itemSchema.index({ expiresAt: 1 });
itemSchema.index({ embeddingStatus: 1 });

// Safety net: ensure hidden fields are never leaked via JSON serialization
itemSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.hiddenDetail;
    delete ret.hiddenDetailEmbedding;
    return ret;
  },
});

itemSchema.set('toObject', {
  transform(_doc, ret) {
    delete ret.hiddenDetail;
    delete ret.hiddenDetailEmbedding;
    return ret;
  },
});

module.exports = mongoose.model('Item', itemSchema);
