import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { GroupRole, MemberStatusBoardItem, WalletBalances } from '../../types';

interface Props {
  visible: boolean;
  groupId: string;
  myRole: GroupRole;
  onClose: () => void;
  onSuccess: () => void;
}

interface ExitPreviewData {
  userId: string;
  paidMonthsCount: number;
  unpaidDueMonthsCount: number;
  breakdown: {
    totalContributed: number;
    advanceBalance: number;
    totalProfitShare: number;
    grossEntitlement: number;
    serviceChargePercent: number;
    serviceChargeDeduction: number;
    outstandingLoanAmount: number;
    netPayableToMember: number;
  };
}

type AdminTab = 'RULES' | 'WALLETS' | 'ROLES_EXIT';

const AdminPanelModal: React.FC<Props> = ({
  visible,
  groupId,
  myRole,
  onClose,
  onSuccess,
}) => {
  const isAdmin = myRole === 'ADMIN';
  const [tab, setTab] = useState<AdminTab>(isAdmin ? 'RULES' : 'WALLETS');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Rules Form State
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [dueDayOfMonth, setDueDayOfMonth] = useState('');
  const [lateFineEnabled, setLateFineEnabled] = useState(false);
  const [lateFineAmount, setLateFineAmount] = useState('0');
  const [targetGoal, setTargetGoal] = useState('0');
  const [exitServiceChargePercent, setExitServiceChargePercent] = useState('0');

  // Wallet Location State
  const [wallets, setWallets] = useState<WalletBalances>({
    cash: 0,
    bkash: 0,
    nagad: 0,
    bank: 0,
  });

  // Members & Exit Preview
  const [members, setMembers] = useState<MemberStatusBoardItem[]>([]);
  const [exitPreview, setExitPreview] = useState<{
    memberName: string;
    data: ExitPreviewData;
  } | null>(null);

  const loadGroupDetails = useCallback(async () => {
    if (!visible || !groupId) return;
    setLoading(true);
    try {
      const res = await api.get(`/groups/${groupId}/dashboard`);
      const g = res.data.data.group;
      setMonthlyAmount(String(g.monthlyAmount));
      setDueDayOfMonth(String(g.dueDayOfMonth));
      setLateFineEnabled(Boolean(g.lateFineEnabled));
      setLateFineAmount(String(g.lateFineAmount || 0));
      setTargetGoal(String(g.targetGoal || 0));
      setExitServiceChargePercent(String(g.exitServiceChargePercent || 0));
      setWallets(g.walletBalances || { cash: 0, bkash: 0, nagad: 0, bank: 0 });
      setMembers(res.data.data.paymentStatusBoard || []);
    } catch (error) {
      Alert.alert('তথ্য লোড ব্যর্থ', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [groupId, visible]);

  useEffect(() => {
    loadGroupDetails();
  }, [loadGroupDetails]);

  const handleSaveRules = async () => {
    setSaving(true);
    try {
      await api.patch(`/groups/${groupId}/rules`, {
        monthlyAmount: Number(monthlyAmount),
        dueDayOfMonth: Math.min(28, Math.max(1, Number(dueDayOfMonth) || 10)),
        lateFineEnabled,
        lateFineAmount: lateFineEnabled ? Number(lateFineAmount) || 0 : 0,
        targetGoal: Number(targetGoal) || 0,
        exitServiceChargePercent: Number(exitServiceChargePercent) || 0,
      });
      Alert.alert('সফল', 'গ্রুপের নিয়ম আপডেট হয়েছে এবং Audit Log-এ রেকর্ড হয়েছে।');
      onSuccess();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWallets = async () => {
    setSaving(true);
    try {
      await api.patch(`/groups/${groupId}/wallets`, {
        walletBalances: {
          cash: Number(wallets.cash) || 0,
          bkash: Number(wallets.bkash) || 0,
          nagad: Number(wallets.nagad) || 0,
          bank: Number(wallets.bank) || 0,
        },
      });
      Alert.alert('সফল', 'ফান্ড ওয়ালেট ব্রেকডাউন আপডেট হয়েছে।');
      onSuccess();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCoAdmin = async (member: MemberStatusBoardItem) => {
    const nextRole = member.role === 'CO_ADMIN' ? 'MEMBER' : 'CO_ADMIN';
    try {
      await api.patch(`/groups/${groupId}/members/${member.userId}/role`, {
        role: nextRole,
      });
      Alert.alert('রোল পরিবর্তিত', `${member.name} এখন ${nextRole}।`);
      loadGroupDetails();
      onSuccess();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleTransferAdmin = (member: MemberStatusBoardItem) => {
    Alert.alert(
      'Admin রোল ট্রান্সফার',
      `আপনি কি নিশ্চিতভাবে "${member.name}"-কে গ্রুপের নতুন Admin বানাতে চান?`,
      [
        { text: 'বাতিল', style: 'cancel' },
        {
          text: 'ট্রান্সফার করুন',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/groups/${groupId}/transfer-admin`, {
                newAdminId: member.userId,
              });
              Alert.alert('সম্পন্ন', `${member.name} এখন গ্রুপের Admin।`);
              onSuccess();
              onClose();
            } catch (error) {
              Alert.alert('ব্যর্থ', (error as Error).message);
            }
          },
        },
      ]
    );
  };

  const handlePreviewExit = async (member: MemberStatusBoardItem) => {
    try {
      const res = await api.get(`/groups/${groupId}/exit-settlement/${member.userId}/preview`);
      setExitPreview({
        memberName: member.name,
        data: res.data.data.settlement,
      });
    } catch (error) {
      Alert.alert('হিসাব লোড ব্যর্থ', (error as Error).message);
    }
  };

  const handleExecuteExit = async (userId: string) => {
    try {
      await api.post(`/groups/${groupId}/members/${userId}/exit`, {
        payoutWallet: 'cash',
        reason: 'Final Exit Settlement by Admin',
      });
      setExitPreview(null);
      Alert.alert('সম্পন্ন', 'সদস্যের চূড়ান্ত পাওনা সেটেল করে গ্রুপ থেকে বিদায় দেওয়া হয়েছে।');
      loadGroupDetails();
      onSuccess();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl p-5 max-h-[92%]">
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-lg font-bold text-slate-900">Group Admin Panel</Text>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <View className="flex-row gap-2 mb-4">
            {isAdmin && (
              <TouchableOpacity
                onPress={() => setTab('RULES')}
                className={`flex-1 py-2.5 rounded-xl items-center border ${
                  tab === 'RULES' ? 'bg-teal-700 border-teal-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    tab === 'RULES' ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  নিয়মাবলি
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => setTab('WALLETS')}
              className={`flex-1 py-2.5 rounded-xl items-center border ${
                tab === 'WALLETS' ? 'bg-teal-700 border-teal-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  tab === 'WALLETS' ? 'text-white' : 'text-slate-700'
                }`}
              >
                ওয়ালেট অবস্থান
              </Text>
            </TouchableOpacity>
            {isAdmin && (
              <TouchableOpacity
                onPress={() => setTab('ROLES_EXIT')}
                className={`flex-1 py-2.5 rounded-xl items-center border ${
                  tab === 'ROLES_EXIT'
                    ? 'bg-teal-700 border-teal-700'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    tab === 'ROLES_EXIT' ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  রোল ও এক্সিট
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {loading ? (
            <View className="py-12 items-center">
              <ActivityIndicator size="large" color="#0F766E" />
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {tab === 'RULES' && isAdmin && (
                <View className="pb-6">
                  <View className="flex-row gap-3 mb-3">
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-slate-600 mb-1">মাসিক জমা (৳)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 min-h-[46px]"
                        keyboardType="numeric"
                        value={monthlyAmount}
                        onChangeText={setMonthlyAmount}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-slate-600 mb-1">শেষ তারিখ (১-২৮)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 min-h-[46px]"
                        keyboardType="numeric"
                        value={dueDayOfMonth}
                        onChangeText={setDueDayOfMonth}
                      />
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-3">
                    <Text className="text-xs font-bold text-slate-700">লেট ফাইন (Late Fee)</Text>
                    <Switch
                      value={lateFineEnabled}
                      onValueChange={setLateFineEnabled}
                      trackColor={{ false: '#CBD5E1', true: '#0F766E' }}
                    />
                  </View>

                  {lateFineEnabled && (
                    <View className="mb-3">
                      <Text className="text-xs font-bold text-slate-600 mb-1">লেট ফাইন (৳)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 min-h-[46px]"
                        keyboardType="numeric"
                        value={lateFineAmount}
                        onChangeText={setLateFineAmount}
                      />
                    </View>
                  )}

                  <View className="flex-row gap-3 mb-5">
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-slate-600 mb-1">সেভিংস গোল (৳)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 min-h-[46px]"
                        keyboardType="numeric"
                        value={targetGoal}
                        onChangeText={setTargetGoal}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-slate-600 mb-1">এক্সিট চার্জ (%)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 min-h-[46px]"
                        keyboardType="numeric"
                        value={exitServiceChargePercent}
                        onChangeText={setExitServiceChargePercent}
                      />
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={handleSaveRules}
                    disabled={saving}
                    className="bg-teal-700 rounded-xl min-h-[50px] items-center justify-center"
                  >
                    {saving ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text className="text-white font-bold">নিয়ম আপডেট করুন</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {tab === 'WALLETS' && (
                <View className="pb-6">
                  <Text className="text-xs text-slate-500 mb-3">
                    গ্রুপের মোট টাকা বর্তমানে কোথায় কতটুকু আছে তা আপডেট করুন:
                  </Text>
                  {(['cash', 'bkash', 'nagad', 'bank'] as const).map((key) => (
                    <View key={key} className="mb-3">
                      <Text className="text-xs font-bold text-slate-700 uppercase mb-1">{key} (৳)</Text>
                      <TextInput
                        className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-bold min-h-[46px]"
                        keyboardType="numeric"
                        value={String(wallets[key] ?? 0)}
                        onChangeText={(val) =>
                          setWallets((prev) => ({ ...prev, [key]: Number(val) || 0 }))
                        }
                      />
                    </View>
                  ))}

                  <TouchableOpacity
                    onPress={handleSaveWallets}
                    disabled={saving}
                    className="bg-teal-700 rounded-xl min-h-[50px] items-center justify-center mt-2"
                  >
                    {saving ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text className="text-white font-bold">ওয়ালেট ব্যালেন্স সেভ করুন</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {tab === 'ROLES_EXIT' && isAdmin && (
                <View className="pb-6">
                  {exitPreview && (
                    <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4">
                      <Text className="text-sm font-bold text-amber-900 mb-2">
                        Exit Settlement Preview — {exitPreview.memberName}
                      </Text>
                      <Text className="text-xs text-slate-700">
                        মোট জমা: ৳{exitPreview.data.breakdown.totalContributed.toLocaleString()}
                      </Text>
                      <Text className="text-xs text-slate-700">
                        অ্যাডভান্স ব্যালেন্স: ৳{exitPreview.data.breakdown.advanceBalance.toLocaleString()}
                      </Text>
                      <Text className="text-xs text-slate-700">
                        প্রাপ্য লাভ/ক্ষতি: ৳{exitPreview.data.breakdown.totalProfitShare.toLocaleString()}
                      </Text>
                      <Text className="text-xs text-rose-700">
                        সার্ভিস চার্জ ({exitPreview.data.breakdown.serviceChargePercent}%): -৳
                        {exitPreview.data.breakdown.serviceChargeDeduction.toLocaleString()}
                      </Text>
                      <Text className="text-xs text-rose-700">
                        বকেয়া লোন কর্তন: -৳
                        {exitPreview.data.breakdown.outstandingLoanAmount.toLocaleString()}
                      </Text>
                      <Text className="text-sm font-bold text-teal-900 mt-2">
                        চূড়ান্ত প্রদেয় (Net Payable): ৳
                        {exitPreview.data.breakdown.netPayableToMember.toLocaleString()}
                      </Text>

                      <View className="flex-row gap-2 mt-3">
                        <TouchableOpacity
                          onPress={() => handleExecuteExit(exitPreview.data.userId)}
                          className="flex-1 bg-rose-600 py-2.5 rounded-lg items-center"
                        >
                          <Text className="text-white text-xs font-bold">
                            এক্সিট কনফার্ম করুন
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setExitPreview(null)}
                          className="bg-slate-200 px-4 py-2.5 rounded-lg items-center"
                        >
                          <Text className="text-slate-800 text-xs font-bold">বন্ধ করুন</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {members.map((m) => (
                    <View
                      key={m.userId}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-3"
                    >
                      <View className="flex-row justify-between items-center mb-2">
                        <Text className="text-sm font-bold text-slate-900">{m.name}</Text>
                        <Text className="text-[11px] font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800">
                          {m.role}
                        </Text>
                      </View>

                      {m.role !== 'ADMIN' && (
                        <View className="flex-row flex-wrap gap-2">
                          <TouchableOpacity
                            onPress={() => handleToggleCoAdmin(m)}
                            className="bg-white border border-slate-300 px-3 py-2 rounded-lg"
                          >
                            <Text className="text-xs font-bold text-slate-800">
                              {m.role === 'CO_ADMIN' ? 'Member বানান' : 'Co-Admin বানান'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleTransferAdmin(m)}
                            className="bg-slate-900 px-3 py-2 rounded-lg"
                          >
                            <Text className="text-xs font-bold text-white">Admin ট্রান্সফার</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handlePreviewExit(m)}
                            className="bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg"
                          >
                            <Text className="text-xs font-bold text-rose-700">Exit Preview</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default AdminPanelModal;
