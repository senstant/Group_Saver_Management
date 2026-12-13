/**
 * Smart Ledger Service:
 * - Generates exact YYYY-MM month sequences
 * - Calculates member Due Counter & Late Fine status
 * - Applies Smart Due & Advance Auto-Adjustment when payments are approved or directly entered
 */

const formatYearMonth = (year, month) => {
  return `${year}-${String(month).padStart(2, '0')}`;
};

const parseYearMonth = (ym) => {
  const [y, m] = String(ym).split('-').map(Number);
  return { year: y, month: m };
};

const getCurrentYearMonth = (date = new Date()) => {
  return formatYearMonth(date.getFullYear(), date.getMonth() + 1);
};

const compareYearMonth = (a, b) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

const addMonths = (ym, count) => {
  const { year, month } = parseYearMonth(ym);
  const totalMonths = year * 12 + (month - 1) + count;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  return formatYearMonth(nextYear, nextMonth);
};

const getMonthSequence = (startMonth, endMonth) => {
  if (compareYearMonth(startMonth, endMonth) > 0) {
    return [];
  }
  const sequence = [];
  let cursor = startMonth;
  let guard = 0;
  while (compareYearMonth(cursor, endMonth) <= 0 && guard < 600) {
    sequence.push(cursor);
    cursor = addMonths(cursor, 1);
    guard += 1;
  }
  return sequence;
};

/**
 * Determines whether a given YYYY-MM month is past the group's dueDayOfMonth at referenceDate.
 */
const isMonthPastDue = (targetMonth, dueDayOfMonth, referenceDate = new Date()) => {
  const currentYm = getCurrentYearMonth(referenceDate);
  const cmp = compareYearMonth(targetMonth, currentYm);
  if (cmp < 0) return true;
  if (cmp > 0) return false;
  return referenceDate.getDate() > Number(dueDayOfMonth || 10);
};

const maxYearMonth = (a, b) => (compareYearMonth(a, b) >= 0 ? a : b);

/**
 * Calculates live Due Counter, unpaid months, late fines, and badge state for a group member.
 */
const calculateMemberDueStatus = (group, member, referenceDate = new Date()) => {
  const currentYm = getCurrentYearMonth(referenceDate);
  const effectiveStart = maxYearMonth(group.startMonth, member.joiningStartMonth);
  const paidSet = new Set(member.paidMonths || []);

  const elapsedMonths = getMonthSequence(effectiveStart, currentYm);
  const unpaidMonths = elapsedMonths.filter((m) => !paidSet.has(m));

  // Months strictly overdue (past months, or current month if dueDayOfMonth has passed)
  const overdueMonths = unpaidMonths.filter((m) =>
    isMonthPastDue(m, group.dueDayOfMonth, referenceDate)
  );

  // Also track current month if unpaid but before dueDayOfMonth
  const currentMonthPending = unpaidMonths.includes(currentYm) && !overdueMonths.includes(currentYm);

  const dueMonthsCount = overdueMonths.length;
  const baseDueAmount = dueMonthsCount * group.monthlyAmount;
  const estimatedLateFine =
    group.lateFineEnabled && group.lateFineAmount > 0
      ? dueMonthsCount * group.lateFineAmount
      : 0;

  const grossDueWithFine = baseDueAmount + estimatedLateFine;
  const advanceBalance = Number(member.advanceBalance || 0);
  const netDueAmount = Math.max(0, grossDueWithFine - advanceBalance);

  // Determine badge: PAID / DUE / ADVANCE
  let badge = 'PAID';
  if (dueMonthsCount > 0 && netDueAmount > 0) {
    badge = 'DUE';
  } else if (advanceBalance >= group.monthlyAmount || paidSet.has(addMonths(currentYm, 1))) {
    badge = 'ADVANCE';
  } else if (currentMonthPending && advanceBalance < group.monthlyAmount) {
    badge = 'UNPAID_CURRENT';
  }

  const displaySummary =
    dueMonthsCount > 0
      ? `${dueMonthsCount} month(s) payment due (Total due: ৳${netDueAmount})`
      : advanceBalance > 0
      ? `Up to date (Advance balance: ৳${advanceBalance})`
      : 'All payments up to date';

  return {
    effectiveStartMonth: effectiveStart,
    currentMonth: currentYm,
    paidMonthsCount: paidSet.size,
    dueMonthsCount,
    dueMonths: overdueMonths,
    unpaidMonths,
    currentMonthPending,
    baseDueAmount,
    estimatedLateFine,
    grossDueWithFine,
    advanceBalance,
    netDueAmount,
    badge,
    displaySummary,
  };
};

