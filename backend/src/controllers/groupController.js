const crypto = require('crypto');
const mongoose = require('mongoose');
const { Group, User, AuditLog, GroupTransaction, Proposal, MicroLoan } = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { calculateMemberDueStatus, getCurrentYearMonth } = require('../services/ledgerService');
const { calculateExitSettlement } = require('../services/exitSettlementService');
const { sendPushNotifications, notifyUser } = require('../services/pushNotificationService');

const generateUniqueInviteCode = async () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 15; attempt += 1) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i += 1) {
      code += chars[bytes[i] % chars.length];
    }
    const exists = await Group.exists({ inviteCode: code });
    if (!exists) return code;
  }
  throw new AppError('Could not generate a unique invite code. Please retry.', 500);
};

const createGroup = async (req, res, next) => {
  try {
    const {
      groupName,
      description,
      monthlyAmount,
      dueDayOfMonth,
      lateFineEnabled,
      lateFineAmount,
      startMonth,
      targetGoal,
      votingThresholdPercent,
      exitServiceChargePercent,
    } = req.body;

    if (!groupName || !monthlyAmount) {
      throw new AppError('groupName and monthlyAmount are required.', 400);
    }

    const effectiveStartMonth = startMonth || getCurrentYearMonth();
    const inviteCode = await generateUniqueInviteCode();

    const group = await Group.create({
      groupName: String(groupName).trim(),
      description: description ? String(description).trim() : '',
      inviteCode,
      adminId: req.user._id,
      coAdminIds: [],
      monthlyAmount: Number(monthlyAmount),
      dueDayOfMonth: dueDayOfMonth ? Number(dueDayOfMonth) : 10,
      lateFineEnabled: Boolean(lateFineEnabled),
      lateFineAmount: lateFineAmount ? Number(lateFineAmount) : 0,
      startMonth: effectiveStartMonth,
      targetGoal: targetGoal ? Number(targetGoal) : 0,
      votingThresholdPercent: votingThresholdPercent ? Number(votingThresholdPercent) : 70,
      exitServiceChargePercent: exitServiceChargePercent ? Number(exitServiceChargePercent) : 0,
      members: [
        {
          userId: req.user._id,
          role: 'ADMIN',
          joiningStartMonth: effectiveStartMonth,
          status: 'ACTIVE',
        },
      ],
    });

    await User.findByIdAndUpdate(req.user._id, {
      $set: { activeGroupId: group._id },
    });

    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetEntityId: group._id,
      actionType: 'CREATE',
      summary: `${req.user.name} created group "${group.groupName}" (Monthly: ৳${group.monthlyAmount}, Due Day: ${group.dueDayOfMonth})`,
      newValue: {
        monthlyAmount: group.monthlyAmount,
        dueDayOfMonth: group.dueDayOfMonth,
        startMonth: group.startMonth,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Group created successfully.',
      data: { group },
    });
  } catch (error) {
    next(error);
  }
};

const joinGroup = async (req, res, next) => {
  try {
    const { inviteCode, joiningStartMonth } = req.body;
    if (!inviteCode) {
      throw new AppError('6-character invite code is required.', 400);
    }

    const cleanCode = String(inviteCode).trim().toUpperCase();
    const group = await Group.findOne({ inviteCode: cleanCode });
    if (!group) {
      throw new AppError('No group found with this invite code.', 404);
    }

    const existingMember = group.members.find(
      (m) => m.userId.toString() === req.user._id.toString()
    );

    if (existingMember && existingMember.status === 'ACTIVE') {
      throw new AppError('You are already an active member of this group.', 409);
    }

    const startYm = joiningStartMonth || getCurrentYearMonth();
    const effectiveJoinMonth = startYm < group.startMonth ? group.startMonth : startYm;

    if (existingMember && existingMember.status === 'EXITED') {
      existingMember.status = 'ACTIVE';
      existingMember.exitedAt = null;
      existingMember.role = 'MEMBER';
      existingMember.joinedAt = new Date();
      existingMember.joiningStartMonth = effectiveJoinMonth;
    } else {
      group.members.push({
        userId: req.user._id,
        role: 'MEMBER',
        joiningStartMonth: effectiveJoinMonth,
        status: 'ACTIVE',
      });
    }

    await group.save();

    await User.findByIdAndUpdate(req.user._id, {
      $set: { activeGroupId: group._id },
    });

    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetUserId: req.user._id,
      actionType: 'MEMBER_JOIN',
      summary: `${req.user.name} joined the group using invite code ${group.inviteCode}`,
      newValue: { joiningStartMonth: effectiveJoinMonth },
    });

    // Notify Admin & Co-Admins
    const managerIds = [group.adminId, ...(group.coAdminIds || [])];
    const managers = await User.find({ _id: { $in: managerIds } });
    await sendPushNotifications(
      managers.map((m) => ({
        userId: m._id,
        groupId: group._id,
        to: m.expoPushToken,
        type: 'GENERAL',
        title: `New Member Joined ${group.groupName}`,
        body: `${req.user.name} joined the group starting from ${effectiveJoinMonth}.`,
        data: { groupId: group._id.toString() },
      }))
    );

    res.json({
      success: true,
      message: `Joined "${group.groupName}" successfully.`,
      data: { group },
    });
  } catch (error) {
    next(error);
  }
};

