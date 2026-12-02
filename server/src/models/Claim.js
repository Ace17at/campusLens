const mongoose = require('mongoose');

const claimSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    answer: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    similarity: {
      type: Number,
      default: 0,
    },
    attempts: {
      type: Number,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      enum: ['pending', 'likely_valid', 'needs_review', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewNote: {
      type: String,
      default: null,
    },
  },
  { timestamps: true },
);

claimSchema.index({ item: 1, claimant: 1 });
claimSchema.index({ claimant: 1, createdAt: -1 });

module.exports = mongoose.model('Claim', claimSchema);
