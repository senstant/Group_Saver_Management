const { Group, GroupTransaction, PersonalTransaction, MicroLoan } = require('../models');
const { AppError } = require('../middlewares/errorMiddleware');
const { calculateMemberDueStatus } = require('../services/ledgerService');
const {
  generateGroupLedgerPdf,
  generateGroupLedgerExcel,
  generatePersonalReportPdf,
  generatePersonalReportExcel,
} = require('../services/exportService');

const buildPeriodRange = (year, month) => {
  if (year && month) {
    const y = Number(year);
    const m = Number(month);
    return {
      start: new Date(y, m - 1, 1),
      end: new Date(y, m, 1),
      label: `${y}-${String(m).padStart(2, '0')}`,
    };
  }
  if (year) {
    const y = Number(year);
    return {
      start: new Date(y, 0, 1),
      end: new Date(y + 1, 0, 1),
      label: `Year ${y}`,
    };
  }
  return { start: null, end: null, label: 'All Time' };
};

const getGroupAnalytics = async (req, res, next) => {
  try {
    const group = await Group.findById(req.group._id).populate('members.userId', 'name');
    const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');

    const totalContributedPool = activeMembers.reduce(
      (sum, m) => sum + Number(m.totalContributed || 0),
      0
    );

    const memberContributionPie = activeMembers.map((m) => {
      const contributed = Number(m.totalContributed || 0);
      const percentage =
        totalContributedPool > 0
          ? Math.round((contributed / totalContributedPool) * 10000) / 100
          : 0;
      return {
        userId: m.userId?._id || m.userId,
        name: m.userId?.name || 'Member',
        totalContributed: contributed,
        totalProfitShare: m.totalProfitShare || 0,
        percentage,
      };
    });

    const monthlyGrowth = await GroupTransaction.aggregate([
      {
        $match: {
          groupId: group._id,
          type: 'DEPOSIT',
          status: 'approved',
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m', date: '$paymentDate' },
          },
          totalDeposited: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          month: '$_id',
          totalDeposited: 1,
          count: 1,
        },
      },
    ]);

    const activeLoansAgg = await MicroLoan.aggregate([
      { $match: { groupId: group._id, status: 'ACTIVE' } },
      {
        $group: {
          _id: null,
          totalOutstanding: { $sum: '$remainingAmount' },
          activeLoansCount: { $sum: 1 },
        },
      },
    ]);

    res.json({
      success: true,
      data: {
        totalFundBalance: group.totalFundBalance,
        walletBalances: group.walletBalances,
        totalContributedPool,
        memberContributionPie,
        monthlyGrowth,
        loanSummary: activeLoansAgg[0] || { totalOutstanding: 0, activeLoansCount: 0 },
      },
    });
  } catch (error) {
    next(error);
  }
};

const getPersonalAnalytics = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { year, month } = req.query;
    const range = buildPeriodRange(year, month);

    const dateMatch = range.start ? { date: { $gte: range.start, $lt: range.end } } : {};

    const [expenseByCategory, monthlySeries] = await Promise.all([
      PersonalTransaction.aggregate([
        { $match: { userId, type: 'expense', ...dateMatch } },
        {
          $group: {
            _id: '$category',
            totalAmount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { totalAmount: -1 } },
        {
          $project: {
            _id: 0,
            category: '$_id',
            totalAmount: 1,
            count: 1,
          },
        },
      ]),
      PersonalTransaction.aggregate([
        { $match: { userId, type: { $in: ['income', 'expense'] } } },
        {
          $group: {
            _id: {
              month: { $dateToString: { format: '%Y-%m', date: '$date' } },
              type: '$type',
            },
            total: { $sum: '$amount' },
          },
        },
        { $sort: { '_id.month': 1 } },
      ]),
    ]);

    const totalExpense = expenseByCategory.reduce((s, c) => s + c.totalAmount, 0);
    const categoryPie = expenseByCategory.map((c) => ({
      ...c,
      percentage: totalExpense > 0 ? Math.round((c.totalAmount / totalExpense) * 10000) / 100 : 0,
    }));

    const monthTrendMap = {};
    for (const row of monthlySeries) {
      const ym = row._id.month;
      if (!monthTrendMap[ym]) monthTrendMap[ym] = { month: ym, income: 0, expense: 0 };
      monthTrendMap[ym][row._id.type] = row.total;
    }

    res.json({
      success: true,
      data: {
        periodLabel: range.label,
        totalExpense,
        expenseCategoryPie: categoryPie,
        monthlyIncomeVsExpense: Object.values(monthTrendMap),
      },
    });
  } catch (error) {
    next(error);
  }
};

const exportGroupReport = async (req, res, next) => {
  try {
    const { format = 'pdf', year, month } = req.query;
    if (!['pdf', 'xlsx', 'csv'].includes(format)) {
      throw new AppError('Format must be pdf, xlsx, or csv.', 400);
    }

    const group = await Group.findById(req.group._id).populate('members.userId', 'name');
    const range = buildPeriodRange(year, month);
    const trxFilter = { groupId: group._id };
    if (range.start) {
      trxFilter.paymentDate = { $gte: range.start, $lt: range.end };
    }

    const transactions = await GroupTransaction.find(trxFilter)
      .sort({ paymentDate: -1 })
      .populate('userId', 'name')
      .populate('approvedBy', 'name');

    const now = new Date();
    const memberSummaries = group.members
      .filter((m) => m.status === 'ACTIVE')
      .map((m) => {
        const due = calculateMemberDueStatus(group, m, now);
        return {
          name: m.userId?.name || 'Member',
          role: m.role,
          totalContributed: m.totalContributed,
          totalProfitShare: m.totalProfitShare,
          dueMonthsCount: due.dueMonthsCount,
          advanceBalance: m.advanceBalance,
        };
      });

    const safeName = group.groupName.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (format === 'pdf') {
      const pdfBuf = await generateGroupLedgerPdf({
        group,
        transactions,
        memberSummaries,
        periodLabel: range.label,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeName}_ledger_${range.label}.pdf"`
      );
      return res.send(pdfBuf);
    }

    const buf = await generateGroupLedgerExcel({ group, transactions, format });
    res.setHeader(
      'Content-Type',
      format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName}_ledger_${range.label}.${format}"`
    );
    return res.send(buf);
  } catch (error) {
    next(error);
  }
};

const exportPersonalReport = async (req, res, next) => {
  try {
    const { format = 'pdf', year, month } = req.query;
    if (!['pdf', 'xlsx', 'csv'].includes(format)) {
      throw new AppError('Format must be pdf, xlsx, or csv.', 400);
    }

    const range = buildPeriodRange(year, month);
    const filter = { userId: req.user._id };
    if (range.start) {
      filter.date = { $gte: range.start, $lt: range.end };
    }

    const transactions = await PersonalTransaction.find(filter).sort({ date: -1 });

    if (format === 'pdf') {
      const pdfBuf = await generatePersonalReportPdf({
        user: req.user,
        transactions,
        periodLabel: range.label,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="personal_statement_${range.label}.pdf"`
      );
      return res.send(pdfBuf);
    }

    const buf = await generatePersonalReportExcel({ transactions, format });
    res.setHeader(
      'Content-Type',
      format === 'csv'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="personal_statement_${range.label}.${format}"`
    );
    return res.send(buf);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getGroupAnalytics,
  getPersonalAnalytics,
  exportGroupReport,
  exportPersonalReport,
};
