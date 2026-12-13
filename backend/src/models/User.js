const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const personalWalletsSchema = new mongoose.Schema(
  {
    cash: { type: Number, default: 0, min: 0 },
    bkash: { type: Number, default: 0, min: 0 },
    nagad: { type: Number, default: 0, min: 0 },
    bank: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    pinLockHash: {
      type: String,
      default: null,
      select: false,
    },
    biometricEnabled: {
      type: Boolean,
      default: false,
    },
    expoPushToken: {
      type: String,
      default: null,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    personalWallets: {
      type: personalWalletsSchema,
      default: () => ({ cash: 0, bkash: 0, nagad: 0, bank: 0 }),
    },
    activeGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
    },
    lastBackupAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.userId = ret._id;
        delete ret.passwordHash;
        delete ret.pinLockHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ phone: 1 }, { unique: true });

userSchema.methods.comparePassword = async function (plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

userSchema.methods.comparePin = async function (plainPin) {
  if (!this.pinLockHash) return false;
  return bcrypt.compare(plainPin, this.pinLockHash);
};

module.exports = mongoose.model('User', userSchema);
