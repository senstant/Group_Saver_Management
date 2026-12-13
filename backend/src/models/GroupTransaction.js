const mongoose = require('mongoose');

const groupTransactionSchema = new mongoose.Schema(
  {
    trxId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    receiptNumber: {
      type: String,
      unique: true,
      sparse: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['DEPOSIT', 'LATE_FINE', 'PROFIT_SHARE', 'WITHDRAWAL', 'SETTLEMENT'],
      default: 'DEPOSIT',
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [1, 'Amount must be greater than 0'],
    },
    baseDepositAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lateFineApplied: {
      type: Number,
      default: 0,
      min: 0,
    },
    advanceAdded: {
      type: Number,
      default: 0,
      min: 0,
    },
    forMonths: {
      type: [String],
      default: [],
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank'],
      required: true,
    },
    externalTrxId: {
      type: String,
      default: null,
      trim: true,
    },
    proofUrl: {
      type: String,
      default: null,
    },
    proofDeleteUrl: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    isDirectCashEntry: {
      type: Boolean,
      default: false,
    },
    note: {
      type: String,
      default: '',
      maxlength: 300,
    },
    rejectionReason: {
      type: String,
      default: null,
      maxlength: 300,
    },
    // Dual Timestamp 1: When the member actually sent/paid the money
    paymentDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    // Dual Timestamp 2: When Admin/Co-Admin approved it in the app
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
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

groupTransactionSchema.index({ groupId: 1, status: 1, createdAt: -1 });
groupTransactionSchema.index({ groupId: 1, userId: 1, paymentDate: -1 });

module.exports = mongoose.model('GroupTransaction', groupTransactionSchema);
