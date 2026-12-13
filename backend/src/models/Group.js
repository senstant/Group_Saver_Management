const mongoose = require('mongoose');

const groupMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['ADMIN', 'CO_ADMIN', 'MEMBER'],
      default: 'MEMBER',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    joiningStartMonth: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXITED'],
      default: 'ACTIVE',
    },
    exitedAt: {
      type: Date,
      default: null,
    },
    paidMonths: {
      type: [String],
      default: [],
    },
    advanceBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalContributed: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalLateFinePaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalProfitShare: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const walletBalancesSchema = new mongoose.Schema(
  {
    cash: { type: Number, default: 0, min: 0 },
    bkash: { type: Number, default: 0, min: 0 },
    nagad: { type: Number, default: 0, min: 0 },
    bank: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const groupSchema = new mongoose.Schema(
  {
    groupName: {
      type: String,
      required: [true, 'Group name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    description: {
      type: String,
      default: '',
      maxlength: 500,
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      minlength: 6,
      maxlength: 6,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    coAdminIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    monthlyAmount: {
      type: Number,
      required: [true, 'Monthly minimum deposit amount is required'],
      min: [1, 'Monthly amount must be at least 1'],
    },
    dueDayOfMonth: {
      type: Number,
      required: [true, 'Due day of month is required'],
      min: 1,
      max: 28,
      default: 10,
    },
    lateFineEnabled: {
      type: Boolean,
      default: false,
    },
    lateFineAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    startMonth: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    targetGoal: {
      type: Number,
      default: 0,
      min: 0,
    },
    votingThresholdPercent: {
      type: Number,
      default: 70,
      min: 50,
      max: 100,
    },
    exitServiceChargePercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 50,
    },
    walletBalances: {
      type: walletBalancesSchema,
      default: () => ({ cash: 0, bkash: 0, nagad: 0, bank: 0 }),
    },
    members: {
      type: [groupMemberSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.groupId = ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

groupSchema.virtual('totalFundBalance').get(function () {
  const wb = this.walletBalances || { cash: 0, bkash: 0, nagad: 0, bank: 0 };
  return (wb.cash || 0) + (wb.bkash || 0) + (wb.nagad || 0) + (wb.bank || 0);
});

groupSchema.index({ inviteCode: 1 }, { unique: true });
groupSchema.index({ 'members.userId': 1 });

module.exports = mongoose.model('Group', groupSchema);
