const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const {
  Proposal,
  Group,
  GroupTransaction,
  AuditLog,
  MicroLoan,
  User,
} = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { calculateProRataDistribution } = require('../services/profitSplitService');
const { sendPushNotifications } = require('../services/pushNotificationService');

const computeVoteStats = (proposal, activeMembersCount) => {
  const yesCount = (proposal.votes?.yes || []).length;
  const noCount = (proposal.votes?.no || []).length;
  const totalDenominator = Math.max(1, activeMembersCount);
  const yesPercentage = Math.round((yesCount / totalDenominator) * 10000) / 100;
  const passed = yesPercentage >= (proposal.requiredPercentage || 70);
  return {
    yesCount,
    noCount,
    totalActiveMembers: activeMembersCount,
    yesPercentage,
    requiredPercentage: proposal.requiredPercentage || 70,
    passed,
  };
};

const createProposal = async (req, res, next) => {
  try {
    const group = req.group;
    const {
      type,
      title,
      description,
      amount,
      isLoss = false,
      sourceWallet = 'cash',
      votingDeadline,
      targetUserId,
    } = req.body;

    if (!['WITHDRAWAL', 'LOAN', 'PROFIT_SPLIT'].includes(type)) {
      throw new AppError('Proposal type must be WITHDRAWAL, LOAN, or PROFIT_SPLIT.', 400);
    }
    if ((type === 'WITHDRAWAL' || type === 'PROFIT_SPLIT') && req.member.role !== 'ADMIN') {
      throw new AppError('Only Group Admin can create withdrawal or profit-split proposals.', 403);
    }
    if (!title || !description || !(Number(amount) > 0)) {
      throw new AppError('title, description, and positive amount are required.', 400);
    }

    const proposal = await Proposal.create({
      groupId: group._id,
      createdBy: req.user._id,
      targetUserId: targetUserId || (type === 'LOAN' ? req.user._id : null),
      type,
      title: String(title).trim(),
      description: String(description).trim(),
      amount: Number(amount),
      isLoss: Boolean(isLoss),
      sourceWallet,
      requiredPercentage: group.votingThresholdPercent || 70,
      votingDeadline: votingDeadline ? new Date(votingDeadline) : undefined,
      votes: { yes: [req.user._id], no: [] },
    });

    await AuditLog.create({
      groupId: group._id,
      actionBy: req.user._id,
      targetEntityId: proposal._id,
      actionType: 'PROPOSAL_CREATE',
      summary: `${req.user.name} created ${type} proposal "${proposal.title}" for ৳${proposal.amount}`,
      newValue: { type, amount: proposal.amount, requiredPercentage: proposal.requiredPercentage },
    });

    const activeUserIds = group.members
      .filter((m) => m.status === 'ACTIVE' && m.userId.toString() !== req.user._id.toString())
      .map((m) => m.userId);
    const membersToNotify = await User.find({ _id: { $in: activeUserIds } });

    await sendPushNotifications(
      membersToNotify.map((u) => ({
        userId: u._id,
        groupId: group._id,
        to: u.expoPushToken,
        type: 'PROPOSAL_VOTE',
        title: `New Vote Required - ${group.groupName}`,
        body: `${proposal.title} (৳${proposal.amount}). Cast your Yes/No vote!`,
        data: { groupId: group._id.toString(), proposalId: proposal._id.toString() },
      }))
    );

    res.status(201).json({
      success: true,
      message: 'Proposal created and sent to members for voting.',
      data: { proposal },
    });
  } catch (error) {
    next(error);
  }
};

const getGroupProposals = async (req, res, next) => {
  try {
    const group = req.group;
    const activeCount = group.members.filter((m) => m.status === 'ACTIVE').length;
    const filter = { groupId: group._id };
    if (req.query.status) filter.status = req.query.status;

    const proposals = await Proposal.find(filter)
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name')
      .populate('targetUserId', 'name');

    const userIdStr = req.user._id.toString();
    const enriched = proposals.map((p) => {
      const obj = p.toJSON();
      const votedYes = (p.votes?.yes || []).some((id) => id.toString() === userIdStr);
      const votedNo = (p.votes?.no || []).some((id) => id.toString() === userIdStr);
      return {
        ...obj,
        voteStats: computeVoteStats(p, activeCount),
        myVote: votedYes ? 'YES' : votedNo ? 'NO' : null,
      };
    });

    res.json({
      success: true,
      data: { proposals: enriched },
    });
  } catch (error) {
    next(error);
  }
};

