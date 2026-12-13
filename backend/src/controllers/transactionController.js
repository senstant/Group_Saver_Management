const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const {
  Group,
  GroupTransaction,
  AuditLog,
  PersonalTransaction,
  User,
} = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { uploadToImgBB } = require('../services/imgbbService');
const { applySmartDepositAllocation } = require('../services/ledgerService');
const { generateDigitalReceiptPdf } = require('../services/receiptService');
const { sendPushNotifications, notifyUser } = require('../services/pushNotificationService');

const generateTrxCode = (prefix = 'TRX') => `${prefix}-${uuidv4().slice(0, 8).toUpperCase()}`;

/**
 * Rebuilds a member's ledger counters (paidMonths, advanceBalance, totalContributed, totalLateFinePaid)
 * deterministically from all approved DEPOSIT transactions in chronological paymentDate order.
 * Guarantees mathematical consistency when an admin edits or deletes a historical entry.
 */
const rebuildMemberLedger = async (group, member, session) => {
  const approvedDeposits = await GroupTransaction.find({
    groupId: group._id,
    userId: member.userId,
    type: 'DEPOSIT',
    status: 'approved',
  })
    .sort({ paymentDate: 1, createdAt: 1 })
    .session(session);

  member.paidMonths = [];
  member.advanceBalance = 0;
  member.totalContributed = 0;
  member.totalLateFinePaid = 0;

  for (const dep of approvedDeposits) {
    const allocation = applySmartDepositAllocation({
      group,
      member,
      paidAmount: dep.amount,
      requestedMonths: dep.forMonths || [],
      paymentDate: dep.paymentDate || new Date(),
      applyLateFine: true,
    });

    member.paidMonths = allocation.updatedPaidMonths;
    member.advanceBalance = allocation.newAdvanceBalance;
    member.totalContributed += allocation.baseDepositAllocated;
    member.totalLateFinePaid += allocation.lateFineAllocated;

    dep.forMonths = allocation.newlyClearedMonths;
    dep.baseDepositAmount = allocation.baseDepositAllocated;
    dep.lateFineApplied = allocation.lateFineAllocated;
    dep.advanceAdded = allocation.advanceDelta;
    await dep.save({ session });
  }
};

/**
 * Syncs an approved Group deposit into the member's Private Personal Finance as "Group Savings".
 */
const syncGroupSavingsToPersonal = async ({ user, group, trx, session }) => {
  const existingSync = await PersonalTransaction.findOne({
    linkedGroupTrxId: trx._id,
  }).session(session);

  if (existingSync) {
    return existingSync;
  }

  const walletKey = trx.paymentMethod;
  if (user && user.personalWallets && typeof user.personalWallets[walletKey] === 'number') {
    user.personalWallets[walletKey] = Math.max(
      0,
      Number((user.personalWallets[walletKey] - trx.amount).toFixed(2))
    );
    await user.save({ session });
  }

  const [personalTrx] = await PersonalTransaction.create(
    [
      {
        userId: trx.userId,
        type: 'expense',
        category: 'Group Savings',
        wallet: walletKey,
        amount: trx.amount,
        note: `Auto-synced deposit to ${group.groupName} (${trx.receiptNumber || trx.trxId})`,
        isAutoSyncedFromGroup: true,
        linkedGroupId: group._id,
        linkedGroupTrxId: trx._id,
        date: trx.paymentDate || new Date(),
      },
    ],
    { session }
  );

  return personalTrx;
};

