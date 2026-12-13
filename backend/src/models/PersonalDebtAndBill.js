const mongoose = require('mongoose');

const personalDebtAndBillSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recordType: {
      type: String,
      enum: ['I_OWE', 'OWED_TO_ME', 'RECURRING_BILL'],
      required: true,
    },
    personOrVendor: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    remainingAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    dueDayOfMonth: {
      type: Number,
      min: 1,
      max: 28,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    isRecurring: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['PENDING', 'PARTIAL', 'SETTLED'],
      default: 'PENDING',
    },
    lastRemindedMonth: {
      type: String,
      default: null,
    },
    note: {
      type: String,
      default: '',
      maxlength: 300,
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

personalDebtAndBillSchema.index({ userId: 1, recordType: 1, status: 1 });

module.exports = mongoose.model('PersonalDebtAndBill', personalDebtAndBillSchema);