const castVote = async (req, res, next) => {
  try {
    const { proposalId } = req.params;
    const { vote } = req.body;

    if (!['YES', 'NO'].includes(String(vote).toUpperCase())) {
      throw new AppError('Vote must be YES or NO.', 400);
    }

    const proposal = await Proposal.findOne({
      _id: proposalId,
      groupId: req.group._id,
    });
    if (!proposal) {
      throw new AppError('Proposal not found.', 404);
    }
    if (!['ACTIVE', 'APPROVED'].includes(proposal.status)) {
      throw new AppError(`Voting is closed for this proposal (${proposal.status}).`, 400);
    }
    if (proposal.votingDeadline && new Date() > new Date(proposal.votingDeadline)) {
      throw new AppError('Voting deadline has passed.', 400);
    }

    const userIdStr = req.user._id.toString();
    proposal.votes.yes = proposal.votes.yes.filter((id) => id.toString() !== userIdStr);
    proposal.votes.no = proposal.votes.no.filter((id) => id.toString() !== userIdStr);

    if (String(vote).toUpperCase() === 'YES') {
      proposal.votes.yes.push(req.user._id);
    } else {
      proposal.votes.no.push(req.user._id);
    }

    const activeCount = req.group.members.filter((m) => m.status === 'ACTIVE').length;
    const stats = computeVoteStats(proposal, activeCount);

    if (stats.passed) {
      proposal.status = 'APPROVED';
    } else if (proposal.status === 'APPROVED') {
      proposal.status = 'ACTIVE';
    }

    await proposal.save();

    res.json({
      success: true,
      message: `Your vote (${String(vote).toUpperCase()}) has been recorded.`,
      data: {
        proposal,
        voteStats: stats,
      },
    });
  } catch (error) {
    next(error);
  }
};

