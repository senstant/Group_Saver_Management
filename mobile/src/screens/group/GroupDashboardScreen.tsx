import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import api, { API_BASE_URL, TOKEN_STORAGE_KEY } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  AuditLogItem,
  GroupRole,
  GroupSummary,
  GroupTransactionItem,
  MemberStatusBoardItem,
  MicroLoanItem,
  ProposalItem,
  WalletBalances,
} from '../../types';
import { AppStackParamList } from '../../navigation/RootNavigator';
import PaymentRequestModal from '../../components/group/PaymentRequestModal';
import DirectCashModal from '../../components/group/DirectCashModal';
import GroupGovernanceModal from '../../components/group/GroupGovernanceModal';

interface GroupDashboardData {
  group: {
    groupId: string;
    groupName: string;
    description: string;
    inviteCode: string;
    monthlyAmount: number;
    dueDayOfMonth: number;
    lateFineEnabled: boolean;
    lateFineAmount: number;
    targetGoal: number;
    walletBalances: WalletBalances;
    totalFundBalance: number;
    goalProgressPercent: number;
  };
  myRole: GroupRole;
  mySummary: MemberStatusBoardItem | null;
  paymentStatusBoard: MemberStatusBoardItem[];
  counters: {
    activeProposalsCount: number;
    pendingApprovalsCount: number;
    activeMembersCount: number;
  };
  recentTransactions: GroupTransactionItem[];
  recentAuditLogs: AuditLogItem[];
}

type SubTab = 'BOARD' | 'LEDGER' | 'GOVERNANCE' | 'AUDIT';

