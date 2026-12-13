const mongoose = require('mongoose');
const {
  User,
  PersonalTransaction,
  PersonalBucket,
  PersonalBudget,
  PersonalDebtAndBill,
} = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { getCurrentYearMonth } = require('../services/ledgerService');
const { notifyUser } = require('../services/pushNotificationService');

const applyWalletDelta = (user, { type, wallet, toWallet, amount }, reverse = false) => {
  const factor = reverse ? -1 : 1;
  const val = Number(amount) * factor;
  if (!user.personalWallets) {
    user.personalWallets = { cash: 0, bkash: 0, nagad: 0, bank: 0 };
  }

  if (type === 'income') {
    user.personalWallets[wallet] = Math.max(0, (user.personalWallets[wallet] || 0) + val);
  } else if (type === 'expense') {
    user.personalWallets[wallet] = Math.max(0, (user.personalWallets[wallet] || 0) - val);
  } else if (type === 'transfer' && toWallet) {
    user.personalWallets[wallet] = Math.max(0, (user.personalWallets[wallet] || 0) - val);
    user.personalWallets[toWallet] = Math.max(0, (user.personalWallets[toWallet] || 0) + val);
  }
};

const checkBudgetOverspendingAlert = async (user, category, txDate) => {
  const ym = getCurrentYearMonth(txDate ? new Date(txDate) : new Date());
  const budget = await PersonalBudget.findOne({
    userId: user._id,
    category,
    month: ym,
  });

  if (!budget) return null;

  const [y, m] = ym.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);

  const agg = await PersonalTransaction.aggregate([
    {
      $match: {
        userId: user._id,
        type: 'expense',
        category,
        date: { $gte: start, $lt: end },
      },
    },
    { $group: { _id: null, totalSpent: { $sum: '$amount' } } },
  ]);

  const totalSpent = agg[0]?.totalSpent || 0;
  const percentUsed = (totalSpent / budget.limitAmount) * 100;

  if (percentUsed >= 100 && !budget.alertSent100) {
    budget.alertSent100 = true;
    budget.alertSent80 = true;
    await budget.save();
    await notifyUser({
      user,
      type: 'BUDGET_ALERT',
      title: `Budget Exceeded: ${category}`,
      body: `You have spent ৳${totalSpent} (${Math.round(percentUsed)}%) of your ৳${budget.limitAmount} budget for ${category}.`,
      data: { category, month: ym, percentUsed },
    });
    return { level: 'EXCEEDED_100', percentUsed };
  }

  if (percentUsed >= (budget.alertThresholdPercent || 80) && !budget.alertSent80) {
    budget.alertSent80 = true;
    await budget.save();
    await notifyUser({
      user,
      type: 'BUDGET_ALERT',
      title: `Budget Warning (${Math.round(percentUsed)}%): ${category}`,
      body: `You reached ${Math.round(percentUsed)}% of your ৳${budget.limitAmount} monthly budget for ${category}.`,
      data: { category, month: ym, percentUsed },
    });
    return { level: 'WARNING_80', percentUsed };
  }

  return null;
};

