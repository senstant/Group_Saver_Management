/**
 * Pro-Rata Profit & Loss Split Service
 * Distributes profit or loss proportionally based on each active member's totalContributed share.
 */

const roundToTwo = (num) => Math.round((num + Number.EPSILON) * 100) / 100;

const calculateProRataDistribution = ({ group, amount, isLoss = false }) => {
  const activeMembers = (group.members || []).filter(
    (m) => m.status === 'ACTIVE' && Number(m.totalContributed || 0) > 0
  );

  if (activeMembers.length === 0) {
    return {
      totalPoolContributions: 0,
      signedTotalAmount: isLoss ? -Math.abs(amount) : Math.abs(amount),
      allocations: [],
    };
  }

  const totalPoolContributions = activeMembers.reduce(
    (sum, m) => sum + Number(m.totalContributed || 0),
    0
  );

  const signedTotalAmount = isLoss ? -Math.abs(Number(amount)) : Math.abs(Number(amount));

  const allocations = activeMembers.map((member) => {
    const contributed = Number(member.totalContributed || 0);
    const shareRatio = contributed / totalPoolContributions;
    const shareAmount = roundToTwo(signedTotalAmount * shareRatio);
    return {
      userId: member.userId,
      contributed,
      sharePercentage: roundToTwo(shareRatio * 100),
      shareAmount,
    };
  });

  // Adjust rounding discrepancy on the largest contributor so total distributed matches exactly
  const distributedSum = allocations.reduce((sum, a) => sum + a.shareAmount, 0);
  const diff = roundToTwo(signedTotalAmount - distributedSum);

  if (diff !== 0 && allocations.length > 0) {
    let largestIdx = 0;
    for (let i = 1; i < allocations.length; i += 1) {
      if (allocations[i].contributed > allocations[largestIdx].contributed) {
        largestIdx = i;
      }
    }
    allocations[largestIdx].shareAmount = roundToTwo(allocations[largestIdx].shareAmount + diff);
  }

  return {
    totalPoolContributions,
    signedTotalAmount,
    allocations,
  };
};

module.exports = {
  calculateProRataDistribution,
};
