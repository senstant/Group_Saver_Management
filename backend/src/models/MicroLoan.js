const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const repaymentSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    wallet: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank'],
      required: true,
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    note: {
      type: String,
      default: '',
    },
  },
  { _id: true }
);

const microLoanSchema = new mongoose.Schema(
  {
    loanId: {
      type: String,
      default: () => `LN-${uuidv4().slice(0, 8).toUpperCase()}`,
      unique: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    borrowerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    proposalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Proposal',
      default: null,
    },
    principalAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    remainingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    installmentsCount: {
      type: Number,
      default: 1,
      min: 1,
      max: 24,
    },
    installmentsPaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    sourceWallet: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank'],
      default: 'cash',
    },
    reason: {
      type: String,
      required: true,
      maxlength: 400,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'COMPLETED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    repayments: {
      type: [repaymentSchema],
      default: [],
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

microLoanSchema.index({ groupId: 1, borrowerId: 1, status: 1 });

module.exports = mongoose.model('MicroLoan', microLoanSchema);
