import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import {
  PersonalBucketItem,
  PersonalBudgetItem,
  PersonalDebtOrBillItem,
  PersonalTransactionItem,
  WalletBalances,
} from '../../types';
import AddPersonalTxModal from '../../components/personal/AddPersonalTxModal';
import BucketAndBudgetModal from '../../components/personal/BucketAndBudgetModal';

interface PersonalDashboardData {
  personalWallets: WalletBalances;
  totalPersonalBalance: number;
  currentMonth: string;
  monthlySummary: {
    income: number;
    expense: number;
    netSavings: number;
  };
  recentTransactions: PersonalTransactionItem[];
  buckets: PersonalBucketItem[];
  budgets: PersonalBudgetItem[];
  debtsAndBills: PersonalDebtOrBillItem[];
}

type PersonalTab = 'TX' | 'GOALS_BUDGETS' | 'DEBTS_BILLS';

const PersonalDashboardScreen: React.FC = () => {
  const { user, refreshMe } = useAuth();
  const { isOnline, isSyncing, pendingQueue, syncNow } = useOffline();

  const [dashboard, setDashboard] = useState<PersonalDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<PersonalTab>('TX');

  const [showAddTxModal, setShowAddTxModal] = useState(false);
  const [showToolsModal, setShowToolsModal] = useState(false);

  const loadPersonalData = useCallback(async () => {
    try {
      const res = await api.get('/personal/dashboard');
      setDashboard(res.data.data);
    } catch {
      // Keep cached/fallback user wallets when offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPersonalData();
  }, [loadPersonalData]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    if (isOnline && pendingQueue.length > 0) {
      await syncNow();
    }
    await Promise.all([loadPersonalData(), refreshMe().catch(() => {})]);
    setRefreshing(false);
  };

  const handleDeleteTx = (tx: PersonalTransactionItem) => {
    if (tx.isAutoSyncedFromGroup) {
      Alert.alert(
        'অটো-সিঙ্ক এন্ট্রি',
        'গ্রুপ সেভিংস থেকে অটো-সিঙ্ক হওয়া এন্ট্রি পার্সোনাল সেকশন থেকে ডিলিট করা যাবে না।'
      );
      return;
    }

    Alert.alert('লেনদেন ডিলিট', 'এই লেনদেনটি মুছে ওয়ালেট ব্যালেন্স আগের অবস্থায় ফিরিয়ে নিতে চান?', [
      { text: 'বাতিল', style: 'cancel' },
      {
        text: 'ডিলিট',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/personal/transactions/${tx._id}`);
            loadPersonalData();
            refreshMe().catch(() => {});
          } catch (error) {
            Alert.alert('ব্যর্থ', (error as Error).message);
          }
        },
      },
    ]);
  };

  const handleContributeBucket = async (bucket: PersonalBucketItem) => {
    const remaining = Math.max(100, bucket.targetAmount - bucket.currentAmount);
    const stepAmount = Math.min(remaining, 1000);
    try {
      await api.post(`/personal/buckets/${bucket._id}/contribute`, {
        amount: stepAmount,
        wallet: 'cash',
        note: `Goal contribution: ${bucket.title}`,
      });
      Alert.alert('সফল', `৳${stepAmount} আপনার "${bucket.title}" গোলে যোগ হয়েছে।`);
      loadPersonalData();
      refreshMe().catch(() => {});
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleSettleRecord = async (record: PersonalDebtOrBillItem) => {
    try {
      await api.post(`/personal/debts-bills/${record._id}/settle`, {
        paidAmount: record.remainingAmount,
        wallet: 'cash',
        recordTransaction: true,
      });
      Alert.alert('সম্পন্ন', `${record.personOrVendor} Settled হিসেবে মার্ক করা হয়েছে।`);
      loadPersonalData();
      refreshMe().catch(() => {});
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  if (loading && !dashboard) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 items-center justify-center">
        <ActivityIndicator size="large" color="#0F766E" />
      </SafeAreaView>
    );
  }

  const wallets = dashboard?.personalWallets ||
    user?.personalWallets || { cash: 0, bkash: 0, nagad: 0, bank: 0 };
  const totalBalance =
    dashboard?.totalPersonalBalance ??
    wallets.cash + wallets.bkash + wallets.nagad + wallets.bank;
  const monthlySummary = dashboard?.monthlySummary || { income: 0, expense: 0, netSavings: 0 };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefreshAll} />}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* Header */}
        <View className="px-5 pt-3 pb-3 flex-row items-center justify-between">
          <View>
            <Text className="text-2xl font-bold text-slate-900">আমার হিসাব</Text>
            <Text className="text-xs text-slate-500">সম্পূর্ণ প্রাইভেট স্পেস</Text>
          </View>
          <View
            className={`px-3 py-1.5 rounded-full flex-row items-center ${
              isOnline ? 'bg-emerald-100' : 'bg-amber-100'
            }`}
          >
            <View
              className={`w-2 h-2 rounded-full mr-1.5 ${
                isOnline ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
            />
            <Text
              className={`text-xs font-bold ${
                isOnline ? 'text-emerald-800' : 'text-amber-800'
              }`}
            >
              {isOnline ? 'অনলাইন' : 'অফলাইন'}
            </Text>
          </View>
        </View>

        {/* Total Private Balance + Multi-Wallet Cards */}
        <View className="mx-5 bg-slate-900 rounded-3xl p-5 mb-4">
          <Text className="text-slate-400 text-xs font-semibold">ব্যক্তিগত মোট ব্যালেন্স</Text>
          <Text className="text-white text-3xl font-bold mt-1">
            ৳{totalBalance.toLocaleString()}
          </Text>

          <View className="flex-row gap-3 mt-3 pt-3 border-t border-slate-800">
            <View className="flex-1">
              <Text className="text-emerald-400 text-[11px]">চলতি মাসের আয়</Text>
              <Text className="text-white font-bold text-sm mt-0.5">
                +৳{monthlySummary.income.toLocaleString()}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-rose-400 text-[11px]">চলতি মাসের ব্যয়</Text>
              <Text className="text-white font-bold text-sm mt-0.5">
                -৳{monthlySummary.expense.toLocaleString()}
              </Text>
            </View>
          </View>

          <View className="flex-row gap-2 mt-4">
            {[
              { label: 'Cash', value: wallets.cash },
              { label: 'bKash', value: wallets.bkash },
              { label: 'Nagad', value: wallets.nagad },
              { label: 'Bank', value: wallets.bank },
            ].map((w) => (
              <View key={w.label} className="flex-1 bg-slate-800 rounded-xl p-2.5">
                <Text className="text-slate-400 text-[10px] font-semibold">{w.label}</Text>
                <Text className="text-white text-xs font-bold mt-0.5">
                  ৳{Number(w.value || 0).toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Offline Queue Sync Banner */}
        {pendingQueue.length > 0 && (
          <View className="mx-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text className="text-amber-900 font-bold text-xs">
                অফলাইন কিউতে {pendingQueue.length}টি এন্ট্রি অপেক্ষমাণ
              </Text>
              <Text className="text-amber-700 text-[11px] mt-0.5">
                ইন্টারনেট থাকলে স্বয়ংক্রিয়ভাবে সার্ভারে সিঙ্ক হবে
              </Text>
            </View>
            <TouchableOpacity
              onPress={async () => {
                await syncNow();
                loadPersonalData();
              }}
              disabled={isSyncing || !isOnline}
              className="bg-amber-600 px-3.5 py-2 rounded-xl"
            >
              <Text className="text-white font-bold text-xs">
                {isSyncing ? 'সিঙ্ক হচ্ছে...' : 'সিঙ্ক করুন'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Quick Action Row */}
        <View className="flex-row gap-2.5 px-5 mb-5">
          <TouchableOpacity
            onPress={() => setShowAddTxModal(true)}
            className="flex-1 bg-teal-700 rounded-xl py-3 px-4 flex-row items-center justify-center min-h-[48px]"
          >
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text className="text-white font-bold text-xs ml-1.5">আয় / ব্যয় যোগ করুন</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowToolsModal(true)}
            className="bg-white border border-slate-200 rounded-xl py-3 px-4 flex-row items-center justify-center min-h-[48px]"
          >
            <Ionicons name="options-outline" size={18} color="#0F766E" />
            <Text className="text-teal-800 font-bold text-xs ml-1.5">গোল / বাজেট / বিল</Text>
          </TouchableOpacity>
        </View>

        {/* Sub-Tabs */}
        <View className="flex-row gap-2 px-5 mb-4">
          {[
            { key: 'TX', label: 'লেনদেন' },
            { key: 'GOALS_BUDGETS', label: 'গোল ও বাজেট' },
            { key: 'DEBTS_BILLS', label: 'দেনা ও বিল' },
          ].map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => setActiveTab(tab.key as PersonalTab)}
                className={`flex-1 py-2.5 rounded-xl items-center border ${
                  active ? 'bg-slate-900 border-slate-900' : 'bg-white border-slate-200'
                }`}
              >
                <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-600'}`}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Tab Views */}
        <View className="px-5">
          {activeTab === 'TX' && (
            <View className="bg-white rounded-2xl p-4 border border-slate-100">
              <Text className="text-base font-bold text-slate-900 mb-3">সাম্প্রতিক লেনদেন</Text>

              {pendingQueue.map((q) => (
                <View
                  key={q.clientLocalId}
                  className="py-3 border-b border-amber-100 bg-amber-50/50 rounded-xl px-3 mb-2 flex-row justify-between items-center"
                >
                  <View className="flex-1 pr-2">
                    <View className="flex-row items-center">
                      <Text className="text-sm font-bold text-slate-900">{q.category}</Text>
                      <View className="ml-2 px-2 py-0.5 rounded bg-amber-100">
                        <Text className="text-[10px] font-bold text-amber-800">অফলাইন কিউ</Text>
                      </View>
                    </View>
                    <Text className="text-xs text-slate-500 mt-0.5">
                      {q.wallet.toUpperCase()} {q.note ? `• ${q.note}` : ''}
                    </Text>
                  </View>
                  <Text
                    className={`text-sm font-bold ${
                      q.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {q.type === 'income' ? '+' : '-'}৳{q.amount.toLocaleString()}
                  </Text>
                </View>
              ))}

              {(dashboard?.recentTransactions || []).length === 0 ? (
                <Text className="text-xs text-slate-500 py-4 text-center">
                  এই মাসে কোনো ব্যক্তিগত লেনদেন নেই।
                </Text>
              ) : (
                dashboard?.recentTransactions.map((tx) => (
                  <View
                    key={tx._id}
                    className="py-3 border-b border-slate-100 last:border-b-0 flex-row justify-between items-center"
                  >
                    <View className="flex-1 pr-2">
                      <View className="flex-row items-center flex-wrap gap-1.5">
                        <Text className="text-sm font-bold text-slate-900">{tx.category}</Text>
                        {tx.isAutoSyncedFromGroup && (
                          <View className="px-2 py-0.5 rounded-full bg-teal-100">
                            <Text className="text-[10px] font-bold text-teal-800">
                              Group Auto-Sync
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text className="text-xs text-slate-500 mt-0.5">
                        {tx.wallet.toUpperCase()} •{' '}
                        {new Date(tx.date).toLocaleDateString('bn-BD')}
                        {tx.note ? ` • ${tx.note}` : ''}
                      </Text>
                    </View>

                    <View className="items-end">
                      <Text
                        className={`text-sm font-bold ${
                          tx.type === 'income'
                            ? 'text-emerald-700'
                            : tx.type === 'transfer'
                            ? 'text-slate-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'transfer' ? '' : '-'}৳
                        {tx.amount.toLocaleString()}
                      </Text>
                      {!tx.isAutoSyncedFromGroup && (
                        <TouchableOpacity
                          onPress={() => handleDeleteTx(tx)}
                          className="mt-1 py-0.5 px-1"
                        >
                          <Ionicons name="trash-outline" size={14} color="#94A3B8" />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          {activeTab === 'GOALS_BUDGETS' && (
            <View className="gap-4">
              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">
                  পার্সোনাল সেভিংস গোল (Buckets)
                </Text>
                {(dashboard?.buckets || []).length === 0 ? (
                  <Text className="text-xs text-slate-500">কোনো সেভিংস গোল নেই।</Text>
                ) : (
                  dashboard?.buckets.map((b) => {
                    const pct = Math.min(
                      100,
                      Math.round((b.currentAmount / Math.max(1, b.targetAmount)) * 100)
                    );
                    return (
                      <View
                        key={b._id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-3"
                      >
                        <View className="flex-row justify-between items-center mb-1.5">
                          <Text className="text-sm font-bold text-slate-900">{b.title}</Text>
                          <Text className="text-xs font-bold text-teal-700">{pct}%</Text>
                        </View>
                        <View className="h-2.5 bg-slate-200 rounded-full overflow-hidden mb-2">
                          <View
                            className="h-full bg-teal-600 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </View>
                        <View className="flex-row justify-between items-center">
                          <Text className="text-xs text-slate-600">
                            ৳{b.currentAmount.toLocaleString()} / ৳{b.targetAmount.toLocaleString()}
                          </Text>
                          {b.status === 'ACTIVE' && (
                            <TouchableOpacity
                              onPress={() => handleContributeBucket(b)}
                              className="bg-teal-700 px-3 py-1.5 rounded-lg"
                            >
                              <Text className="text-white text-xs font-bold">+ ৳১,০০০ জমা</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">
                  মাসিক বাজেট ও ওভার-স্পেন্ডিং অ্যালার্ট
                </Text>
                {(dashboard?.budgets || []).length === 0 ? (
                  <Text className="text-xs text-slate-500">কোনো মাসিক বাজেট সেট করা নেই।</Text>
                ) : (
                  dashboard?.budgets.map((bg) => {
                    const exceeded = bg.percentUsed >= 100;
                    const warning = bg.percentUsed >= (bg.alertThresholdPercent || 80);
                    return (
                      <View
                        key={bg._id}
                        className={`p-3.5 rounded-xl border mb-3 ${
                          exceeded
                            ? 'bg-rose-50 border-rose-200'
                            : warning
                            ? 'bg-amber-50 border-amber-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <View className="flex-row justify-between items-center mb-1.5">
                          <Text className="text-sm font-bold text-slate-900">{bg.category}</Text>
                          <Text
                            className={`text-xs font-bold ${
                              exceeded
                                ? 'text-rose-700'
                                : warning
                                ? 'text-amber-700'
                                : 'text-teal-700'
                            }`}
                          >
                            {Math.round(bg.percentUsed)}% ব্যবহৃত
                          </Text>
                        </View>
                        <View className="h-2.5 bg-white rounded-full overflow-hidden mb-1.5">
                          <View
                            className={`h-full rounded-full ${
                              exceeded
                                ? 'bg-rose-600'
                                : warning
                                ? 'bg-amber-500'
                                : 'bg-teal-600'
                            }`}
                            style={{ width: `${Math.min(100, bg.percentUsed)}%` }}
                          />
                        </View>
                        <Text className="text-xs text-slate-600">
                          খরচ: ৳{bg.spentAmount.toLocaleString()} / বাজেট: ৳
                          {bg.limitAmount.toLocaleString()}
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {activeTab === 'DEBTS_BILLS' && (
            <View className="bg-white rounded-2xl p-4 border border-slate-100">
              <Text className="text-base font-bold text-slate-900 mb-3">
                ব্যক্তিগত দেনা-পাওনা ও রিকারিং বিল
              </Text>
              {(dashboard?.debtsAndBills || []).length === 0 ? (
                <Text className="text-xs text-slate-500 py-4 text-center">
                  কোনো বকেয়া দেনা-পাওনা বা বিল নেই।
                </Text>
              ) : (
                dashboard?.debtsAndBills.map((item) => (
                  <View
                    key={item._id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-3"
                  >
                    <View className="flex-row justify-between items-start">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {item.personOrVendor}
                        </Text>
                        <Text className="text-xs text-slate-500 mt-0.5">
                          {item.recordType === 'RECURRING_BILL'
                            ? `মাসিক বিল (প্রতি মাসের ${item.dueDayOfMonth || 1} তারিখ)`
                            : item.recordType === 'I_OWE'
                            ? 'আমি ধার নিয়েছি (I Owe)'
                            : 'আমি পাব (Owed to Me)'}
                        </Text>
                      </View>
                      <Text className="text-sm font-bold text-slate-900">
                        ৳{item.remainingAmount.toLocaleString()}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleSettleRecord(item)}
                      className="mt-3 bg-emerald-600 py-2.5 rounded-lg items-center"
                    >
                      <Text className="text-white text-xs font-bold">Settled মার্ক করুন</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <AddPersonalTxModal
        visible={showAddTxModal}
        onClose={() => setShowAddTxModal(false)}
        onSuccess={() => {
          loadPersonalData();
          refreshMe().catch(() => {});
        }}
      />

      <BucketAndBudgetModal
        visible={showToolsModal}
        onClose={() => setShowToolsModal(false)}
        onSuccess={loadPersonalData}
      />
    </SafeAreaView>
  );
};

export default PersonalDashboardScreen;