const getPersonalDashboard = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const currentYm = getCurrentYearMonth();
    const [y, m] = currentYm.split('-').map(Number);
    const monthStart = new Date(y, m - 1, 1);
    const monthEnd = new Date(y, m, 1);

    const [user, monthTransactions, buckets, budgets, debtsAndBills] = await Promise.all([
      User.findById(userId),
      PersonalTransaction.find({
        userId,
        date: { $gte: monthStart, $lt: monthEnd },
      }).sort({ date: -1 }),
      PersonalBucket.find({ userId }).sort({ createdAt: -1 }),
      PersonalBudget.find({ userId, month: currentYm }),
      PersonalDebtAndBill.find({ userId, status: { $ne: 'SETTLED' } }).sort({ createdAt: -1 }),
    ]);

    let monthlyIncome = 0;
    let monthlyExpense = 0;
    const categorySpend = {};

    for (const tx of monthTransactions) {
      if (tx.type === 'income') monthlyIncome += tx.amount;
      if (tx.type === 'expense') {
        monthlyExpense += tx.amount;
        categorySpend[tx.category] = (categorySpend[tx.category] || 0) + tx.amount;
      }
    }

    const walletMap = user.personalWallets || { cash: 0, bkash: 0, nagad: 0, bank: 0 };
    const totalPersonalBalance =
      (walletMap.cash || 0) +
      (walletMap.bkash || 0) +
      (walletMap.nagad || 0) +
      (walletMap.bank || 0);

    const budgetProgress = budgets.map((b) => {
      const spent = categorySpend[b.category] || 0;
      const percentUsed = Math.round((spent / b.limitAmount) * 10000) / 100;
      return {
        ...b.toJSON(),
        spentAmount: spent,
        percentUsed,
        isWarning: percentUsed >= (b.alertThresholdPercent || 80),
      };
    });

    res.json({
      success: true,
      data: {
        personalWallets: walletMap,
        totalPersonalBalance,
        currentMonth: currentYm,
        monthlySummary: {
          income: monthlyIncome,
          expense: monthlyExpense,
          netSavings: monthlyIncome - monthlyExpense,
        },
        recentTransactions: monthTransactions.slice(0, 20),
        buckets,
        budgets: budgetProgress,
        debtsAndBills,
      },
    });
  } catch (error) {
    next(error);
  }
};

