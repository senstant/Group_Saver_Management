const mongoose = require('mongoose');

const personalTransactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['income', 'expense', 'debt', 'transfer'],
      required: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    wallet: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank'],
      required: true,
    },
    toWallet: {
      type: String,
      enum: ['cash', 'bkash', 'nagad', 'bank', null],
      default: null,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Amount must be positive'],
    },
    note: {
      type: String,
      default: '',
      maxlength: 300,
    },
    isAutoSyncedFromGroup: {
      type: Boolean,
      default: false,
    },
    linkedGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
    },
    linkedGroupTrxId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GroupTransaction',
      default: null,
    },
    clientLocalId: {
      type: String,
      default: null,
    },
    date: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

personalTransactionSchema.index({ userId: 1, date: -1 });
personalTransactionSchema.index({ linkedGroupTrxId: 1 }, { unique: true, sparse: true });
personalTransactionSchema.index({ userId: 1, clientLocalId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('PersonalTransaction', personalTransactionSchema);
