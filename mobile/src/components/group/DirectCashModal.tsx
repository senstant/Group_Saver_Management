import React, { useState } from 'react';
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
import { MemberStatusBoardItem, WalletType } from '../../types';

interface Props {
  visible: boolean;
  groupId: string;
  members: MemberStatusBoardItem[];
  defaultAmount: number;
  onClose: () => void;
  onSuccess: () => void;
}

const WALLETS: WalletType[] = ['cash', 'bkash', 'nagad', 'bank'];

const DirectCashModal: React.FC<Props> = ({
  visible,
  groupId,
  members,
  defaultAmount,
  onClose,
  onSuccess,
}) => {
  const [selectedUserId, setSelectedUserId] = useState<string>(members[0]?.userId || '');
  const [amount, setAmount] = useState(String(defaultAmount || 500));
  const [paymentMethod, setPaymentMethod] = useState<WalletType>('cash');
  const [applyLateFine, setApplyLateFine] = useState(true);
  const [note, setNote] = useState('হাতে হাতে ক্যাশ জমা');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const targetId = selectedUserId || members[0]?.userId;
    if (!targetId || !(Number(amount) > 0)) {
      Alert.alert('তথ্য প্রয়োজন', 'সদস্য সিলেক্ট করুন এবং সঠিক টাকার পরিমাণ দিন।');
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/groups/${groupId}/transactions/direct-cash`, {
        targetUserId: targetId,
        amount: Number(amount),
        paymentMethod,
        applyLateFine,
        note: note.trim(),
        paymentDate: new Date().toISOString(),
      });
      Alert.alert('সফল!', 'সরাসরি জমা রেকর্ড হয়েছে এবং মেম্বারের পার্সোনাল ফাইন্যান্সে সিঙ্ক হয়েছে।');
      onSuccess();
      onClose();
    } catch (error) {
      Alert.alert('ব্যর্থ হয়েছে', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl p-5 max-h-[88%]">
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-lg font-bold text-slate-900">সরাসরি ক্যাশ এন্ট্রি</Text>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text className="text-xs font-bold text-slate-600 mb-2">সদস্য নির্বাচন করুন</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
              {members.map((m) => {
                const active = (selectedUserId || members[0]?.userId) === m.userId;
                return (
                  <TouchableOpacity
                    key={m.userId}
                    onPress={() => setSelectedUserId(m.userId)}
                    className={`mr-2 px-4 py-2.5 rounded-xl border ${
                      active ? 'bg-teal-700 border-teal-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {m.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">জমার পরিমাণ (৳)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-lg font-bold text-slate-900 mb-4 min-h-[48px]"
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />

            <Text className="text-xs font-bold text-slate-600 mb-2">গ্রুপ ওয়ালেট</Text>
            <View className="flex-row gap-2 mb-4">
              {WALLETS.map((w) => (
                <TouchableOpacity
                  key={w}
                  onPress={() => setPaymentMethod(w)}
                  className={`flex-1 py-3 rounded-xl items-center border ${
                    paymentMethod === w
                      ? 'bg-teal-700 border-teal-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold uppercase ${
                      paymentMethod === w ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {w}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View className="flex-row items-center justify-between bg-slate-50 p-3.5 rounded-xl border border-slate-200 mb-4">
              <Text className="text-xs font-bold text-slate-700">
                বকেয়া থাকলে অটো লেট ফাইন প্রয়োগ করুন
              </Text>
              <Switch
                value={applyLateFine}
                onValueChange={setApplyLateFine}
                trackColor={{ false: '#CBD5E1', true: '#0F766E' }}
              />
            </View>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">নোট</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-5 min-h-[48px]"
              value={note}
              onChangeText={setNote}
            />

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row mb-4"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-done" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">এন্ট্রি কনফার্ম করুন</Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default DirectCashModal;
