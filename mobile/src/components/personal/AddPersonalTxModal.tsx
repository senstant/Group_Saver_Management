import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { useOffline } from '../../context/OfflineContext';
import { WalletType } from '../../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const WALLETS: WalletType[] = ['cash', 'bkash', 'nagad', 'bank'];

const EXPENSE_CATEGORIES = ['খাবার', 'যাতায়াত', 'বিল', 'শপিং', 'স্বাস্থ্য', 'অন্যান্য'];
const INCOME_CATEGORIES = ['বেতন', 'টিউশনি', 'ফ্রিল্যান্সিং', 'ব্যবসা', 'উপহার'];

const AddPersonalTxModal: React.FC<Props> = ({ visible, onClose, onSuccess }) => {
  const { isOnline, enqueueTransaction } = useOffline();
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [category, setCategory] = useState('খাবার');
  const [wallet, setWallet] = useState<WalletType>('cash');
  const [toWallet, setToWallet] = useState<WalletType>('bkash');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleTypeChange = (nextType: 'expense' | 'income' | 'transfer') => {
    setType(nextType);
    if (nextType === 'income') setCategory('বেতন');
    else if (nextType === 'expense') setCategory('খাবার');
    else setCategory('ওয়ালেট ট্রান্সফার');
  };

  const handleSubmit = async () => {
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !category.trim()) {
      Alert.alert('তথ্য প্রয়োজন', 'সঠিক টাকার পরিমাণ ও ক্যাটাগরি দিন।');
      return;
    }
    if (type === 'transfer' && wallet === toWallet) {
      Alert.alert('ওয়ালেট পরিবর্তন করুন', 'ট্রান্সফারের জন্য দুটি ভিন্ন ওয়ালেট বেছে নিন।');
      return;
    }

    setSubmitting(true);
    try {
      if (!isOnline) {
        await enqueueTransaction({
          type,
          category: category.trim(),
          wallet,
          toWallet: type === 'transfer' ? toWallet : null,
          amount: numericAmount,
          note: note.trim(),
        });
        Alert.alert(
          'অফলাইনে সংরক্ষিত',
          'ইন্টারনেট সংযোগ না থাকায় এন্ট্রিটি লোকাল কিউতে সেভ হয়েছে। নেট ফিরলে অটো-সিঙ্ক হবে।'
        );
      } else {
        const res = await api.post('/personal/transactions', {
          type,
          category: category.trim(),
          wallet,
          toWallet: type === 'transfer' ? toWallet : null,
          amount: numericAmount,
          note: note.trim(),
          date: new Date().toISOString(),
        });

        const alertInfo = res.data?.data?.budgetAlert;
        if (alertInfo) {
          Alert.alert(
            alertInfo.level === 'EXCEEDED_100'
              ? 'বাজেট অতিক্রম করেছে!'
              : 'বাজেট ওয়ার্নিং (৮০%+)',
            `${category.trim()} ক্যাটাগরিতে আপনার মাসিক বাজেটের ${Math.round(
              alertInfo.percentUsed
            )}% খরচ হয়ে গেছে।`
          );
        }
      }

      setAmount('');
      setNote('');
      onSuccess();
      onClose();
    } catch (error) {
      Alert.alert('ব্যর্থ হয়েছে', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const quickCategories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl p-5 max-h-[90%]">
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center">
              <Text className="text-lg font-bold text-slate-900">নতুন ব্যক্তিগত লেনদেন</Text>
              {!isOnline && (
                <View className="ml-2 px-2 py-0.5 rounded-full bg-amber-100">
                  <Text className="text-[10px] font-bold text-amber-800">অফলাইন</Text>
                </View>
              )}
            </View>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View className="flex-row gap-2 mb-4">
              {[
                { key: 'expense', label: 'খরচ (Expense)' },
                { key: 'income', label: 'আয় (Income)' },
                { key: 'transfer', label: 'ট্রান্সফার' },
              ].map((t) => {
                const active = type === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    onPress={() => handleTypeChange(t.key as 'expense' | 'income' | 'transfer')}
                    className={`flex-1 py-3 rounded-xl items-center border ${
                      active ? 'bg-slate-900 border-slate-900' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">টাকার পরিমাণ (৳)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-2xl font-bold text-slate-900 mb-4 min-h-[54px]"
              keyboardType="numeric"
              placeholder="0"
              value={amount}
              onChangeText={setAmount}
            />

            {type !== 'transfer' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-2">ক্যাটাগরি</Text>
                <View className="flex-row flex-wrap gap-2 mb-3">
                  {quickCategories.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setCategory(cat)}
                      className={`px-3.5 py-2 rounded-full border ${
                        category === cat
                          ? 'bg-teal-700 border-teal-700'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          category === cat ? 'text-white' : 'text-slate-700'
                        }`}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 mb-4 min-h-[46px]"
                  placeholder="কাস্টম ক্যাটাগরি"
                  value={category}
                  onChangeText={setCategory}
                />
              </>
            )}

            <Text className="text-xs font-bold text-slate-600 mb-2">
              {type === 'transfer' ? 'কোন ওয়ালেট থেকে' : 'ওয়ালেট নির্বাচন'}
            </Text>
            <View className="flex-row gap-2 mb-4">
              {WALLETS.map((w) => (
                <TouchableOpacity
                  key={w}
                  onPress={() => setWallet(w)}
                  className={`flex-1 py-3 rounded-xl items-center border ${
                    wallet === w ? 'bg-teal-700 border-teal-700' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold uppercase ${
                      wallet === w ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {w}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {type === 'transfer' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-2">কোন ওয়ালেটে যাবে</Text>
                <View className="flex-row gap-2 mb-4">
                  {WALLETS.map((w) => (
                    <TouchableOpacity
                      key={w}
                      onPress={() => setToWallet(w)}
                      className={`flex-1 py-3 rounded-xl items-center border ${
                        toWallet === w
                          ? 'bg-slate-900 border-slate-900'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold uppercase ${
                          toWallet === w ? 'text-white' : 'text-slate-700'
                        }`}
                      >
                        {w}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <Text className="text-xs font-bold text-slate-600 mb-1.5">নোট (ঐচ্ছিক)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-5 min-h-[48px]"
              placeholder="খরচ বা আয়ের বিবরণ লিখুন"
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
                  <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">
                    {isOnline ? 'সেভ করুন' : 'অফলাইন কিউতে সেভ করুন'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default AddPersonalTxModal;