const getMyGroups = async (req, res, next) => {
  try {
    const groups = await Group.find({
      members: { $elemMatch: { userId: req.user._id, status: 'ACTIVE' } },
    }).sort({ updatedAt: -1 });

    const now = new Date();
    const enriched = groups.map((group) => {
      const member = group.members.find(
        (m) => m.userId.toString() === req.user._id.toString() && m.status === 'ACTIVE'
      );
      const dueStatus = calculateMemberDueStatus(group, member, now);
      return {
        groupId: group._id,
        groupName: group.groupName,
        inviteCode: group.inviteCode,
        myRole: member.role,
        monthlyAmount: group.monthlyAmount,
        dueDayOfMonth: group.dueDayOfMonth,
        totalFundBalance: group.totalFundBalance,
        targetGoal: group.targetGoal,
        activeMembersCount: group.members.filter((m) => m.status === 'ACTIVE').length,
        myDueStatus: dueStatus,
      };
    });

    res.json({
      success: true,
      data: { groups: enriched },
    });
  } catch (error) {
    next(error);
  }
};

const getGroupDashboard = async (req, res, next) => {
  try {
    const group = await Group.findById(req.group._id).populate(
      'members.userId',
      'name phone email avatarUrl'
    );

    const now = new Date();
    const pendingDeposits = await GroupTransaction.find({
      groupId: group._id,
      status: 'pending',
    })
      .select('userId amount paymentDate')
      .lean();

    const pendingUserSet = new Set(pendingDeposits.map((p) => p.userId.toString()));

    const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');
    const paymentStatusBoard = activeMembers.map((member) => {
      const userObj = member.userId;
      const uid = userObj._id ? userObj._id.toString() : userObj.toString();
      const dueStatus = calculateMemberDueStatus(group, member, now);
      const hasPendingRequest = pendingUserSet.has(uid);

      let displayBadge = dueStatus.badge;
      if (hasPendingRequest && displayBadge !== 'PAID') {
        displayBadge = 'PENDING';
      }

      return {
        userId: uid,
        name: userObj.name || 'Member',
        phone: userObj.phone || '',
        avatarUrl: userObj.avatarUrl || null,
        role: member.role,
        totalContributed: member.totalContributed,
        totalProfitShare: member.totalProfitShare,
        advanceBalance: member.advanceBalance,
        hasPendingRequest,
        displayBadge,
        dueStatus,
      };
    });

    const [activeProposalsCount, pendingApprovalsCount, recentTransactions, recentAuditLogs] =
      await Promise.all([
        Proposal.countDocuments({ groupId: group._id, status: 'ACTIVE' }),
        GroupTransaction.countDocuments({ groupId: group._id, status: 'pending' }),
        GroupTransaction.find({ groupId: group._id })
          .sort({ createdAt: -1 })
          .limit(15)
          .populate('userId', 'name phone')
          .populate('approvedBy', 'name'),
        AuditLog.find({ groupId: group._id })
          .sort({ timestamp: -1 })
          .limit(15)
          .populate('actionBy', 'name'),
      ]);

    const myBoardEntry = paymentStatusBoard.find(
      (entry) => entry.userId === req.user._id.toString()
    );

    const totalFund = group.totalFundBalance;
    const goalProgressPercent =
      group.targetGoal > 0 ? Math.min(100, Math.round((totalFund / group.targetGoal) * 10000) / 100) : 0;

    res.json({
      success: true,
      data: {
        group: {
          groupId: group._id,
          groupName: group.groupName,
          description: group.description,
          inviteCode: group.inviteCode,
          adminId: group.adminId,
          coAdminIds: group.coAdminIds,
          monthlyAmount: group.monthlyAmount,
          dueDayOfMonth: group.dueDayOfMonth,
          lateFineEnabled: group.lateFineEnabled,
          lateFineAmount: group.lateFineAmount,
          startMonth: group.startMonth,
          targetGoal: group.targetGoal,
          votingThresholdPercent: group.votingThresholdPercent,
          exitServiceChargePercent: group.exitServiceChargePercent,
          walletBalances: group.walletBalances,
          totalFundBalance: totalFund,
          goalProgressPercent,
        },
        myRole: req.member.role,
        mySummary: myBoardEntry || null,
        paymentStatusBoard,
        counters: {
          activeProposalsCount,
          pendingApprovalsCount,
          activeMembersCount: activeMembers.length,
        },
        recentTransactions,
        recentAuditLogs,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateGroupRules = async (req, res, next) => {
  try {
    const group = req.group;
    const updatableFields = [
      'groupName',
      'description',
      'monthlyAmount',
      'dueDayOfMonth',
      'lateFineEnabled',
      'lateFineAmount',
      'targetGoal',
      'votingThresholdPercent',
      'exitServiceChargePercent',
    ];

    const previousValue = {};
    const newValue = {};
    const changesSummary = [];

    for (const field of updatableFields) {
      if (req.body[field] !== undefined && req.body[field] !== group[field]) {
        previousValue[field] = group[field];
        group[field] = req.body[field];
        newValue[field] = group[field];
        changesSummary.push(`${field}: ${previousValue[field]} -> ${newValue[field]}`);
      }
    }

    if (changesSummary.length === 0) {
      return res.json({
        success: true,
        message: 'No rule changes detected.',
        data: { group },
      });
    }

    await group.save();

    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetEntityId: group._id,
      actionType: 'RULE_CHANGE',
      summary: `${req.user.name} updated group rules (${changesSummary.join(', ')})`,
      previousValue,
      newValue,
    });

    res.json({
      success: true,
      message: 'Group rules updated and logged.',
      data: { group },
    });
  } catch (error) {
    next(error);
  }
};

const updateWalletLocation = async (req, res, next) => {
  try {
    const group = req.group;
    const { mode, walletBalances, fromWallet, toWallet, amount, note } = req.body;

    const previousValue = { ...group.walletBalances.toObject() };

    if (mode === 'TRANSFER') {
      const transferAmount = Number(amount);
      if (!fromWallet || !toWallet || fromWallet === toWallet || !(transferAmount > 0)) {
        throw new AppError('Valid fromWallet, toWallet, and positive amount are required.', 400);
      }
      if ((group.walletBalances[fromWallet] || 0) < transferAmount) {
        throw new AppError(`Insufficient balance in ${fromWallet} wallet.`, 400);
      }
      group.walletBalances[fromWallet] -= transferAmount;
      group.walletBalances[toWallet] = (group.walletBalances[toWallet] || 0) + transferAmount;
    } else if (walletBalances && typeof walletBalances === 'object') {
      const wallets = ['cash', 'bkash', 'nagad', 'bank'];
      for (const w of wallets) {
        if (walletBalances[w] !== undefined) {
          const val = Number(walletBalances[w]);
          if (val < 0 || Number.isNaN(val)) {
            throw new AppError(`Invalid balance value for ${w}.`, 400);
          }
          group.walletBalances[w] = val;
        }
      }
    } else {
      throw new AppError('Provide either transfer details or updated walletBalances.', 400);
    }

    await group.save();

    const newValue = { ...group.walletBalances.toObject() };

    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetEntityId: group._id,
      actionType: 'WALLET_UPDATE',
      summary:
        mode === 'TRANSFER'
          ? `${req.user.name} moved ৳${amount} from ${fromWallet} to ${toWallet}${note ? ` (${note})` : ''}`
          : `${req.user.name} updated group wallet breakdown`,
      previousValue,
      newValue,
    });

    res.json({
      success: true,
      message: 'Group wallet breakdown updated.',
      data: {
        walletBalances: group.walletBalances,
        totalFundBalance: group.totalFundBalance,
      },
    });
  } catch (error) {
    next(error);
  }
};

const updateMemberRole = async (req, res, next) => {
  try {
    const group = req.group;
    const { userId } = req.params;
    const { role } = req.body;

    if (!['CO_ADMIN', 'MEMBER'].includes(role)) {
      throw new AppError('Role must be CO_ADMIN or MEMBER. Use admin transfer for ADMIN.', 400);
    }

    const targetMember = group.members.find(
      (m) => m.userId.toString() === userId && m.status === 'ACTIVE'
    );
    if (!targetMember) {
      throw new AppError('Active target member not found in group.', 404);
    }
    if (targetMember.role === 'ADMIN') {
      throw new AppError('Cannot demote Admin directly. Transfer Admin role first.', 400);
    }

    const previousRole = targetMember.role;
    targetMember.role = role;

    const coAdminSet = new Set((group.coAdminIds || []).map((id) => id.toString()));
    if (role === 'CO_ADMIN') {
      coAdminSet.add(userId);
    } else {
      coAdminSet.delete(userId);
    }
    group.coAdminIds = Array.from(coAdminSet);

    await group.save();

    const targetUser = await User.findById(userId);
    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetUserId: userId,
      actionType: 'ROLE_CHANGE',
      summary: `${req.user.name} changed ${targetUser?.name || 'member'}'s role from ${previousRole} to ${role}`,
      previousValue: { role: previousRole },
      newValue: { role },
    });

    if (targetUser) {
      await notifyUser({
        user: targetUser,
        groupId: group._id,
        type: 'GENERAL',
        title: `Role Updated in ${group.groupName}`,
        body: `Your role is now ${role}.`,
      });
    }

    res.json({
      success: true,
      message: `Member role updated to ${role}.`,
    });
  } catch (error) {
    next(error);
  }
};

