const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const proposalSchema = new mongoose.Schema(
  {
    proposalId: {
      type: String,
      default: () => `PRP-${uuidv4().slice(0, 8).toUpperCase()}`,
      unique: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    type: {
      type: String,
      enum: ['WITHDRAWAL', 'LOAN', 'PROFIT_SPLIT'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      maxlength: 500,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    isLoss: {
      type: Boolean,
      default: false,
    },
    sourceWallet: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank'],
      default: 'cash',
    },
    votes: {
      yes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      no: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    },
    requiredPercentage: {
      type: Number,
      default: 70,
      min: 50,
      max: 100,
    },
    votingDeadline: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'APPROVED', 'REJECTED', 'EXECUTED', 'CANCELLED'],
      default: 'ACTIVE',
      index: true,
    },
    executedAt: {
      type: Date,
      default: null,
    },
    executedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

proposalSchema.index({ groupId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Proposal', proposalSchema);