const submitPaymentRequest = async (req, res, next) => {
  try {
    const group = req.group;
    const {
      amount,
      paymentMethod,
      externalTrxId,
      forMonths,
      paymentDate,
      note,
      proofBase64,
    } = req.body;

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      throw new AppError('Valid positive payment amount is required.', 400);
    }
    if (!['cash', 'bkash', 'nagad', 'bank'].includes(paymentMethod)) {
      throw new AppError('Invalid paymentMethod. Allowed: cash, bkash, nagad, bank.', 400);
    }

    let parsedMonths = [];
    if (Array.isArray(forMonths)) {
      parsedMonths = forMonths;
    } else if (typeof forMonths === 'string' && forMonths.trim()) {
      parsedMonths = forMonths.startsWith('[')
        ? JSON.parse(forMonths)
        : forMonths.split(',').map((s) => s.trim());
    }

    let proofUrl = null;
    let proofDeleteUrl = null;

    if (req.file && req.file.buffer) {
      const uploaded = await uploadToImgBB({
        buffer: req.file.buffer,
        name: `proof_${group.inviteCode}_${Date.now()}`,
      });
      proofUrl = uploaded.displayUrl;
      proofDeleteUrl = uploaded.deleteUrl;
    } else if (proofBase64) {
      const uploaded = await uploadToImgBB({
        base64: proofBase64,
        name: `proof_${group.inviteCode}_${Date.now()}`,
      });
      proofUrl = uploaded.displayUrl;
      proofDeleteUrl = uploaded.deleteUrl;
    }

    const trx = await GroupTransaction.create({
      trxId: generateTrxCode('TRX'),
      groupId: group._id,
      userId: req.user._id,
      type: 'DEPOSIT',
      amount: numericAmount,
      forMonths: parsedMonths,
      paymentMethod,
      externalTrxId: externalTrxId ? String(externalTrxId).trim() : null,
      proofUrl,
      proofDeleteUrl,
      status: 'pending',
      note: note ? String(note).trim() : '',
      paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
    });

    // Notify Admin & Co-Admins for verification
    const verifierIds = [group.adminId, ...(group.coAdminIds || [])];
    const verifiers = await User.find({ _id: { $in: verifierIds } });
    await sendPushNotifications(
      verifiers.map((v) => ({
        userId: v._id,
        groupId: group._id,
        to: v.expoPushToken,
        type: 'GENERAL',
        title: `Payment Approval Request - ${group.groupName}`,
        body: `${req.user.name} submitted ৳${numericAmount} via ${paymentMethod.toUpperCase()}.`,
        data: { groupId: group._id.toString(), trxId: trx._id.toString() },
      }))
    );

    res.status(201).json({
      success: true,
      message: 'Payment request submitted for Admin/Co-Admin verification.',
      data: { transaction: trx },
    });
  } catch (error) {
    next(error);
  }
};

