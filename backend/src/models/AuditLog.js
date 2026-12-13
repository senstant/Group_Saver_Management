const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const auditLogSchema = new mongoose.Schema(
  {
    logId: {
      type: String,
      default: () => `LOG-${uuidv4().slice(0, 8).toUpperCase()}`,
      unique: true,
      immutable: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
      immutable: true,
    },
    actionBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true,
    },
    targetEntityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },
    actionType: {
      type: String,
      enum: [
        'CREATE',
        'APPROVE',
        'REJECT',
        'EDIT',
        'DELETE',
        'RULE_CHANGE',
        'ROLE_CHANGE',
        'MEMBER_JOIN',
        'MEMBER_REMOVE',
        'MEMBER_EXIT',
        'WALLET_UPDATE',
        'PROPOSAL_CREATE',
        'PROPOSAL_EXECUTE',
        'LOAN_APPROVE',
        'LOAN_REPAY',
        'PROFIT_SPLIT',
      ],
      required: true,
      immutable: true,
    },
    summary: {
      type: String,
      required: true,
      immutable: true,
    },
    previousValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      immutable: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      immutable: true,
      index: true,
    },
  },
  {
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Enforce strict immutability: block any update or delete operations at schema level
const blockMutation = function (next) {
  next(new Error('AuditLog records are immutable and cannot be modified or deleted.'));
};

auditLogSchema.pre('updateOne', blockMutation);
auditLogSchema.pre('updateMany', blockMutation);
auditLogSchema.pre('findOneAndUpdate', blockMutation);
auditLogSchema.pre('findByIdAndUpdate', blockMutation);
auditLogSchema.pre('deleteOne', blockMutation);
auditLogSchema.pre('deleteMany', blockMutation);
auditLogSchema.pre('findOneAndDelete', blockMutation);
auditLogSchema.pre('findByIdAndDelete', blockMutation);

auditLogSchema.index({ groupId: 1, timestamp: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