const transferAdminRole = async (req, res, next) => {
  try {
    const group = req.group;
    const { newAdminId } = req.body;

    if (!newAdminId || newAdminId === req.user._id.toString()) {
      throw new AppError('Select another active member to transfer Admin role.', 400);
    }

    const targetMember = group.members.find(
      (m) => m.userId.toString() === newAdminId && m.status === 'ACTIVE'
    );
    if (!targetMember) {
      throw new AppError('Target user is not an active member of this group.', 404);
    }

    const currentAdminMember = group.members.find(
      (m) => m.userId.toString() === req.user._id.toString() && m.status === 'ACTIVE'
    );

    currentAdminMember.role = 'CO_ADMIN';
    targetMember.role = 'ADMIN';
    group.adminId = targetMember.userId;

    const coAdminSet = new Set((group.coAdminIds || []).map((id) => id.toString()));
    coAdminSet.delete(newAdminId);
    coAdminSet.add(req.user._id.toString());
    group.coAdminIds = Array.from(coAdminSet);

    await group.save();

    const newAdminUser = await User.findById(newAdminId);
    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetUserId: newAdminId,
      actionType: 'ROLE_CHANGE',
      summary: `${req.user.name} transferred Admin ownership to ${newAdminUser?.name || newAdminId}`,
      previousValue: { adminId: req.user._id },
      newValue: { adminId: newAdminId },
    });

    if (newAdminUser) {
      await notifyUser({
        user: newAdminUser,
        groupId: group._id,
        type: 'GENERAL',
        title: `You are now Admin of ${group.groupName}`,
        body: `${req.user.name} transferred group Admin control to you.`,
      });
    }

    res.json({
      success: true,
      message: 'Admin role transferred successfully.',
    });
  } catch (error) {
    next(error);
  }
};

