const { calculateMemberDueStatus } = require('./ledgerService');

const roundToTwo = (num) => Math.round((num + Number.EPSILON) * 100) / 100;

/**
 * Calculates a departing member's Final Exit Settlement:
 * Gross Entitlement = totalContributed + advanceBalance + totalProfitShare
 * Deductions = exitServiceCharge (configured % of positive gross) + outstanding MicroLoans
 * Net Final Settlement = Gross Entitlement - Service Charge - Outstanding Loans
 */
const calculateExitSettlement = ({
  group,
  member,
  activeLoans = [],
  referenceDate = new Date(),
}) => {
  const totalContributed = Number(member.totalContributed || 0);
  const advanceBalance = Number(member.advanceBalance || 0);
  const totalProfitShare = Number(member.totalProfitShare || 0);
  const totalLateFinePaid = Number(member.totalLateFinePaid || 0);

  const dueStatus = calculateMemberDueStatus(group, member, referenceDate);

  const outstandingLoanAmount = roundToTwo(
    (activeLoans || []).reduce((sum, loan) => sum + Number(loan.remainingAmount || 0), 0)
  );

  const grossEntitlement = roundToTwo(totalContributed + advanceBalance + totalProfitShare);

  const serviceChargePercent = Number(group.exitServiceChargePercent || 0);
  const serviceChargeDeduction =
    grossEntitlement > 0 && serviceChargePercent > 0
      ? roundToTwo((grossEntitlement * serviceChargePercent) / 100)
      : 0;

  const totalDeductions = roundToTwo(serviceChargeDeduction + outstandingLoanAmount);
  const netPayableToMember = roundToTwo(grossEntitlement - totalDeductions);

  return {
    userId: member.userId,
    groupId: group._id,
    joiningStartMonth: member.joiningStartMonth,
    paidMonthsCount: (member.paidMonths || []).length,
    unpaidDueMonthsCount: dueStatus.dueMonthsCount,
    breakdown: {
      totalContributed,
      advanceBalance,
      totalProfitShare,
      totalLateFinePaid,
      grossEntitlement,
      serviceChargePercent,
      serviceChargeDeduction,
      outstandingLoanAmount,
      totalDeductions,
      netPayableToMember,
      memberOwesGroup: netPayableToMember < 0 ? roundToTwo(Math.abs(netPayableToMember)) : 0,
    },
    activeLoansCount: activeLoans.length,
    calculatedAt: referenceDate,
  };
};

module.exports = {
  calculateExitSettlement,
};
