export type WalletType = 'cash' | 'bkash' | 'nagad' | 'bank';

export type GroupRole = 'ADMIN' | 'CO_ADMIN' | 'MEMBER';

export interface WalletBalances {
  cash: number;
  bkash: number;
  nagad: number;
  bank: number;
}

export interface UserProfile {
  _id: string;
  userId: string;
  name: string;
  phone: string;
  email: string;
  biometricEnabled: boolean;
  expoPushToken: string | null;
  avatarUrl: string | null;
  personalWallets: WalletBalances;
  activeGroupId: string | null;
  lastBackupAt: string | null;
  createdAt: string;
}

export interface DueStatus {
  effectiveStartMonth: string;
  currentMonth: string;
  paidMonthsCount: number;
  dueMonthsCount: number;
  dueMonths: string[];
  unpaidMonths: string[];
  currentMonthPending: boolean;
  baseDueAmount: number;
  estimatedLateFine: number;
  grossDueWithFine: number;
  advanceBalance: number;
  netDueAmount: number;
  badge: 'PAID' | 'DUE' | 'ADVANCE' | 'UNPAID_CURRENT';
  displaySummary: string;
}

export interface GroupSummary {
  groupId: string;
  groupName: string;
  inviteCode: string;
  myRole: GroupRole;
  monthlyAmount: number;
  dueDayOfMonth: number;
  totalFundBalance: number;
  targetGoal: number;
  activeMembersCount: number;
  myDueStatus: DueStatus;
}

export interface MemberStatusBoardItem {
  userId: string;
  name: string;
  phone: string;
  avatarUrl: string | null;
  role: GroupRole;
  totalContributed: number;
  totalProfitShare: number;
  advanceBalance: number;
  hasPendingRequest: boolean;
  displayBadge: 'PAID' | 'PENDING' | 'DUE' | 'ADVANCE' | 'UNPAID_CURRENT';
  dueStatus: DueStatus;
}

export interface GroupTransactionItem {
  _id: string;
  trxId: string;
  receiptNumber?: string;
  groupId: string;
  userId: { _id: string; name: string; phone?: string } | string;
  type: 'DEPOSIT' | 'LATE_FINE' | 'PROFIT_SHARE' | 'WITHDRAWAL' | 'SETTLEMENT';
  amount: number;
  baseDepositAmount: number;
  lateFineApplied: number;
  advanceAdded: number;
  forMonths: string[];
  paymentMethod: WalletType;
  externalTrxId?: string | null;
  proofUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  isDirectCashEntry: boolean;
  note: string;
  rejectionReason?: string | null;
  paymentDate: string;
  approvedAt?: string | null;
  approvedBy?: { _id: string; name: string } | string | null;
  createdAt: string;
}

export interface AuditLogItem {
  _id: string;
  logId: string;
  groupId: string;
  actionBy: { _id: string; name: string } | string;
  actionType: string;
  summary: string;
  previousValue?: Record<string, unknown>;
  newValue?: Record<string, unknown>;
  timestamp: string;
}

export interface ProposalItem {
  _id: string;
  proposalId: string;
  type: 'WITHDRAWAL' | 'LOAN' | 'PROFIT_SPLIT';
  title: string;
  description: string;
  amount: number;
  isLoss: boolean;
  sourceWallet: WalletType;
  status: 'ACTIVE' | 'APPROVED' | 'REJECTED' | 'EXECUTED' | 'CANCELLED';
  votingDeadline: string;
  myVote: 'YES' | 'NO' | null;
  voteStats: {
    yesCount: number;
    noCount: number;
    totalActiveMembers: number;
    yesPercentage: number;
    requiredPercentage: number;
    passed: boolean;
  };
  createdAt: string;
}

export interface MicroLoanItem {
  _id: string;
  loanId: string;
  borrowerId: { _id: string; name: string; phone?: string } | string;
  principalAmount: number;
  remainingAmount: number;
  installmentsCount: number;
  installmentsPaid: number;
  sourceWallet: WalletType;
  reason: string;
  dueDate: string;
  status: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'REJECTED';
  repayments: Array<{
    _id: string;
    amount: number;
    wallet: WalletType;
    paidAt: string;
    note?: string;
  }>;
  createdAt: string;
}

export interface PersonalTransactionItem {
  _id: string;
  id: string;
  type: 'income' | 'expense' | 'debt' | 'transfer';
  category: string;
  wallet: WalletType;
  toWallet?: WalletType | null;
  amount: number;
  note: string;
  isAutoSyncedFromGroup: boolean;
  clientLocalId?: string | null;
  date: string;
}

export interface OfflineQueuedTransaction {
  clientLocalId: string;
  type: 'income' | 'expense' | 'debt' | 'transfer';
  category: string;
  wallet: WalletType;
  toWallet?: WalletType | null;
  amount: number;
  note: string;
  date: string;
}

export interface PersonalBucketItem {
  _id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string | null;
  status: 'ACTIVE' | 'COMPLETED';
}

export interface PersonalBudgetItem {
  _id: string;
  category: string;
  month: string;
  limitAmount: number;
  alertThresholdPercent: number;
  spentAmount: number;
  percentUsed: number;
  isWarning: boolean;
}

export interface PersonalDebtOrBillItem {
  _id: string;
  recordType: 'I_OWE' | 'OWED_TO_ME' | 'RECURRING_BILL';
  personOrVendor: string;
  amount: number;
  remainingAmount: number;
  dueDayOfMonth?: number | null;
  dueDate?: string | null;
  isRecurring: boolean;
  status: 'PENDING' | 'PARTIAL' | 'SETTLED';
  note: string;
}

export interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}