const previewExitSettlement = async (req, res, next) => {
  try {
    const group = req.group;
    const targetUserId = req.params.userId || req.user._id.toString();

    if (targetUserId !== req.user._id.toString() && req.member.role !== 'ADMIN') {
      throw new AppError('Only Admin can preview another member’s exit settlement.', 403);
    }

    const member = group.members.find(
      (m) => m.userId.toString() === targetUserId && m.status === 'ACTIVE'
    );
    if (!member) {
      throw new AppError('Active member not found.', 404);
    }

    const activeLoans = await MicroLoan.find({
      groupId: group._id,
      borrowerId: targetUserId,
      status: 'ACTIVE',
    });

    const settlement = calculateExitSettlement({
      group,
      member,
      activeLoans,
    });

    res.json({
      success: true,
      data: { settlement },
    });
  } catch (error) {
    next(error);
  }
};

const executeMemberExit = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const targetUserId = req.params.userId;
    const { payoutWallet = 'cash', reason = 'Member Exit Settlement' } = req.body;

    if (targetUserId === req.group.adminId.toString()) {
      throw new AppError('Transfer Admin role before removing or exiting the Admin.', 400);
    }

    let settlementResult = null;
    let targetUserDoc = null;

    await session.withTransaction(async () => {
      const group = await Group.findById(req.group._id).session(session);
      const member = group.members.find(
        (m) => m.userId.toString() === targetUserId && m.status === 'ACTIVE'
      );
      if (!member) {
        throw new AppError('Active member not found.', 404);
      }

      const activeLoans = await MicroLoan.find({
        groupId: group._id,
        borrowerId: targetUserId,
        status: 'ACTIVE',
      }).session(session);

      settlementResult = calculateExitSettlement({ group, member, activeLoans });
      const netPayable = settlementResult.breakdown.netPayableToMember;

      if (netPayable > 0) {
        if ((group.walletBalances[payoutWallet] || 0) < netPayable) {
          throw new AppError(
            `Insufficient balance in ${payoutWallet} wallet to pay settlement of ৳${netPayable}.`,
            400
          );
        }
        group.walletBalances[payoutWallet] -= netPayable;

        await GroupTransaction.create(
          [
            {
              trxId: `STL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
              receiptNumber: `RCPT-STL-${Date.now()}`,
              groupId: group._id,
              userId: targetUserId,
              type: 'SETTLEMENT',
              amount: netPayable,
              paymentMethod: payoutWallet,
              status: 'approved',
              note: reason,
              paymentDate: new Date(),
              approvedAt: new Date(),
              approvedBy: req.user._id,
            },
          ],
          { session }
        );
      }

      // Close active loans offset against settlement if covered
      for (const loan of activeLoans) {
        loan.remainingAmount = 0;
        loan.status = 'COMPLETED';
        await loan.save({ session });
      }

      member.status = 'EXITED';
      member.exitedAt = new Date();
      member.role = 'MEMBER';
      group.coAdminIds = (group.coAdminIds || []).filter(
        (id) => id.toString() !== targetUserId
      );

      await group.save({ session });

      targetUserDoc = await User.findById(targetUserId).session(session);
      if (targetUserDoc && targetUserDoc.activeGroupId?.toString() === group._id.toString()) {
        targetUserDoc.activeGroupId = null;
        await targetUserDoc.save({ session });
      }

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetUserId,
            actionType: 'MEMBER_EXIT',
            summary: `${req.user.name} completed exit settlement for ${targetUserDoc?.name || targetUserId} (Net Payable: ৳${netPayable})`,
            previousValue: { status: 'ACTIVE' },
            newValue: { status: 'EXITED', settlement: settlementResult.breakdown },
          },
        ],
        { session }
      );
    });

    if (targetUserDoc) {
      await notifyUser({
        user: targetUserDoc,
        groupId: req.group._id,
        type: 'GENERAL',
        title: `Exit Settlement Completed - ${req.group.groupName}`,
        body: `Final settlement calculated: ৳${settlementResult.breakdown.netPayableToMember}.`,
      });
    }

    res.json({
      success: true,
      message: 'Member exit settlement processed.',
      data: { settlement: settlementResult },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const getAuditLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const [logs, total] = await Promise.all([
      AuditLog.find({ groupId: req.group._id })
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('actionBy', 'name role')
        .populate('targetUserId', 'name'),
      AuditLog.countDocuments({ groupId: req.group._id }),
    ]);

    res.json({
      success: true,
      data: {
        logs,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createGroup,
  joinGroup,
  getMyGroups,
  getGroupDashboard,
  updateGroupRules,
  updateWalletLocation,
  updateMemberRole,
  transferAdminRole,
  previewExitSettlement,
  executeMemberExit,
  getAuditLogs,
};