/**
 * Applies Smart Ledger Auto-Adjustment (Due -> Current -> Advance):
 * 1. Combines member's existing advanceBalance + newly approved paidAmount into a pool.
 * 2. Clears oldest unpaid months sequentially from effectiveStartMonth onward.
 *    - If a month is past dueDayOfMonth at paymentDate and lateFineEnabled is true,
 *      both monthlyAmount and lateFineAmount are deducted from the pool for that month.
 * 3. Any leftover funds that don't cover a full next month remain in advanceBalance.
 */
const applySmartDepositAllocation = ({
  group,
  member,
  paidAmount,
  requestedMonths = [],
  paymentDate = new Date(),
  applyLateFine = true,
}) => {
  const effectiveStart = maxYearMonth(group.startMonth, member.joiningStartMonth);
  const currentYm = getCurrentYearMonth(paymentDate);
  const existingPaidSet = new Set(member.paidMonths || []);

  // Build ordered candidate months:
  // First all unpaid months from effectiveStart up to max(currentYm, max requested month)
  let horizonYm = currentYm;
  if (Array.isArray(requestedMonths) && requestedMonths.length > 0) {
    for (const reqM of requestedMonths) {
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(reqM) && compareYearMonth(reqM, horizonYm) > 0) {
        horizonYm = reqM;
      }
    }
  }

  const candidateMonths = getMonthSequence(effectiveStart, horizonYm).filter(
    (m) => !existingPaidSet.has(m)
  );

  // Also extend candidate months up to 36 months into the future in case of large advance payment
  let futureCursor = addMonths(horizonYm, 1);
  for (let i = 0; i < 36; i += 1) {
    if (!existingPaidSet.has(futureCursor)) {
      candidateMonths.push(futureCursor);
    }
    futureCursor = addMonths(futureCursor, 1);
  }

  const startingAdvance = Number(member.advanceBalance || 0);
  let availablePool = startingAdvance + Number(paidAmount);

  const newlyClearedMonths = [];
  let baseDepositAllocated = 0;
  let lateFineAllocated = 0;

  for (const month of candidateMonths) {
    const pastDue = isMonthPastDue(month, group.dueDayOfMonth, paymentDate);
    const fineForMonth =
      group.lateFineEnabled && applyLateFine && pastDue ? Number(group.lateFineAmount || 0) : 0;
    const requiredForMonth = Number(group.monthlyAmount) + fineForMonth;

    if (availablePool >= requiredForMonth) {
      availablePool -= requiredForMonth;
      newlyClearedMonths.push(month);
      existingPaidSet.add(month);
      baseDepositAllocated += Number(group.monthlyAmount);
      lateFineAllocated += fineForMonth;
    } else {
      break;
    }
  }

  const newAdvanceBalance = Math.round(availablePool * 100) / 100;
  const sortedPaidMonths = Array.from(existingPaidSet).sort(compareYearMonth);

  return {
    newlyClearedMonths,
    updatedPaidMonths: sortedPaidMonths,
    previousAdvanceBalance: startingAdvance,
    newAdvanceBalance,
    advanceDelta: Math.round((newAdvanceBalance - startingAdvance) * 100) / 100,
    baseDepositAllocated,
    lateFineAllocated,
  };
};

module.exports = {
  formatYearMonth,
  getCurrentYearMonth,
  compareYearMonth,
  addMonths,
  getMonthSequence,
  isMonthPastDue,
  calculateMemberDueStatus,
  applySmartDepositAllocation,
};
