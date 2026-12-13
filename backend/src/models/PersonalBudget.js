const mongoose = require('mongoose');

const personalBudgetSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    month: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    limitAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    alertThresholdPercent: {
      type: Number,
      default: 80,
      min: 10,
      max: 100,
    },
    alertSent80: {
      type: Boolean,
      default: false,
    },
    alertSent100: {
      type: Boolean,
      default: false,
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

personalBudgetSchema.index({ userId: 1, category: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('PersonalBudget', personalBudgetSchema);
