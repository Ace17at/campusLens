const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema(
  {
    lostItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    foundItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    scores: {
      image: { type: Number, default: 0 },
      text: { type: Number, default: 0 },
      category: { type: Number, default: 0 },
      zone: { type: Number, default: 0 },
      total: { type: Number, required: true },
    },
    tier: {
      type: String,
      enum: ['strong', 'possible'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'dismissed', 'claimed'],
      default: 'pending',
    },
    dismissedBy: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
  },
  { timestamps: true },
);

matchSchema.index({ lostItem: 1, foundItem: 1 }, { unique: true });
matchSchema.index({ lostItem: 1, 'scores.total': -1 });
matchSchema.index({ foundItem: 1, 'scores.total': -1 });

module.exports = mongoose.model('Match', matchSchema);
