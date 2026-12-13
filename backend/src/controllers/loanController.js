const mongoose = require('mongoose');
const { MicroLoan, Group, AuditLog, User } = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { notifyUser, sendPushNotifications } = require('../services/pushNotificationService');

const requestLoan = async (req, res, next) => {
  try {
    const group = req.group;
    const {
      principalAmount,
      installmentsCount = 3,
      sourceWallet = 'cash',
      reason,
      dueDate,
    } = req.body;

    const amount = Number(principalAmount);
    if (!amount || amount <= 0 || !reason) {
      throw new AppError('Positive principalAmount and reason are required.', 400);
    }
    if ((group.walletBalances[sourceWallet] || 0) < amount) {
      throw new AppError(`Requested amount exceeds available balance in ${sourceWallet} wallet.`, 400);
    }

    const loan = await MicroLoan.create({
      groupId: group._id,
      borrowerId: req.user._id,
      principalAmount: amount,
      remainingAmount: amount,
      installmentsCount: Number(installmentsCount) || 3,
      sourceWallet,
      reason: String(reason).trim(),
      dueDate: dueDate ? new Date(dueDate) : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      status: 'PENDING',
    });

    const admins = await User.find({
      _id: { $in: [group.adminId, ...(group.coAdminIds || [])] },
    });
    await sendPushNotifications(
      admins.map((a) => ({
        userId: a._id,
        groupId: group._id,
        to: a.expoPushToken,
        type: 'LOAN_UPDATE',
        title: `Emergency Loan Request - ${group.groupName}`,
        body: `${req.user.name} requested a micro-loan of ৳${amount}.`,
        data: { groupId: group._id.toString(), loanId: loan._id.toString() },
      }))
    );

    res.status(201).json({
      success: true,
      message: 'Emergency micro-loan request submitted.',
      data: { loan },
    });
  } catch (error) {
    next(error);
  }
};

const getGroupLoans = async (req, res, next) => {
  try {
    const filter = { groupId: req.group._id };
    if (req.query.status) filter.status = req.query.status;

    const loans = await MicroLoan.find(filter)
      .sort({ createdAt: -1 })
      .populate('borrowerId', 'name phone avatarUrl')
      .populate('approvedBy', 'name');

    res.json({
      success: true,
      data: { loans },
    });
  } catch (error) {
    next(error);
  }
};

