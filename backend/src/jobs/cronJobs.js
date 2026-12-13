const cron = require('node-cron');
const { Group, User, PersonalDebtAndBill, Notification } = require('../models');
const { calculateMemberDueStatus, getCurrentYearMonth } = require('../services/ledgerService');
const { sendPushNotifications } = require('../services/pushNotificationService');

let scheduledTask = null;

/**
 * Checks overdue group deposits, same-day due deadlines, recurring bills, and personal debts,
 * then dispatches Expo Push + in-app notifications without duplicating alerts on the same day.
 */
const runDailyRemindersJob = async () => {
  const now = new Date();
  const currentYm = getCurrentYearMonth(now);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  const messages = [];
  let dueRemindersCount = 0;
  let billRemindersCount = 0;

  // 1. Group Due & Deadline Reminders
  const groups = await Group.find({});
  const allMemberIds = new Set();
  groups.forEach((g) => {
    g.members
      .filter((m) => m.status === 'ACTIVE')
      .forEach((m) => allMemberIds.add(m.userId.toString()));
  });

  const users = await User.find({ _id: { $in: Array.from(allMemberIds) } }).select(
    'name email expoPushToken'
  );
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const todaysDueNotifications = await Notification.find({
    type: 'DUE_REMINDER',
    createdAt: { $gte: todayStart, $lte: todayEnd },
  }).select('userId groupId');

  const alreadySentDueKeys = new Set(
    todaysDueNotifications.map((n) => `${n.userId.toString()}_${n.groupId?.toString() || ''}`)
  );

  for (const group of groups) {
    const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');
    for (const member of activeMembers) {
      const uid = member.userId.toString();
      const dedupeKey = `${uid}_${group._id.toString()}`;
      if (alreadySentDueKeys.has(dedupeKey)) continue;

      const user = userMap.get(uid);
      if (!user) continue;

      const dueStatus = calculateMemberDueStatus(group, member, now);

      if (dueStatus.dueMonthsCount > 0 && dueStatus.netDueAmount > 0) {
        messages.push({
          userId: user._id,
          groupId: group._id,
          to: user.expoPushToken,
          type: 'DUE_REMINDER',
          title: `Payment Due - ${group.groupName}`,
          body: `${dueStatus.dueMonthsCount} month(s) payment due (Total: ৳${dueStatus.netDueAmount}). Submit your deposit now.`,
          data: {
            groupId: group._id.toString(),
            dueMonthsCount: dueStatus.dueMonthsCount,
            netDueAmount: dueStatus.netDueAmount,
          },
        });
        dueRemindersCount += 1;
        alreadySentDueKeys.add(dedupeKey);
      } else if (
        now.getDate() === Number(group.dueDayOfMonth) &&
        dueStatus.currentMonthPending
      ) {
        messages.push({
          userId: user._id,
          groupId: group._id,
          to: user.expoPushToken,
          type: 'DUE_REMINDER',
          title: `Last Day Reminder - ${group.groupName}`,
          body: `Today is the due date (Day ${group.dueDayOfMonth}) for ${currentYm} deposit (৳${group.monthlyAmount}).`,
          data: { groupId: group._id.toString(), month: currentYm },
        });
        dueRemindersCount += 1;
        alreadySentDueKeys.add(dedupeKey);
      }
    }
  }

  // 2. Personal Recurring Bills & Debt Reminders
  const dueDebtsAndBills = await PersonalDebtAndBill.find({
    status: { $in: ['PENDING', 'PARTIAL'] },
    lastRemindedMonth: { $ne: currentYm },
  });

  if (dueDebtsAndBills.length > 0) {
    const billUserIds = Array.from(
      new Set(dueDebtsAndBills.map((record) => record.userId.toString()))
    );
    const billUsers = await User.find({ _id: { $in: billUserIds } }).select('name expoPushToken');
    const billUserMap = new Map(billUsers.map((u) => [u._id.toString(), u]));

    const updatedRecordIds = [];

    for (const record of dueDebtsAndBills) {
      const user = billUserMap.get(record.userId.toString());
      if (!user) continue;

      let shouldRemind = false;
      if (record.recordType === 'RECURRING_BILL' && record.dueDayOfMonth) {
        if (now.getDate() >= Number(record.dueDayOfMonth)) {
          shouldRemind = true;
        }
      } else if (record.dueDate && new Date(record.dueDate) <= todayEnd) {
        shouldRemind = true;
      }

      if (shouldRemind) {
        const title =
          record.recordType === 'RECURRING_BILL'
            ? `Bill Reminder: ${record.personOrVendor}`
            : record.recordType === 'I_OWE'
            ? `Payment Reminder: You owe ${record.personOrVendor}`
            : `Collection Reminder: ${record.personOrVendor} owes you`;

        messages.push({
          userId: user._id,
          to: user.expoPushToken,
          type: 'BILL_REMINDER',
          title,
          body: `Remaining amount: ৳${record.remainingAmount}. Tap to review or settle.`,
          data: { recordId: record._id.toString(), recordType: record.recordType },
        });
        updatedRecordIds.push(record._id);
        billRemindersCount += 1;
      }
    }

    if (updatedRecordIds.length > 0) {
      await PersonalDebtAndBill.updateMany(
        { _id: { $in: updatedRecordIds } },
        { $set: { lastRemindedMonth: currentYm } }
      );
    }
  }

  const pushStats = await sendPushNotifications(messages);

  return {
    executedAt: now.toISOString(),
    dueRemindersCount,
    billRemindersCount,
    totalQueued: messages.length,
    pushStats,
  };
};

const initCronJobs = () => {
  if (scheduledTask) {
    return scheduledTask;
  }

  // Runs daily at 09:00 AM Asia/Dhaka time
  scheduledTask = cron.schedule(
    '0 9 * * *',
    async () => {
      try {
        const result = await runDailyRemindersJob();
        console.log('Daily cron reminder job completed:', {
          dueRemindersCount: result.dueRemindersCount,
          billRemindersCount: result.billRemindersCount,
          sentCount: result.pushStats.sentCount,
        });
      } catch (error) {
        console.error('Daily cron reminder job failed:', error.message);
      }
    },
    {
      timezone: 'Asia/Dhaka',
    }
  );

  console.log('Cron scheduler initialized (Daily 09:00 AM Asia/Dhaka).');
  return scheduledTask;
};

module.exports = {
  runDailyRemindersJob,
  initCronJobs,
};