const executeProposal = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { proposalId } = req.params;
    const { dueDate, installmentsCount = 3 } = req.body || {};

    let executionResult = null;

    await session.withTransaction(async () => {
      const proposal = await Proposal.findOne({
        _id: proposalId,
        groupId: req.group._id,
      }).session(session);

      if (!proposal) {
        throw new AppError('Proposal not found.', 404);
      }
      if (proposal.status === 'EXECUTED') {
        throw new AppError('Proposal has already been executed.', 400);
      }

      const group = await Group.findById(req.group._id).session(session);
      const activeCount = group.members.filter((m) => m.status === 'ACTIVE').length;
      const stats = computeVoteStats(proposal, activeCount);

      if (proposal.status !== 'APPROVED' && !stats.passed) {
        throw new AppError(
          `Cannot execute proposal: requires ${stats.requiredPercentage}% YES votes (currently ${stats.yesPercentage}%).`,
          400
        );
      }

      if (proposal.type === 'WITHDRAWAL') {
        const currentWallet = group.walletBalances[proposal.sourceWallet] || 0;
        if (currentWallet < proposal.amount) {
          throw new AppError(
            `Insufficient balance in ${proposal.sourceWallet} wallet (available: ৳${currentWallet}).`,
            400
          );
        }
        group.walletBalances[proposal.sourceWallet] -= proposal.amount;

        await GroupTransaction.create(
          [
            {
              trxId: `WDR-${uuidv4().slice(0, 8).toUpperCase()}`,
              groupId: group._id,
              userId: req.user._id,
              type: 'WITHDRAWAL',
              amount: proposal.amount,
              paymentMethod: proposal.sourceWallet,
              status: 'approved',
              note: `${proposal.title}: ${proposal.description}`,
              paymentDate: new Date(),
              approvedAt: new Date(),
              approvedBy: req.user._id,
            },
          ],
          { session }
        );

        executionResult = { type: 'WITHDRAWAL', deducted: proposal.amount };
      } else if (proposal.type === 'PROFIT_SPLIT') {
        const distribution = calculateProRataDistribution({
          group,
          amount: proposal.amount,
          isLoss: proposal.isLoss,
        });

        if (distribution.allocations.length === 0) {
          throw new AppError('No active members with contributions to distribute profit/loss.', 400);
        }

        if (proposal.isLoss) {
          const currentWallet = group.walletBalances[proposal.sourceWallet] || 0;
          if (currentWallet < proposal.amount) {
            throw new AppError(
              `Insufficient balance in ${proposal.sourceWallet} wallet to absorb loss.`,
              400
            );
          }
          group.walletBalances[proposal.sourceWallet] -= proposal.amount;
        } else {
          group.walletBalances[proposal.sourceWallet] =
            (group.walletBalances[proposal.sourceWallet] || 0) + proposal.amount;
        }

        const trxDocs = [];
        for (const alloc of distribution.allocations) {
          const member = group.members.find(
            (m) => m.userId.toString() === alloc.userId.toString() && m.status === 'ACTIVE'
          );
          if (member) {
            member.totalProfitShare =
              Math.round((Number(member.totalProfitShare || 0) + alloc.shareAmount) * 100) / 100;
          }
          trxDocs.push({
            trxId: `PRF-${uuidv4().slice(0, 8).toUpperCase()}`,
            groupId: group._id,
            userId: alloc.userId,
            type: 'PROFIT_SHARE',
            amount: Math.max(1, Math.abs(alloc.shareAmount)),
            paymentMethod: proposal.sourceWallet,
            status: 'approved',
            note: `${proposal.isLoss ? 'Loss' : 'Profit'} Pro-Rata Split (${alloc.sharePercentage}%): ${proposal.title}`,
            paymentDate: new Date(),
            approvedAt: new Date(),
            approvedBy: req.user._id,
          });
        }

        if (trxDocs.length > 0) {
          await GroupTransaction.create(trxDocs, { session });
        }

        executionResult = { type: 'PROFIT_SPLIT', distribution };
      } else if (proposal.type === 'LOAN') {
        const currentWallet = group.walletBalances[proposal.sourceWallet] || 0;
        if (currentWallet < proposal.amount) {
          throw new AppError(`Insufficient balance in ${proposal.sourceWallet} wallet.`, 400);
        }
        group.walletBalances[proposal.sourceWallet] -= proposal.amount;

        const [loan] = await MicroLoan.create(
          [
            {
              groupId: group._id,
              borrowerId: proposal.targetUserId || proposal.createdBy,
              proposalId: proposal._id,
              principalAmount: proposal.amount,
              remainingAmount: proposal.amount,
              installmentsCount: Number(installmentsCount) || 3,
              sourceWallet: proposal.sourceWallet,
              reason: proposal.description,
              dueDate: dueDate
                ? new Date(dueDate)
                : new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
              status: 'ACTIVE',
              approvedBy: req.user._id,
              approvedAt: new Date(),
            },
          ],
          { session }
        );

        executionResult = { type: 'LOAN', loan };
      }

      proposal.status = 'EXECUTED';
      proposal.executedAt = new Date();
      proposal.executedBy = req.user._id;

      await group.save({ session });
      await proposal.save({ session });

      await AuditLog.create(
        [
          {
            groupId: group._id,
            actionBy: req.user._id,
            targetEntityId: proposal._id,
            actionType: proposal.type === 'PROFIT_SPLIT' ? 'PROFIT_SPLIT' : 'PROPOSAL_EXECUTE',
            summary: `${req.user.name} executed ${proposal.type} proposal "${proposal.title}" (৳${proposal.amount})`,
            newValue: executionResult,
          },
        ],
        { session }
      );
    });

    res.json({
      success: true,
      message: 'Proposal executed successfully.',
      data: executionResult,
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

module.exports = {
  createProposal,
  getGroupProposals,
  castVote,
  executeProposal,
};