const approveOrRejectLoan = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { loanId } = req.params;
    const { action, sourceWallet } = req.body;

    if (!['APPROVE', 'REJECT'].includes(action)) {
      throw new AppError('Action must be APPROVE or REJECT.', 400);
    }

    let updatedLoan = null;
    let borrowerUser = null;

    await session.withTransaction(async () => {
      const loan = await MicroLoan.findOne({
        _id: loanId,
        groupId: req.group._id,
      }).session(session);

      if (!loan) {
        throw new AppError('Loan record not found.', 404);
      }
      if (loan.status !== 'PENDING') {
        throw new AppError(`Loan is already ${loan.status}.`, 400);
      }

      const group = await Group.findById(req.group._id).session(session);
      borrowerUser = await User.findById(loan.borrowerId).session(session);

      if (action === 'APPROVE') {
        const walletToUse = sourceWallet || loan.sourceWallet;
        if ((group.walletBalances[walletToUse] || 0) < loan.principalAmount) {
          throw new AppError(`Insufficient balance in ${walletToUse} wallet.`, 400);
        }
        group.walletBalances[walletToUse] -= loan.principalAmount;
        loan.sourceWallet = walletToUse;
        loan.status = 'ACTIVE';
        loan.approvedBy = req.user._id;
        loan.approvedAt = new Date();
        await group.save({ session });
      } else {
        loan.status = 'REJECTED';
        loan.approvedBy = req.user._id;
        loan.approvedAt = new Date();
      }

      await loan.save({ session });
      updatedLoan = loan;

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId: loan.borrowerId,
            targetEntityId: loan._id,
            actionType: action === 'APPROVE' ? 'LOAN_APPROVE' : 'REJECT',
            summary: `${req.user.name} ${action === 'APPROVE' ? 'approved' : 'rejected'} ${borrowerUser?.name || 'member'}'s micro-loan of ৳${loan.principalAmount}`,
            newValue: { status: loan.status, sourceWallet: loan.sourceWallet },
          },
        ],
        { session }
      );
    });

    if (borrowerUser) {
      await notifyUser({
        user: borrowerUser,
        groupId: req.group._id,
        type: 'LOAN_UPDATE',
        title: `Micro-Loan ${updatedLoan.status} - ${req.group.groupName}`,
        body:
          updatedLoan.status === 'ACTIVE'
            ? `Your loan of ৳${updatedLoan.principalAmount} has been approved.`
            : `Your loan request of ৳${updatedLoan.principalAmount} was declined.`,
      });
    }

    res.json({
      success: true,
      message: `Loan ${updatedLoan.status.toLowerCase()} successfully.`,
      data: { loan: updatedLoan },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const recordLoanRepayment = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { loanId } = req.params;
    const { amount, wallet = 'cash', note = '' } = req.body;

    const repayAmount = Number(amount);
    if (!repayAmount || repayAmount <= 0) {
      throw new AppError('Positive repayment amount is required.', 400);
    }
    if (!['cash', 'bkash', 'nagad', 'bank'].includes(wallet)) {
      throw new AppError('Invalid wallet type.', 400);
    }

    let updatedLoan = null;
    let borrowerUser = null;

    await session.withTransaction(async () => {
      const loan = await MicroLoan.findOne({
        _id: loanId,
        groupId: req.group._id,
      }).session(session);

      if (!loan) {
        throw new AppError('Loan not found.', 404);
      }
      if (loan.status !== 'ACTIVE') {
        throw new AppError('Repayments can only be recorded for ACTIVE loans.', 400);
      }
      if (repayAmount > loan.remainingAmount) {
        throw new AppError(
          `Repayment exceeds remaining loan balance (৳${loan.remainingAmount}).`,
          400
        );
      }

      const group = await Group.findById(req.group._id).session(session);
      group.walletBalances[wallet] = (group.walletBalances[wallet] || 0) + repayAmount;
      await group.save({ session });

      loan.repayments.push({
        amount: repayAmount,
        wallet,
        paidAt: new Date(),
        recordedBy: req.user._id,
        note: String(note).trim(),
      });
      loan.remainingAmount = Math.round((loan.remainingAmount - repayAmount) * 100) / 100;
      loan.installmentsPaid += 1;
      if (loan.remainingAmount <= 0) {
        loan.remainingAmount = 0;
        loan.status = 'COMPLETED';
      }

      await loan.save({ session });
      updatedLoan = loan;

      borrowerUser = await User.findById(loan.borrowerId).session(session);

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId: loan.borrowerId,
            targetEntityId: loan._id,
            actionType: 'LOAN_REPAY',
            summary: `${req.user.name} recorded ৳${repayAmount} loan installment from ${borrowerUser?.name || 'member'} (Remaining: ৳${loan.remainingAmount})`,
            newValue: { repayAmount, remainingAmount: loan.remainingAmount, status: loan.status },
          },
        ],
        { session }
      );
    });

    if (borrowerUser) {
      await notifyUser({
        user: borrowerUser,
        groupId: req.group._id,
        type: 'LOAN_UPDATE',
        title: `Loan Repayment Recorded - ${req.group.groupName}`,
        body: `৳${repayAmount} repaid. Remaining loan balance: ৳${updatedLoan.remainingAmount}.`,
      });
    }

    res.json({
      success: true,
      message: 'Loan repayment recorded.',
      data: { loan: updatedLoan },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

module.exports = {
  requestLoan,
  getGroupLoans,
  approveOrRejectLoan,
  recordLoanRepayment,
};
