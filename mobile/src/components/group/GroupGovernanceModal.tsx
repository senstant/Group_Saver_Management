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
import { GroupRole, WalletType } from '../../types';

interface Props {
  visible: boolean;
  groupId: string;
  myRole: GroupRole;
  onClose: () => void;
  onSuccess: () => void;
}

const WALLETS: WalletType[] = ['cash', 'bkash', 'nagad', 'bank'];

const GroupGovernanceModal: React.FC<Props> = ({
  visible,
  groupId,
  myRole,
  onClose,
  onSuccess,
}) => {
  const isAdmin = myRole === 'ADMIN';
  const [actionType, setActionType] = useState<'WITHDRAWAL' | 'PROFIT_SPLIT' | 'LOAN'>(
    isAdmin ? 'WITHDRAWAL' : 'LOAN'
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [sourceWallet, setSourceWallet] = useState<WalletType>('cash');
  const [isLoss, setIsLoss] = useState(false);
  const [installmentsCount, setInstallmentsCount] = useState('3');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !description.trim()) {
      Alert.alert('তথ্য প্রয়োজন', 'সঠিক পরিমাণ ও বিবরণ দিন।');
      return;
    }

    setSubmitting(true);
    try {
      if (actionType === 'LOAN') {
        await api.post(`/groups/${groupId}/loans/request`, {
          principalAmount: numericAmount,
          installmentsCount: Number(installmentsCount) || 3,
          sourceWallet,
          reason: description.trim(),
        });
        Alert.alert('সফল', 'মাইক্রো-লোন রিকোয়েস্ট পাঠানো হয়েছে।');
      } else {
        if (!title.trim()) {
          Alert.alert('শিরোনাম দিন', 'প্রোপোজালের একটি সংক্ষিপ্ত শিরোনাম দিন।');
          setSubmitting(false);
          return;
        }
        await api.post(`/groups/${groupId}/proposals`, {
          type: actionType,
          title: title.trim(),
          description: description.trim(),
          amount: numericAmount,
          sourceWallet,
          isLoss: actionType === 'PROFIT_SPLIT' ? isLoss : false,
        });
        Alert.alert('সফল', 'ভোটিং পোল তৈরি হয়ে সব মেম্বারের কাছে পাঠানো হয়েছে।');
      }

      setTitle('');
      setDescription('');
      setAmount('');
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
        <View className="bg-white rounded-t-3xl p-5 max-h-[90%]">
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-lg font-bold text-slate-900">প্রোপোজাল / ইমার্জেন্সি লোন</Text>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View className="flex-row gap-2 mb-4">
              {isAdmin && (
                <>
                  <TouchableOpacity
                    onPress={() => setActionType('WITHDRAWAL')}
                    className={`flex-1 py-2.5 rounded-xl items-center border ${
                      actionType === 'WITHDRAWAL'
                        ? 'bg-teal-700 border-teal-700'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        actionType === 'WITHDRAWAL' ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      খরচ (Vote)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setActionType('PROFIT_SPLIT')}
                    className={`flex-1 py-2.5 rounded-xl items-center border ${
                      actionType === 'PROFIT_SPLIT'
                        ? 'bg-teal-700 border-teal-700'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        actionType === 'PROFIT_SPLIT' ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      লাভ/ক্ষতি বণ্টন
                    </Text>
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity
                onPress={() => setActionType('LOAN')}
                className={`flex-1 py-2.5 rounded-xl items-center border ${
                  actionType === 'LOAN'
                    ? 'bg-teal-700 border-teal-700'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    actionType === 'LOAN' ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  জরুরি লোন
                </Text>
              </TouchableOpacity>
            </View>

            {actionType !== 'LOAN' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-1.5">শিরোনাম</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
                  placeholder={
                    actionType === 'WITHDRAWAL'
                      ? 'যেমন: সাজেক ট্যুর খরচ'
                      : 'যেমন: ব্যাংক ডিপিএস মুনাফা বণ্টন'
                  }
                  value={title}
                  onChangeText={setTitle}
                />
              </>
            )}

            <Text className="text-xs font-bold text-slate-600 mb-1.5">টাকার পরিমাণ (৳)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-lg font-bold text-slate-900 mb-4 min-h-[48px]"
              keyboardType="numeric"
              placeholder="5000"
              value={amount}
              onChangeText={setAmount}
            />

            {actionType === 'LOAN' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-1.5">মোট কিস্তি সংখ্যা</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
                  keyboardType="numeric"
                  value={installmentsCount}
                  onChangeText={setInstallmentsCount}
                />
              </>
            )}

            {actionType === 'PROFIT_SPLIT' && (
              <View className="flex-row items-center justify-between bg-rose-50 p-3.5 rounded-xl border border-rose-200 mb-4">
                <Text className="text-xs font-bold text-rose-800">এটি কি বিনিয়োগের ক্ষতি (Loss)?</Text>
                <Switch
                  value={isLoss}
                  onValueChange={setIsLoss}
                  trackColor={{ false: '#CBD5E1', true: '#DC2626' }}
                />
              </View>
            )}

            <Text className="text-xs font-bold text-slate-600 mb-2">ফান্ড ওয়ালেট</Text>
            <View className="flex-row gap-2 mb-4">
              {WALLETS.map((w) => (
                <TouchableOpacity
                  key={w}
                  onPress={() => setSourceWallet(w)}
                  className={`flex-1 py-3 rounded-xl items-center border ${
                    sourceWallet === w
                      ? 'bg-teal-700 border-teal-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold uppercase ${
                      sourceWallet === w ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {w}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">বিস্তারিত বিবরণ</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-5 min-h-[72px]"
              multiline
              placeholder="কারণ বা বিস্তারিত তথ্য লিখুন"
              value={description}
              onChangeText={setDescription}
            />

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row mb-4"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-white font-bold text-base">
                  {actionType === 'LOAN' ? 'লোন রিকোয়েস্ট পাঠান' : 'ভোটিং পোল চালু করুন'}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default GroupGovernanceModal;