const formatDateTime = (iso?: string | null) => {
  if (!iso) return 'অপেক্ষমাণ';
  const d = new Date(iso);
  return `${d.toLocaleDateString('bn-BD')} ${d.toLocaleTimeString('bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

const GroupDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { activeGroupId, setActiveGroupId } = useAuth();

  const [myGroups, setMyGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(activeGroupId);
  const [dashboard, setDashboard] = useState<GroupDashboardData | null>(null);
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [loans, setLoans] = useState<MicroLoanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState<SubTab>('BOARD');

  const [showRequestModal, setShowRequestModal] = useState(false);
  const [showCashModal, setShowCashModal] = useState(false);
  const [showGovModal, setShowGovModal] = useState(false);
  const [editingTrxId, setEditingTrxId] = useState<string | null>(null);
  const [editAmountText, setEditAmountText] = useState('');

  const loadData = useCallback(async () => {
    try {
      const groupsRes = await api.get('/groups/my-groups');
      const list: GroupSummary[] = groupsRes.data.data.groups || [];
      setMyGroups(list);

      if (list.length === 0) {
        setDashboard(null);
        setSelectedGroupId(null);
        return;
      }

      const targetId =
        (selectedGroupId && list.some((g) => g.groupId === selectedGroupId) && selectedGroupId) ||
        (activeGroupId && list.some((g) => g.groupId === activeGroupId) && activeGroupId) ||
        list[0].groupId;

      setSelectedGroupId(targetId);

      const [dashRes, propRes, loanRes] = await Promise.all([
        api.get(`/groups/${targetId}/dashboard`),
        api.get(`/groups/${targetId}/proposals`),
        api.get(`/groups/${targetId}/loans`),
      ]);

      setDashboard(dashRes.data.data);
      setProposals(propRes.data.data.proposals || []);
      setLoans(loanRes.data.data.loans || []);
    } catch (error) {
      Alert.alert('তথ্য লোড ব্যর্থ', (error as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeGroupId, selectedGroupId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSwitchGroup = async (groupId: string) => {
    setSelectedGroupId(groupId);
    await setActiveGroupId(groupId).catch(() => {});
  };

  const handleShareInviteCode = async () => {
    if (!dashboard) return;
    await Share.share({
      message: `Group Saver-এ আমাদের "${dashboard.group.groupName}" ফান্ডে জয়েন করুন!\nInvite Code: ${dashboard.group.inviteCode}\nমাসিক জমা: ৳${dashboard.group.monthlyAmount}`,
    });
  };

  const handleApproveReject = async (trxId: string, action: 'approve' | 'reject') => {
    if (!selectedGroupId) return;
    try {
      await api.post(`/groups/${selectedGroupId}/transactions/${trxId}/${action}`, {
        rejectionReason: action === 'reject' ? 'তথ্য বা স্ক্রিনশট অমিল' : undefined,
      });
      Alert.alert(
        'সম্পন্ন',
        action === 'approve'
          ? 'পেমেন্ট Approve হয়েছে ও মেম্বারের Personal Finance-এ সিঙ্ক হয়েছে।'
          : 'পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে।'
      );
      loadData();
    } catch (error) {
      Alert.alert('সমস্যা হয়েছে', (error as Error).message);
    }
  };

  const handleSaveEditTrx = async (trxId: string) => {
    if (!selectedGroupId || !(Number(editAmountText) > 0)) return;
    try {
      await api.patch(`/groups/${selectedGroupId}/transactions/${trxId}`, {
        amount: Number(editAmountText),
      });
      setEditingTrxId(null);
      Alert.alert('আপডেট সম্পন্ন', 'এন্ট্রি পরিবর্তন করা হয়েছে এবং Audit Log-এ রেকর্ড হয়েছে।');
      loadData();
    } catch (error) {
      Alert.alert('সমস্যা হয়েছে', (error as Error).message);
    }
  };

  const handleDeleteTrx = (trxId: string) => {
    if (!selectedGroupId) return;
    Alert.alert(
      'এন্ট্রি ডিলিট নিশ্চিত করুন',
      'ডিলিট করলে ফান্ড ব্যালেন্স সমন্বয় হবে এবং Audit Log-এ স্থায়ীভাবে রেকর্ড থাকবে।',
      [
        { text: 'বাতিল', style: 'cancel' },
        {
          text: 'ডিলিট করুন',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/groups/${selectedGroupId}/transactions/${trxId}`);
              loadData();
            } catch (error) {
              Alert.alert('ব্যর্থ', (error as Error).message);
            }
          },
        },
      ]
    );
  };

  const handleDownloadReceipt = async (trx: GroupTransactionItem) => {
    if (!selectedGroupId) return;
    try {
      const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
      const url = `${API_BASE_URL}/groups/${selectedGroupId}/transactions/${trx._id}/receipt`;
      const localPath = `${FileSystem.documentDirectory}receipt_${trx.receiptNumber || trx.trxId}.pdf`;
      const result = await FileSystem.downloadAsync(url, localPath, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf' });
      } else {
        Alert.alert('রসিদ সংরক্ষিত', result.uri);
      }
    } catch (error) {
      Alert.alert('রসিদ ডাউনলোড ব্যর্থ', (error as Error).message);
    }
  };

  const handleVote = async (proposalId: string, vote: 'YES' | 'NO') => {
    if (!selectedGroupId) return;
    try {
      await api.post(`/groups/${selectedGroupId}/proposals/${proposalId}/vote`, { vote });
      loadData();
    } catch (error) {
      Alert.alert('ভোট ব্যর্থ', (error as Error).message);
    }
  };

  const handleExecuteProposal = async (proposalId: string) => {
    if (!selectedGroupId) return;
    try {
      await api.post(`/groups/${selectedGroupId}/proposals/${proposalId}/execute`);
      Alert.alert('সফল', 'প্রোপোজাল এক্সিকিউট হয়ে ফান্ড লেজার আপডেট হয়েছে।');
      loadData();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleLoanDecision = async (loanId: string, action: 'APPROVE' | 'REJECT') => {
    if (!selectedGroupId) return;
    try {
      await api.post(`/groups/${selectedGroupId}/loans/${loanId}/decision`, { action });
      loadData();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleRepayInstallment = async (loan: MicroLoanItem) => {
    if (!selectedGroupId) return;
    const installmentAmt = Math.min(
      loan.remainingAmount,
      Math.ceil(loan.principalAmount / Math.max(1, loan.installmentsCount))
    );
    try {
      await api.post(`/groups/${selectedGroupId}/loans/${loan._id}/repay`, {
        amount: installmentAmt,
        wallet: 'cash',
        note: `Installment #${loan.installmentsPaid + 1}`,
      });
      Alert.alert('সফল', `৳${installmentAmt} কিস্তি জমা রেকর্ড হয়েছে।`);
      loadData();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const renderBadge = (badge: MemberStatusBoardItem['displayBadge']) => {
    const stylesMap = {
      PAID: { bg: 'bg-emerald-100', text: 'text-emerald-800', label: 'Paid' },
      ADVANCE: { bg: 'bg-teal-100', text: 'text-teal-800', label: 'Advance' },
      PENDING: { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Pending' },
      DUE: { bg: 'bg-rose-100', text: 'text-rose-800', label: 'Due' },
      UNPAID_CURRENT: { bg: 'bg-slate-100', text: 'text-slate-700', label: 'Current' },
    }[badge];

    return (
      <View className={`px-2.5 py-1 rounded-full ${stylesMap.bg}`}>
        <Text className={`text-xs font-bold ${stylesMap.text}`}>{stylesMap.label}</Text>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 items-center justify-center">
        <ActivityIndicator size="large" color="#0F766E" />
      </SafeAreaView>
    );
  }

  if (!dashboard) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 px-5 pt-4">
        <View className="flex-row items-center justify-between mb-6">
          <Text className="text-2xl font-bold text-slate-900">বন্ধুদের ফান্ড</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('GroupOnboarding', { initialMode: 'JOIN' })}
            className="bg-teal-700 px-4 py-2.5 rounded-xl flex-row items-center min-h-[44px]"
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text className="text-white font-bold text-xs ml-1">তৈরি / জয়েন</Text>
          </TouchableOpacity>
        </View>
        <View className="bg-white rounded-3xl p-6 items-center border border-slate-100 mt-4">
          <Ionicons name="people-circle-outline" size={64} color="#0F766E" />
          <Text className="text-lg font-bold text-slate-900 mt-3">এখনও কোনো গ্রুপ নেই</Text>
          <Text className="text-sm text-slate-500 text-center mt-1 mb-5">
            ৬ সংখ্যার Invite Code দিয়ে জয়েন করুন অথবা বন্ধুদের সাথে নতুন সেভিংস গ্রুপ তৈরি করুন।
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('GroupOnboarding', { initialMode: 'CREATE' })}
            className="bg-teal-700 px-6 py-3.5 rounded-xl w-full items-center"
          >
            <Text className="text-white font-bold text-base">নতুন গ্রুপ তৈরি / জয়েন</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const { group, myRole, mySummary, paymentStatusBoard, recentTransactions, recentAuditLogs } =
    dashboard;
  const isManager = myRole === 'ADMIN' || myRole === 'CO_ADMIN';
  const pendingRequests = recentTransactions.filter((t) => t.status === 'pending');

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* Top Bar & Multi-Group Switcher */}
        <View className="px-5 pt-3 pb-2 flex-row items-center justify-between">
          <Text className="text-2xl font-bold text-slate-900">বন্ধুদের ফান্ড</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('GroupOnboarding', { initialMode: 'JOIN' })}
            className="bg-teal-50 border border-teal-200 px-3.5 py-2 rounded-xl flex-row items-center min-h-[42px]"
          >
            <Ionicons name="add-circle-outline" size={18} color="#0F766E" />
            <Text className="text-teal-800 font-bold text-xs ml-1">তৈরি / জয়েন</Text>
          </TouchableOpacity>
        </View>

        {myGroups.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="px-5 mb-3"
          >
            {myGroups.map((g) => {
              const active = g.groupId === group.groupId;
              return (
                <TouchableOpacity
                  key={g.groupId}
                  onPress={() => handleSwitchGroup(g.groupId)}
                  className={`mr-2 px-4 py-2 rounded-full border ${
                    active ? 'bg-teal-700 border-teal-700' : 'bg-white border-slate-200'
                  }`}
                >
                  <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                    {g.groupName}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Group Fund Hero Card */}
        <View className="mx-5 bg-teal-800 rounded-3xl p-5 shadow-sm mb-4">
          <View className="flex-row items-start justify-between">
            <View className="flex-1 pr-2">
              <Text className="text-teal-200 text-xs font-semibold">
                {group.groupName} • আপনার রোল: {myRole}
              </Text>
              <Text className="text-white text-3xl font-bold mt-1">
                ৳{group.totalFundBalance.toLocaleString()}
              </Text>
              <Text className="text-teal-100 text-xs mt-1">
                মাসিক জমা: ৳{group.monthlyAmount} • শেষ তারিখ: প্রতি মাসের {group.dueDayOfMonth} তারিখ
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleShareInviteCode}
              className="bg-teal-700 border border-teal-500 px-3 py-2 rounded-xl flex-row items-center"
            >
              <Ionicons name="share-social-outline" size={15} color="#CCFBF1" />
              <Text className="text-teal-50 font-bold text-xs ml-1">{group.inviteCode}</Text>
            </TouchableOpacity>
          </View>

          {/* Target Goal Progress Bar */}
          {group.targetGoal > 0 && (
            <View className="mt-4">
              <View className="flex-row justify-between mb-1.5">
                <Text className="text-teal-100 text-xs font-semibold">
                  সেভিংস টার্গেট: ৳{group.targetGoal.toLocaleString()}
                </Text>
                <Text className="text-teal-200 text-xs font-bold">
                  {group.goalProgressPercent}%
                </Text>
              </View>
              <View className="h-2.5 bg-teal-950/60 rounded-full overflow-hidden">
                <View
                  className="h-full bg-teal-300 rounded-full"
                  style={{ width: `${Math.min(100, group.goalProgressPercent)}%` }}
                />
              </View>
            </View>
          )}

          {/* Wallet Breakdown */}
          <View className="flex-row gap-2 mt-4">
            {[
              { label: 'Cash', value: group.walletBalances.cash },
              { label: 'bKash', value: group.walletBalances.bkash },
              { label: 'Nagad', value: group.walletBalances.nagad },
              { label: 'Bank', value: group.walletBalances.bank },
            ].map((w) => (
              <View key={w.label} className="flex-1 bg-teal-900/60 rounded-xl p-2.5">
                <Text className="text-teal-200 text-[10px] font-semibold">{w.label}</Text>
                <Text className="text-white text-xs font-bold mt-0.5">
                  ৳{Number(w.value || 0).toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* My Due / Advance Counter Banner */}
        {mySummary && (
          <View
            className={`mx-5 rounded-2xl p-4 mb-4 border ${
              mySummary.dueStatus.dueMonthsCount > 0
                ? 'bg-rose-50 border-rose-200'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-2">
                <Text
                  className={`text-xs font-bold ${
                    mySummary.dueStatus.dueMonthsCount > 0 ? 'text-rose-800' : 'text-emerald-800'
                  }`}
                >
                  {mySummary.dueStatus.dueMonthsCount > 0
                    ? `${mySummary.dueStatus.dueMonthsCount} মাসের পেমেন্ট বাকি (মোট বকেয়া: ৳${mySummary.dueStatus.netDueAmount})`
                    : 'আপনার সব পেমেন্ট আপ-টু-ডেট'}
                </Text>
                <Text className="text-xs text-slate-600 mt-1">
                  মোট জমা: ৳{mySummary.totalContributed.toLocaleString()} • অ্যাডভান্স: ৳
                  {mySummary.advanceBalance.toLocaleString()} • প্রাপ্য লাভ: ৳
                  {mySummary.totalProfitShare.toLocaleString()}
                </Text>
              </View>
              {renderBadge(mySummary.displayBadge)}
            </View>
          </View>
        )}

        {/* Quick Action Buttons */}
        <View className="flex-row gap-2.5 px-5 mb-5">
          <TouchableOpacity
            onPress={() => setShowRequestModal(true)}
            className="flex-1 bg-teal-700 rounded-xl py-3 px-3 flex-row items-center justify-center min-h-[48px]"
          >
            <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
            <Text className="text-white font-bold text-xs ml-1.5">টাকা জমা দিন</Text>
          </TouchableOpacity>

          {isManager && (
            <TouchableOpacity
              onPress={() => setShowCashModal(true)}
              className="flex-1 bg-slate-900 rounded-xl py-3 px-3 flex-row items-center justify-center min-h-[48px]"
            >
              <Ionicons name="cash-outline" size={16} color="#FFFFFF" />
              <Text className="text-white font-bold text-xs ml-1.5">ক্যাশ এন্ট্রি</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => setShowGovModal(true)}
            className="bg-white border border-slate-200 rounded-xl py-3 px-3 flex-row items-center justify-center min-h-[48px]"
          >
            <Ionicons name="hand-left-outline" size={16} color="#0F766E" />
            <Text className="text-teal-800 font-bold text-xs ml-1">পোল / লোন</Text>
          </TouchableOpacity>
        </View>

        {/* Sub-navigation Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="px-5 mb-4">
          {[
            { key: 'BOARD', label: `স্ট্যাটাস বোর্ড (${paymentStatusBoard.length})` },
            {
              key: 'LEDGER',
              label: `অনুমোদন ও লেজার${pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}`,
            },
            { key: 'GOVERNANCE', label: `ভোটিং ও লোন (${proposals.length + loans.length})` },
            { key: 'AUDIT', label: 'অডিট লগ' },
          ].map((tab) => {
            const active = subTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setSubTab(tab.key as SubTab)}
                className={`mr-2 px-4 py-2.5 rounded-xl border ${
                  active ? 'bg-slate-900 border-slate-900' : 'bg-white border-slate-200'
                }`}
              >
                <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-600'}`}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Sub-Tab Content */}
        <View className="px-5">
          {subTab === 'BOARD' && (
            <View className="bg-white rounded-2xl p-4 border border-slate-100">
              <Text className="text-base font-bold text-slate-900 mb-3">
                চলতি মাসের পেমেন্ট স্ট্যাটাস বোর্ড
              </Text>
              {paymentStatusBoard.map((member) => (
                <View
                  key={member.userId}
                  className="flex-row items-center justify-between py-3 border-b border-slate-100 last:border-b-0"
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-slate-900">
                      {member.name}{' '}
                      <Text className="text-xs font-normal text-slate-500">({member.role})</Text>
                    </Text>
                    <Text className="text-xs text-slate-500 mt-0.5">
                      মোট জমা: ৳{member.totalContributed.toLocaleString()}
                      {member.dueStatus.dueMonthsCount > 0
                        ? ` • বকেয়া: ${member.dueStatus.dueMonthsCount} মাস (৳${member.dueStatus.netDueAmount})`
                        : member.advanceBalance > 0
                        ? ` • অ্যাডভান্স: ৳${member.advanceBalance}`
                        : ''}
                    </Text>
                  </View>
                  {renderBadge(member.displayBadge)}
                </View>
              ))}
            </View>
          )}

          {subTab === 'LEDGER' && (
            <View>
              {isManager && pendingRequests.length > 0 && (
                <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4">
                  <Text className="text-sm font-bold text-amber-900 mb-3">
                    অপেক্ষমাণ পেমেন্ট রিকোয়েস্ট ({pendingRequests.length})
                  </Text>
                  {pendingRequests.map((trx) => {
                    const senderName =
                      typeof trx.userId === 'object' ? trx.userId.name : 'Member';
                    return (
                      <View
                        key={trx._id}
                        className="bg-white rounded-xl p-3.5 mb-3 border border-amber-100"
                      >
                        <View className="flex-row justify-between items-start">
                          <View className="flex-1">
                            <Text className="text-sm font-bold text-slate-900">
                              {senderName} — ৳{trx.amount.toLocaleString()}
                            </Text>
                            <Text className="text-xs text-slate-500 mt-0.5">
                              মাধ্যম: {trx.paymentMethod.toUpperCase()}
                              {trx.externalTrxId ? ` • TrxID: ${trx.externalTrxId}` : ''}
                            </Text>
                            <Text className="text-xs text-slate-500">
                              পেমেন্ট সময়: {formatDateTime(trx.paymentDate)}
                            </Text>
                          </View>
                        </View>
                        {trx.proofUrl && (
                          <Image
                            source={{ uri: trx.proofUrl }}
                            className="w-full h-36 rounded-lg mt-2.5"
                            resizeMode="cover"
                          />
                        )}
                        <View className="flex-row gap-2 mt-3">
                          <TouchableOpacity
                            onPress={() => handleApproveReject(trx._id, 'approve')}
                            className="flex-1 bg-emerald-600 py-2.5 rounded-lg items-center"
                          >
                            <Text className="text-white font-bold text-xs">Approve করুন</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleApproveReject(trx._id, 'reject')}
                            className="flex-1 bg-rose-600 py-2.5 rounded-lg items-center"
                          >
                            <Text className="text-white font-bold text-xs">Reject করুন</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">
                  গ্রুপ লেজার (Dual Timestamp)
                </Text>
                {recentTransactions.map((trx) => {
                  const memberName =
                    typeof trx.userId === 'object' ? trx.userId.name : 'Member';
                  const isEditing = editingTrxId === trx._id;
                  return (
                    <View
                      key={trx._id}
                      className="py-3 border-b border-slate-100 last:border-b-0"
                    >
                      <View className="flex-row justify-between items-start">
                        <View className="flex-1 pr-2">
                          <Text className="text-sm font-bold text-slate-900">
                            {memberName} • ৳{trx.amount.toLocaleString()} ({trx.type})
                          </Text>
                          <Text className="text-xs text-slate-500 mt-0.5">
                            মাধ্যম: {trx.paymentMethod.toUpperCase()} • মাস:{' '}
                            {trx.forMonths?.join(', ') || 'Advance'}
                          </Text>
                          <Text className="text-[11px] text-slate-500 mt-0.5">
                            ১) পেমেন্ট: {formatDateTime(trx.paymentDate)}
                          </Text>
                          <Text className="text-[11px] text-teal-700">
                            ২) অ্যাপ্রুভ: {formatDateTime(trx.approvedAt)}
                          </Text>
                        </View>
                        <View className="items-end">
                          <View
                            className={`px-2 py-0.5 rounded-full ${
                              trx.status === 'approved'
                                ? 'bg-emerald-100'
                                : trx.status === 'pending'
                                ? 'bg-amber-100'
                                : 'bg-rose-100'
                            }`}
                          >
                            <Text
                              className={`text-[10px] font-bold uppercase ${
                                trx.status === 'approved'
                                  ? 'text-emerald-800'
                                  : trx.status === 'pending'
                                  ? 'text-amber-800'
                                  : 'text-rose-800'
                              }`}
                            >
                              {trx.status}
                            </Text>
                          </View>

                          {trx.status === 'approved' && trx.type === 'DEPOSIT' && (
                            <TouchableOpacity
                              onPress={() => handleDownloadReceipt(trx)}
                              className="mt-2 bg-teal-50 px-2.5 py-1.5 rounded-lg flex-row items-center"
                            >
                              <Ionicons name="document-text-outline" size={13} color="#0F766E" />
                              <Text className="text-teal-800 font-bold text-[10px] ml-1">রসিদ</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      {isManager && trx.type === 'DEPOSIT' && (
                        <View className="mt-2">
                          {isEditing ? (
                            <View className="flex-row items-center gap-2 mt-1">
                              <TextInput
                                className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                                keyboardType="numeric"
                                value={editAmountText}
                                onChangeText={setEditAmountText}
                              />
                              <TouchableOpacity
                                onPress={() => handleSaveEditTrx(trx._id)}
                                className="bg-teal-700 px-3 py-2 rounded-lg"
                              >
                                <Text className="text-white text-xs font-bold">সেভ</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => setEditingTrxId(null)}
                                className="bg-slate-200 px-3 py-2 rounded-lg"
                              >
                                <Text className="text-slate-700 text-xs font-bold">বাতিল</Text>
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <View className="flex-row gap-3 mt-1.5">
                              <TouchableOpacity
                                onPress={() => {
                                  setEditingTrxId(trx._id);
                                  setEditAmountText(String(trx.amount));
                                }}
                                className="flex-row items-center py-1"
                              >
                                <Ionicons name="create-outline" size={14} color="#475569" />
                                <Text className="text-xs text-slate-600 font-semibold ml-1">
                                  এডিট
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => handleDeleteTrx(trx._id)}
                                className="flex-row items-center py-1"
                              >
                                <Ionicons name="trash-outline" size={14} color="#DC2626" />
                                <Text className="text-xs text-rose-600 font-semibold ml-1">
                                  ডিলিট
                                </Text>
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {subTab === 'GOVERNANCE' && (
            <View className="gap-4">
              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">সক্রিয় ভোটিং পোল</Text>
                {proposals.length === 0 ? (
                  <Text className="text-xs text-slate-500">কোনো প্রোপোজাল নেই।</Text>
                ) : (
                  proposals.map((p) => (
                    <View
                      key={p._id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-3"
                    >
                      <View className="flex-row justify-between items-start">
                        <Text className="text-sm font-bold text-slate-900 flex-1 pr-2">
                          {p.title} (৳{p.amount.toLocaleString()})
                        </Text>
                        <Text className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800">
                          {p.status}
                        </Text>
                      </View>
                      <Text className="text-xs text-slate-600 mt-1">{p.description}</Text>

                      <View className="mt-3">
                        <View className="flex-row justify-between mb-1">
                          <Text className="text-xs text-slate-600">
                            Yes: {p.voteStats.yesCount} • No: {p.voteStats.noCount}
                          </Text>
                          <Text className="text-xs font-bold text-teal-700">
                            {p.voteStats.yesPercentage}% / {p.voteStats.requiredPercentage}%
                          </Text>
                        </View>
                        <View className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <View
                            className="h-full bg-teal-600"
                            style={{ width: `${Math.min(100, p.voteStats.yesPercentage)}%` }}
                          />
                        </View>
                      </View>

                      {['ACTIVE', 'APPROVED'].includes(p.status) && (
                        <View className="flex-row gap-2 mt-3">
                          <TouchableOpacity
                            onPress={() => handleVote(p._id, 'YES')}
                            className={`flex-1 py-2.5 rounded-lg items-center border ${
                              p.myVote === 'YES'
                                ? 'bg-emerald-600 border-emerald-600'
                                : 'bg-white border-emerald-300'
                            }`}
                          >
                            <Text
                              className={`text-xs font-bold ${
                                p.myVote === 'YES' ? 'text-white' : 'text-emerald-700'
                              }`}
                            >
                              হ্যাঁ (Yes)
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleVote(p._id, 'NO')}
                            className={`flex-1 py-2.5 rounded-lg items-center border ${
                              p.myVote === 'NO'
                                ? 'bg-rose-600 border-rose-600'
                                : 'bg-white border-rose-300'
                            }`}
                          >
                            <Text
                              className={`text-xs font-bold ${
                                p.myVote === 'NO' ? 'text-white' : 'text-rose-700'
                              }`}
                            >
                              না (No)
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {myRole === 'ADMIN' && p.status === 'APPROVED' && (
                        <TouchableOpacity
                          onPress={() => handleExecuteProposal(p._id)}
                          className="mt-2.5 bg-slate-900 py-2.5 rounded-lg items-center"
                        >
                          <Text className="text-white text-xs font-bold">
                            ফান্ড থেকে এক্সিকিউট করুন
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))
                )}
              </View>

              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">
                  ইমার্জেন্সি মাইক্রো-লোন
                </Text>
                {loans.length === 0 ? (
                  <Text className="text-xs text-slate-500">কোনো লোন রেকর্ড নেই।</Text>
                ) : (
                  loans.map((loan) => {
                    const borrowerName =
                      typeof loan.borrowerId === 'object' ? loan.borrowerId.name : 'Member';
                    return (
                      <View
                        key={loan._id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-3"
                      >
                        <View className="flex-row justify-between items-center">
                          <Text className="text-sm font-bold text-slate-900">
                            {borrowerName} — ৳{loan.principalAmount.toLocaleString()}
                          </Text>
                          <Text className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                            {loan.status}
                          </Text>
                        </View>
                        <Text className="text-xs text-slate-600 mt-1">{loan.reason}</Text>
                        <Text className="text-xs text-teal-800 font-semibold mt-1">
                          বাকি: ৳{loan.remainingAmount.toLocaleString()} • কিস্তি:{' '}
                          {loan.installmentsPaid}/{loan.installmentsCount}
                        </Text>

                        {myRole === 'ADMIN' && loan.status === 'PENDING' && (
                          <View className="flex-row gap-2 mt-3">
                            <TouchableOpacity
                              onPress={() => handleLoanDecision(loan._id, 'APPROVE')}
                              className="flex-1 bg-emerald-600 py-2.5 rounded-lg items-center"
                            >
                              <Text className="text-white text-xs font-bold">Approve</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => handleLoanDecision(loan._id, 'REJECT')}
                              className="flex-1 bg-rose-600 py-2.5 rounded-lg items-center"
                            >
                              <Text className="text-white text-xs font-bold">Reject</Text>
                            </TouchableOpacity>
                          </View>
                        )}

                        {isManager && loan.status === 'ACTIVE' && (
                          <TouchableOpacity
                            onPress={() => handleRepayInstallment(loan)}
                            className="mt-2.5 bg-teal-700 py-2.5 rounded-lg items-center"
                          >
                            <Text className="text-white text-xs font-bold">
                              পরবর্তী কিস্তি জমা রেকর্ড করুন
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {subTab === 'AUDIT' && (
            <View className="bg-white rounded-2xl p-4 border border-slate-100">
              <Text className="text-base font-bold text-slate-900 mb-3">
                অপরিবর্তনীয় অডিট লগ (Immutable)
              </Text>
              {recentAuditLogs.map((log) => (
                <View
                  key={log._id}
                  className="py-3 border-b border-slate-100 last:border-b-0"
                >
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {log.actionType}
                    </Text>
                    <Text className="text-[11px] text-slate-400">
                      {formatDateTime(log.timestamp)}
                    </Text>
                  </View>
                  <Text className="text-xs text-slate-800 leading-5">{log.summary}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <PaymentRequestModal
        visible={showRequestModal}
        groupId={group.groupId}
        defaultAmount={group.monthlyAmount}
        suggestedMonths={mySummary?.dueStatus?.dueMonths || []}
        onClose={() => setShowRequestModal(false)}
        onSuccess={loadData}
      />

      <DirectCashModal
        visible={showCashModal}
        groupId={group.groupId}
        members={paymentStatusBoard}
        defaultAmount={group.monthlyAmount}
        onClose={() => setShowCashModal(false)}
        onSuccess={loadData}
      />

      <GroupGovernanceModal
        visible={showGovModal}
        groupId={group.groupId}
        myRole={myRole}
        onClose={() => setShowGovModal(false)}
        onSuccess={loadData}
      />
    </SafeAreaView>
  );
};

export default GroupDashboardScreen;