const directCashEntry = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const {
      targetUserId,
      amount,
      paymentMethod = 'cash',
      forMonths = [],
      paymentDate,
      note = 'Direct cash collection by Admin/Co-Admin',
      applyLateFine = true,
    } = req.body;

    const numericAmount = Number(amount);
    if (!targetUserId || !numericAmount || numericAmount <= 0) {
      throw new AppError('targetUserId and positive amount are required.', 400);
    }
    if (!['cash', 'bkash', 'nagad', 'bank'].includes(paymentMethod)) {
      throw new AppError('Invalid paymentMethod.', 400);
    }

    let createdTrx = null;
    let memberUser = null;
    let allocationResult = null;

    await session.withTransaction(async () => {
      const group = await Group.findById(req.group._id).session(session);
      const member = group.members.find(
        (m) => m.userId.toString() === targetUserId && m.status === 'ACTIVE'
      );
      if (!member) {
        throw new AppError('Target active member not found in this group.', 404);
      }

      const paidAt = paymentDate ? new Date(paymentDate) : new Date();
      allocationResult = applySmartDepositAllocation({
        group,
        member,
        paidAmount: numericAmount,
        requestedMonths: Array.isArray(forMonths) ? forMonths : [],
        paymentDate: paidAt,
        applyLateFine: Boolean(applyLateFine),
      });

      member.paidMonths = allocationResult.updatedPaidMonths;
      member.advanceBalance = allocationResult.newAdvanceBalance;
      member.totalContributed += allocationResult.baseDepositAllocated;
      member.totalLateFinePaid += allocationResult.lateFineAllocated;

      group.walletBalances[paymentMethod] =
        (group.walletBalances[paymentMethod] || 0) + numericAmount;

      await group.save({ session });

      const receiptNumber = generateTrxCode('RCPT');
      const [trx] = await GroupTransaction.create(
        [
          {
            trxId: generateTrxCode('TRX'),
            receiptNumber,
            groupId: group._id,
            userId: targetUserId,
            type: 'DEPOSIT',
            amount: numericAmount,
            baseDepositAmount: allocationResult.baseDepositAllocated,
            lateFineApplied: allocationResult.lateFineAllocated,
            advanceAdded: allocationResult.advanceDelta,
            forMonths: allocationResult.newlyClearedMonths,
            paymentMethod,
            status: 'approved',
            isDirectCashEntry: true,
            note,
            paymentDate: paidAt,
            approvedAt: new Date(),
            approvedBy: req.user._id,
          },
        ],
        { session }
      );
      createdTrx = trx;

      memberUser = await User.findById(targetUserId).session(session);
      await syncGroupSavingsToPersonal({ user: memberUser, group, trx, session });

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId,
            targetEntityId: trx._id,
            actionType: 'APPROVE',
            summary: `${req.user.name} recorded direct ${paymentMethod} deposit of ৳${numericAmount} for ${memberUser?.name || targetUserId}`,
            newValue: {
              amount: numericAmount,
              clearedMonths: allocationResult.newlyClearedMonths,
              receiptNumber,
            },
          },
        ],
        { session }
      );
    });

    if (memberUser) {
      await notifyUser({
        user: memberUser,
        groupId: req.group._id,
        type: 'PAYMENT_APPROVED',
        title: `Deposit Recorded - ${req.group.groupName}`,
        body: `৳${numericAmount} received & synced to your Personal Finance. Receipt #${createdTrx.receiptNumber}`,
        data: { trxId: createdTrx._id.toString() },
      });
    }

    res.status(201).json({
      success: true,
      message: 'Direct deposit recorded, approved, and synced.',
      data: {
        transaction: createdTrx,
        allocation: allocationResult,
      },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const approvePaymentRequest = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { trxId } = req.params;
    const { applyLateFine = true } = req.body || {};

    let approvedTrx = null;
    let memberUser = null;
    let allocationResult = null;

    await session.withTransaction(async () => {
      const trx = await GroupTransaction.findOne({
        _id: trxId,
        groupId: req.group._id,
      }).session(session);

      if (!trx) {
        throw new AppError('Transaction not found in this group.', 404);
      }
      if (trx.status !== 'pending') {
        throw new AppError(`Transaction is already ${trx.status}.`, 400);
      }

      const group = await Group.findById(req.group._id).session(session);
      const member = group.members.find(
        (m) => m.userId.toString() === trx.userId.toString() && m.status === 'ACTIVE'
      );
      if (!member) {
        throw new AppError('Member is no longer active in this group.', 400);
      }

      allocationResult = applySmartDepositAllocation({
        group,
        member,
        paidAmount: trx.amount,
        requestedMonths: trx.forMonths || [],
        paymentDate: trx.paymentDate || new Date(),
        applyLateFine: Boolean(applyLateFine),
      });

      member.paidMonths = allocationResult.updatedPaidMonths;
      member.advanceBalance = allocationResult.newAdvanceBalance;
      member.totalContributed += allocationResult.baseDepositAllocated;
      member.totalLateFinePaid += allocationResult.lateFineAllocated;

      group.walletBalances[trx.paymentMethod] =
        (group.walletBalances[trx.paymentMethod] || 0) + trx.amount;

      await group.save({ session });

      trx.status = 'approved';
      trx.approvedAt = new Date();
      trx.approvedBy = req.user._id;
      trx.receiptNumber = trx.receiptNumber || generateTrxCode('RCPT');
      trx.forMonths = allocationResult.newlyClearedMonths;
      trx.baseDepositAmount = allocationResult.baseDepositAllocated;
      trx.lateFineApplied = allocationResult.lateFineAllocated;
      trx.advanceAdded = allocationResult.advanceDelta;
      await trx.save({ session });

      approvedTrx = trx;

      memberUser = await User.findById(trx.userId).session(session);
      await syncGroupSavingsToPersonal({ user: memberUser, group, trx, session });

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId: trx.userId,
            targetEntityId: trx._id,
            actionType: 'APPROVE',
            summary: `${req.user.name} approved ${memberUser?.name || 'member'}'s deposit of ৳${trx.amount} (${trx.receiptNumber})`,
            previousValue: { status: 'pending' },
            newValue: {
              status: 'approved',
              clearedMonths: allocationResult.newlyClearedMonths,
              advanceBalance: allocationResult.newAdvanceBalance,
            },
          },
        ],
        { session }
      );
    });

    if (memberUser) {
      await notifyUser({
        user: memberUser,
        groupId: req.group._id,
        type: 'PAYMENT_APPROVED',
        title: `Payment Approved - ${req.group.groupName}`,
        body: `Your ৳${approvedTrx.amount} deposit is approved! Receipt #${approvedTrx.receiptNumber} generated & synced to Personal Finance.`,
        data: { trxId: approvedTrx._id.toString() },
      });
    }

    res.json({
      success: true,
      message: 'Payment approved, ledger adjusted, and synced to Personal Finance.',
      data: {
        transaction: approvedTrx,
        allocation: allocationResult,
      },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const rejectPaymentRequest = async (req, res, next) => {
  try {
    const { trxId } = req.params;
    const { rejectionReason = 'Payment verification failed' } = req.body || {};

    const trx = await GroupTransaction.findOne({
      _id: trxId,
      groupId: req.group._id,
    });

    if (!trx) {
      throw new AppError('Transaction not found.', 404);
    }
    if (trx.status !== 'pending') {
      throw new AppError(`Cannot reject a transaction that is already ${trx.status}.`, 400);
    }

    trx.status = 'rejected';
    trx.rejectionReason = String(rejectionReason).trim();
    trx.approvedAt = new Date();
    trx.approvedBy = req.user._id;
    await trx.save();

    const memberUser = await User.findById(trx.userId);
    await AuditLog.create({
      groupId: req.group._id,
      actionBy: req.user._id,
      targetUserId: trx.userId,
      targetEntityId: trx._id,
      actionType: 'REJECT',
      summary: `${req.user.name} rejected ${memberUser?.name || 'member'}'s ৳${trx.amount} request (${trx.rejectionReason})`,
      previousValue: { status: 'pending' },
      newValue: { status: 'rejected', rejectionReason: trx.rejectionReason },
    });

    if (memberUser) {
      await notifyUser({
        user: memberUser,
        groupId: req.group._id,
        type: 'PAYMENT_REJECTED',
        title: `Payment Rejected - ${req.group.groupName}`,
        body: `Your ৳${trx.amount} request was rejected: ${trx.rejectionReason}`,
        data: { trxId: trx._id.toString() },
      });
    }

    res.json({
      success: true,
      message: 'Payment request rejected.',
      data: { transaction: trx },
    });
  } catch (error) {
    next(error);
  }
};

const editTransaction = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { trxId } = req.params;
    const { amount, paymentMethod, paymentDate, note } = req.body;

    let updatedTrx = null;

    await session.withTransaction(async () => {
      const trx = await GroupTransaction.findOne({
        _id: trxId,
        groupId: req.group._id,
      }).session(session);

      if (!trx) {
        throw new AppError('Transaction not found.', 404);
      }

      const previousSnapshot = {
        amount: trx.amount,
        paymentMethod: trx.paymentMethod,
        paymentDate: trx.paymentDate,
        note: trx.note,
      };

      const group = await Group.findById(req.group._id).session(session);
      const member = group.members.find(
        (m) => m.userId.toString() === trx.userId.toString()
      );
      if (!member) {
        throw new AppError('Associated member not found in group.', 404);
      }

      const nextAmount = amount !== undefined ? Number(amount) : trx.amount;
      const nextMethod = paymentMethod || trx.paymentMethod;
      if (nextAmount <= 0 || Number.isNaN(nextAmount)) {
        throw new AppError('Amount must be greater than 0.', 400);
      }
      if (!['cash', 'bkash', 'nagad', 'bank'].includes(nextMethod)) {
        throw new AppError('Invalid paymentMethod.', 400);
      }

      if (trx.status === 'approved' && trx.type === 'DEPOSIT') {
        group.walletBalances[trx.paymentMethod] = Math.max(
          0,
          (group.walletBalances[trx.paymentMethod] || 0) - trx.amount
        );
        group.walletBalances[nextMethod] =
          (group.walletBalances[nextMethod] || 0) + nextAmount;
      }

      trx.amount = nextAmount;
      trx.paymentMethod = nextMethod;
      if (paymentDate !== undefined) trx.paymentDate = new Date(paymentDate);
      if (note !== undefined) trx.note = String(note).trim();
      await trx.save({ session });

      if (trx.status === 'approved' && trx.type === 'DEPOSIT') {
        await rebuildMemberLedger(group, member, session);
        await group.save({ session });

        await PersonalTransaction.findOneAndUpdate(
          { linkedGroupTrxId: trx._id },
          {
            $set: {
              amount: nextAmount,
              wallet: nextMethod,
              date: trx.paymentDate,
            },
          },
          { session }
        );
      } else {
        await group.save({ session });
      }

      updatedTrx = trx;
      const memberUser = await User.findById(trx.userId).session(session);

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId: trx.userId,
            targetEntityId: trx._id,
            actionType: 'EDIT',
            summary: `${req.user.name} updated ${memberUser?.name || 'member'}'s deposit from ৳${previousSnapshot.amount} to ৳${nextAmount}`,
            previousValue: previousSnapshot,
            newValue: {
              amount: trx.amount,
              paymentMethod: trx.paymentMethod,
              paymentDate: trx.paymentDate,
              note: trx.note,
            },
          },
        ],
        { session }
      );
    });

    res.json({
      success: true,
      message: 'Transaction updated and permanently logged in Audit Log.',
      data: { transaction: updatedTrx },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const deleteTransaction = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { trxId } = req.params;
    const { reason = 'Removed by Admin' } = req.body || {};

    await session.withTransaction(async () => {
      const trx = await GroupTransaction.findOne({
        _id: trxId,
        groupId: req.group._id,
      }).session(session);

      if (!trx) {
        throw new AppError('Transaction not found.', 404);
      }

      const previousSnapshot = trx.toObject();
      const group = await Group.findById(req.group._id).session(session);
      const member = group.members.find(
        (m) => m.userId.toString() === trx.userId.toString()
      );

      if (trx.status === 'approved' && trx.type === 'DEPOSIT') {
        group.walletBalances[trx.paymentMethod] = Math.max(
          0,
          (group.walletBalances[trx.paymentMethod] || 0) - trx.amount
        );
        await PersonalTransaction.deleteOne({ linkedGroupTrxId: trx._id }).session(session);
      }

      await GroupTransaction.deleteOne({ _id: trx._id }).session(session);

      if (member && trx.status === 'approved' && trx.type === 'DEPOSIT') {
        await rebuildMemberLedger(group, member, session);
      }
      await group.save({ session });

      const memberUser = await User.findById(trx.userId).session(session);

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId: trx.userId,
            targetEntityId: trx._id,
            actionType: 'DELETE',
            summary: `${req.user.name} deleted ${memberUser?.name || 'member'}'s ${trx.status} entry of ৳${trx.amount} (${reason})`,
            previousValue: previousSnapshot,
            newValue: { deleted: true, reason },
          },
        ],
        { session }
      );
    });

    res.json({
      success: true,
      message: 'Transaction deleted and permanently recorded in Audit Log.',
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const getGroupTransactions = async (req, res, next) => {
  try {
    const { status, userId, month } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter = { groupId: req.group._id };
    if (status) filter.status = status;
    if (userId) filter.userId = userId;
    if (month) filter.forMonths = month;

    const [transactions, total] = await Promise.all([
      GroupTransaction.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('userId', 'name phone avatarUrl')
        .populate('approvedBy', 'name'),
      GroupTransaction.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        transactions,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    next(error);
  }
};

const downloadReceiptPdf = async (req, res, next) => {
  try {
    const { trxId } = req.params;
    const trx = await GroupTransaction.findOne({
      _id: trxId,
      groupId: req.group._id,
    })
      .populate('userId', 'name phone email')
      .populate('approvedBy', 'name');

    if (!trx) {
      throw new AppError('Transaction not found.', 404);
    }
    if (trx.status !== 'approved') {
      throw new AppError('Digital receipt is available only for approved payments.', 400);
    }

    const pdfBuffer = await generateDigitalReceiptPdf({
      transaction: trx,
      group: req.group,
      memberUser: trx.userId,
      approverUser: trx.approvedBy,
    });

    const filename = `receipt_${trx.receiptNumber || trx.trxId}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  submitPaymentRequest,
  directCashEntry,
  approvePaymentRequest,
  rejectPaymentRequest,
  editTransaction,
  deleteTransaction,
  getGroupTransactions,
  downloadReceiptPdf,
};