const addPersonalTransaction = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { type, category, wallet, toWallet, amount, note, date, clientLocalId } = req.body;

    if (!['income', 'expense', 'debt', 'transfer'].includes(type)) {
      throw new AppError('Invalid type. Allowed: income, expense, debt, transfer.', 400);
    }
    if (!category || !wallet || !(Number(amount) > 0)) {
      throw new AppError('category, wallet, and positive amount are required.', 400);
    }
    if (!['cash', 'bkash', 'nagad', 'bank'].includes(wallet)) {
      throw new AppError('Invalid wallet.', 400);
    }

    let createdTx = null;
    let userDoc = null;
    let duplicateSkipped = false;

    await session.withTransaction(async () => {
      if (clientLocalId) {
        const existing = await PersonalTransaction.findOne({
          userId: req.user._id,
          clientLocalId,
        }).session(session);
        if (existing) {
          createdTx = existing;
          duplicateSkipped = true;
          return;
        }
      }

      userDoc = await User.findById(req.user._id).session(session);
      const numericAmount = Number(amount);

      applyWalletDelta(userDoc, { type, wallet, toWallet, amount: numericAmount });
      await userDoc.save({ session });

      const [tx] = await PersonalTransaction.create(
        [
          {
            userId: req.user._id,
            type,
            category: String(category).trim(),
            wallet,
            toWallet: type === 'transfer' ? toWallet : null,
            amount: numericAmount,
            note: note ? String(note).trim() : '',
            clientLocalId: clientLocalId || null,
            date: date ? new Date(date) : new Date(),
          },
        ],
        { session }
      );
      createdTx = tx;
    });

    let budgetAlert = null;
    if (!duplicateSkipped && type === 'expense' && userDoc) {
      budgetAlert = await checkBudgetOverspendingAlert(
        userDoc,
        String(category).trim(),
        createdTx.date
      );
    }

    res.status(duplicateSkipped ? 200 : 201).json({
      success: true,
      message: duplicateSkipped
        ? 'Offline transaction already synced.'
        : 'Personal transaction added.',
      data: {
        transaction: createdTx,
        personalWallets: userDoc?.personalWallets || req.user.personalWallets,
        budgetAlert,
      },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const syncOfflineTransactions = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { transactions } = req.body;
    if (!Array.isArray(transactions) || transactions.length === 0) {
      throw new AppError('Provide an array of offline transactions to sync.', 400);
    }

    const synced = [];
    const skippedLocalIds = [];
    const affectedExpenseChecks = [];
    let userDoc = null;

    await session.withTransaction(async () => {
      userDoc = await User.findById(req.user._id).session(session);

      const incomingLocalIds = transactions
        .map((t) => t.clientLocalId)
        .filter((id) => typeof id === 'string' && id.trim().length > 0);

      const existingDocs = incomingLocalIds.length
        ? await PersonalTransaction.find({
            userId: req.user._id,
            clientLocalId: { $in: incomingLocalIds },
          })
            .select('clientLocalId')
            .session(session)
        : [];

      const existingIdSet = new Set(existingDocs.map((d) => d.clientLocalId));

      for (const item of transactions) {
        if (item.clientLocalId && existingIdSet.has(item.clientLocalId)) {
          skippedLocalIds.push(item.clientLocalId);
          continue;
        }

        if (!['income', 'expense', 'debt', 'transfer'].includes(item.type)) continue;
        if (!['cash', 'bkash', 'nagad', 'bank'].includes(item.wallet)) continue;
        const amt = Number(item.amount);
        if (!(amt > 0) || !item.category) continue;

        applyWalletDelta(userDoc, {
          type: item.type,
          wallet: item.wallet,
          toWallet: item.toWallet,
          amount: amt,
        });

        const [doc] = await PersonalTransaction.create(
          [
            {
              userId: req.user._id,
              type: item.type,
              category: String(item.category).trim(),
              wallet: item.wallet,
              toWallet: item.type === 'transfer' ? item.toWallet : null,
              amount: amt,
              note: item.note ? String(item.note).trim() : '',
              clientLocalId: item.clientLocalId || null,
              date: item.date ? new Date(item.date) : new Date(),
            },
          ],
          { session }
        );

        synced.push(doc);
        if (item.clientLocalId) existingIdSet.add(item.clientLocalId);
        if (item.type === 'expense') {
          affectedExpenseChecks.push({ category: doc.category, date: doc.date });
        }
      }

      await userDoc.save({ session });
    });

    for (const check of affectedExpenseChecks) {
      await checkBudgetOverspendingAlert(userDoc, check.category, check.date);
    }

    res.json({
      success: true,
      message: `Synced ${synced.length} offline transaction(s), skipped ${skippedLocalIds.length} duplicate(s).`,
      data: {
        syncedCount: synced.length,
        skippedLocalIds,
        syncedTransactions: synced,
        personalWallets: userDoc?.personalWallets,
      },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const getPersonalTransactions = async (req, res, next) => {
  try {
    const { type, category, wallet, month } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

    const filter = { userId: req.user._id };
    if (type) filter.type = type;
    if (category) filter.category = category;
    if (wallet) filter.wallet = wallet;
    if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      const [y, m] = month.split('-').map(Number);
      filter.date = { $gte: new Date(y, m - 1, 1), $lt: new Date(y, m, 1) };
    }

    const [transactions, total] = await Promise.all([
      PersonalTransaction.find(filter)
        .sort({ date: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      PersonalTransaction.countDocuments(filter),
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

const deletePersonalTransaction = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { txId } = req.params;

    await session.withTransaction(async () => {
      const tx = await PersonalTransaction.findOne({
        _id: txId,
        userId: req.user._id,
      }).session(session);

      if (!tx) {
        throw new AppError('Personal transaction not found.', 404);
      }
      if (tx.isAutoSyncedFromGroup) {
        throw new AppError(
          'Auto-synced Group Savings entries cannot be manually deleted from Personal Finance.',
          400
        );
      }

      const user = await User.findById(req.user._id).session(session);
      applyWalletDelta(user, tx, true);
      await user.save({ session });
      await PersonalTransaction.deleteOne({ _id: tx._id }).session(session);
    });

    res.json({
      success: true,
      message: 'Personal transaction deleted and wallet balance restored.',
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const createBucket = async (req, res, next) => {
  try {
    const { title, targetAmount, targetDate } = req.body;
    if (!title || !(Number(targetAmount) > 0)) {
      throw new AppError('title and positive targetAmount are required.', 400);
    }

    const bucket = await PersonalBucket.create({
      userId: req.user._id,
      title: String(title).trim(),
      targetAmount: Number(targetAmount),
      targetDate: targetDate ? new Date(targetDate) : null,
    });

    res.status(201).json({
      success: true,
      message: 'Savings goal created.',
      data: { bucket },
    });
  } catch (error) {
    next(error);
  }
};

const getBuckets = async (req, res, next) => {
  try {
    const buckets = await PersonalBucket.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({ success: true, data: { buckets } });
  } catch (error) {
    next(error);
  }
};

const contributeToBucket = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { bucketId } = req.params;
    const { amount, wallet = 'cash', note = '' } = req.body;
    const contribAmount = Number(amount);

    if (!(contribAmount > 0) || !['cash', 'bkash', 'nagad', 'bank'].includes(wallet)) {
      throw new AppError('Positive amount and valid wallet are required.', 400);
    }

    let updatedBucket = null;

    await session.withTransaction(async () => {
      const bucket = await PersonalBucket.findOne({
        _id: bucketId,
        userId: req.user._id,
      }).session(session);

      if (!bucket) {
        throw new AppError('Savings goal not found.', 404);
      }

      const user = await User.findById(req.user._id).session(session);
      if ((user.personalWallets?.[wallet] || 0) < contribAmount) {
        throw new AppError(`Insufficient balance in personal ${wallet} wallet.`, 400);
      }

      user.personalWallets[wallet] -= contribAmount;
      await user.save({ session });

      bucket.currentAmount += contribAmount;
      bucket.contributions.push({
        amount: contribAmount,
        wallet,
        note: String(note).trim(),
      });
      if (bucket.currentAmount >= bucket.targetAmount) {
        bucket.status = 'COMPLETED';
      }
      await bucket.save({ session });
      updatedBucket = bucket;

      await PersonalTransaction.create(
        [
          {
            userId: req.user._id,
            type: 'expense',
            category: `Goal: ${bucket.title}`,
            wallet,
            amount: contribAmount,
            note: note || `Contribution to savings goal "${bucket.title}"`,
            date: new Date(),
          },
        ],
        { session }
      );
    });

    res.json({
      success: true,
      message: 'Added contribution to savings goal.',
      data: { bucket: updatedBucket },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

const upsertBudget = async (req, res, next) => {
  try {
    const { category, month, limitAmount, alertThresholdPercent = 80 } = req.body;
    if (!category || !(Number(limitAmount) > 0)) {
      throw new AppError('category and positive limitAmount are required.', 400);
    }

    const targetMonth = month || getCurrentYearMonth();
    const budget = await PersonalBudget.findOneAndUpdate(
      {
        userId: req.user._id,
        category: String(category).trim(),
        month: targetMonth,
      },
      {
        $set: {
          limitAmount: Number(limitAmount),
          alertThresholdPercent: Number(alertThresholdPercent) || 80,
          alertSent80: false,
          alertSent100: false,
        },
      },
      { new: true, upsert: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Monthly budget saved.',
      data: { budget },
    });
  } catch (error) {
    next(error);
  }
};

const getBudgets = async (req, res, next) => {
  try {
    const targetMonth = req.query.month || getCurrentYearMonth();
    const [y, m] = targetMonth.split('-').map(Number);
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 1);

    const [budgets, spendByCat] = await Promise.all([
      PersonalBudget.find({ userId: req.user._id, month: targetMonth }),
      PersonalTransaction.aggregate([
        {
          $match: {
            userId: req.user._id,
            type: 'expense',
            date: { $gte: start, $lt: end },
          },
        },
        { $group: { _id: '$category', spent: { $sum: '$amount' } } },
      ]),
    ]);

    const spendMap = new Map(spendByCat.map((item) => [item._id, item.spent]));
    const enriched = budgets.map((b) => {
      const spentAmount = spendMap.get(b.category) || 0;
      const percentUsed = Math.round((spentAmount / b.limitAmount) * 10000) / 100;
      return {
        ...b.toJSON(),
        spentAmount,
        percentUsed,
        isWarning: percentUsed >= (b.alertThresholdPercent || 80),
      };
    });

    res.json({
      success: true,
      data: { month: targetMonth, budgets: enriched },
    });
  } catch (error) {
    next(error);
  }
};

const createDebtOrBill = async (req, res, next) => {
  try {
    const {
      recordType,
      personOrVendor,
      amount,
      dueDayOfMonth,
      dueDate,
      isRecurring,
      note,
    } = req.body;

    if (!['I_OWE', 'OWED_TO_ME', 'RECURRING_BILL'].includes(recordType)) {
      throw new AppError('recordType must be I_OWE, OWED_TO_ME, or RECURRING_BILL.', 400);
    }
    if (!personOrVendor || !(Number(amount) > 0)) {
      throw new AppError('personOrVendor and positive amount are required.', 400);
    }

    const numericAmount = Number(amount);
    const record = await PersonalDebtAndBill.create({
      userId: req.user._id,
      recordType,
      personOrVendor: String(personOrVendor).trim(),
      amount: numericAmount,
      remainingAmount: numericAmount,
      dueDayOfMonth: dueDayOfMonth ? Number(dueDayOfMonth) : null,
      dueDate: dueDate ? new Date(dueDate) : null,
      isRecurring: recordType === 'RECURRING_BILL' ? true : Boolean(isRecurring),
      note: note ? String(note).trim() : '',
    });

    res.status(201).json({
      success: true,
      message: 'Debt/Bill reminder created.',
      data: { record },
    });
  } catch (error) {
    next(error);
  }
};

const getDebtsAndBills = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.recordType) filter.recordType = req.query.recordType;
    if (req.query.status) filter.status = req.query.status;

    const records = await PersonalDebtAndBill.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, data: { records } });
  } catch (error) {
    next(error);
  }
};

const settleDebtOrBill = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { recordId } = req.params;
    const { paidAmount, wallet, recordTransaction = true } = req.body;

    let updatedRecord = null;

    await session.withTransaction(async () => {
      const record = await PersonalDebtAndBill.findOne({
        _id: recordId,
        userId: req.user._id,
      }).session(session);

      if (!record) {
        throw new AppError('Record not found.', 404);
      }

      const amountToSettle =
        paidAmount !== undefined ? Number(paidAmount) : record.remainingAmount;
      if (!(amountToSettle > 0) || amountToSettle > record.remainingAmount) {
        throw new AppError(
          `Settle amount must be between 1 and ${record.remainingAmount}.`,
          400
        );
      }

      record.remainingAmount =
        Math.round((record.remainingAmount - amountToSettle) * 100) / 100;
      record.status = record.remainingAmount <= 0 ? 'SETTLED' : 'PARTIAL';
      await record.save({ session });
      updatedRecord = record;

      if (recordTransaction && wallet && ['cash', 'bkash', 'nagad', 'bank'].includes(wallet)) {
        const user = await User.findById(req.user._id).session(session);
        const txType = record.recordType === 'OWED_TO_ME' ? 'income' : 'expense';
        applyWalletDelta(user, { type: txType, wallet, amount: amountToSettle });
        await user.save({ session });

        await PersonalTransaction.create(
          [
            {
              userId: req.user._id,
              type: txType,
              category:
                record.recordType === 'RECURRING_BILL'
                  ? 'Bills'
                  : record.recordType === 'OWED_TO_ME'
                  ? 'Debt Repayment Received'
                  : 'Debt Repaid',
              wallet,
              amount: amountToSettle,
              note: `${record.personOrVendor}${record.note ? ` - ${record.note}` : ''}`,
              date: new Date(),
            },
          ],
          { session }
        );
      }
    });

    res.json({
      success: true,
      message: 'Debt/Bill updated.',
      data: { record: updatedRecord },
    });
  } catch (error) {
    next(error);
  } finally {
    session.endSession();
  }
};

module.exports = {
  getPersonalDashboard,
  addPersonalTransaction,
  syncOfflineTransactions,
  getPersonalTransactions,
  deletePersonalTransaction,
  createBucket,
  getBuckets,
  contributeToBucket,
  upsertBudget,
  getBudgets,
  createDebtOrBill,
  getDebtsAndBills,
  settleDebtOrBill,
};
