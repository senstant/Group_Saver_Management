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

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type ToolMode = 'BUCKET' | 'BUDGET' | 'DEBT_BILL';

const BucketAndBudgetModal: React.FC<Props> = ({ visible, onClose, onSuccess }) => {
  const [mode, setMode] = useState<ToolMode>('BUCKET');
  const [titleOrCategory, setTitleOrCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [recordType, setRecordType] = useState<'I_OWE' | 'OWED_TO_ME' | 'RECURRING_BILL'>(
    'RECURRING_BILL'
  );
  const [dueDayOfMonth, setDueDayOfMonth] = useState('5');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const numericAmount = Number(amount);
    if (!titleOrCategory.trim() || !(numericAmount > 0)) {
      Alert.alert('তথ্য প্রয়োজন', 'নাম/ক্যাটাগরি এবং সঠিক টাকার পরিমাণ দিন।');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'BUCKET') {
        await api.post('/personal/buckets', {
          title: titleOrCategory.trim(),
          targetAmount: numericAmount,
        });
        Alert.alert('সফল', 'পার্সোনাল সেভিংস গোল তৈরি হয়েছে।');
      } else if (mode === 'BUDGET') {
        await api.put('/personal/budgets', {
          category: titleOrCategory.trim(),
          limitAmount: numericAmount,
          alertThresholdPercent: 80,
        });
        Alert.alert('সফল', 'মাসিক বাজেট সেট হয়েছে (৮০% অতিক্রমে অ্যালার্ট পাবেন)।');
      } else {
        await api.post('/personal/debts-bills', {
          recordType,
          personOrVendor: titleOrCategory.trim(),
          amount: numericAmount,
          dueDayOfMonth: recordType === 'RECURRING_BILL' ? Number(dueDayOfMonth) || 5 : undefined,
          dueDate: recordType !== 'RECURRING_BILL' ? new Date().toISOString() : undefined,
          isRecurring: recordType === 'RECURRING_BILL',
          note: note.trim(),
        });
        Alert.alert('সফল', 'দেনা-পাওনা / বিল রিমাইন্ডার সংরক্ষিত হয়েছে।');
      }

      setTitleOrCategory('');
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

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl p-5 max-h-[88%]">
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-lg font-bold text-slate-900">গোল, বাজেট ও বিল সেটআপ</Text>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View className="flex-row gap-2 mb-4">
              {[
                { key: 'BUCKET', label: 'সেভিংস গোল' },
                { key: 'BUDGET', label: 'মাসিক বাজেট' },
                { key: 'DEBT_BILL', label: 'দেনা / বিল' },
              ].map((m) => (
                <TouchableOpacity
                  key={m.key}
                  onPress={() => setMode(m.key as ToolMode)}
                  className={`flex-1 py-2.5 rounded-xl items-center border ${
                    mode === m.key
                      ? 'bg-teal-700 border-teal-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      mode === m.key ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {mode === 'DEBT_BILL' && (
              <View className="flex-row gap-2 mb-4">
                {[
                  { key: 'RECURRING_BILL', label: 'মাসিক বিল' },
                  { key: 'I_OWE', label: 'আমি দেব (I Owe)' },
                  { key: 'OWED_TO_ME', label: 'আমি পাব (Owed)' },
                ].map((rt) => (
                  <TouchableOpacity
                    key={rt.key}
                    onPress={() =>
                      setRecordType(rt.key as 'I_OWE' | 'OWED_TO_ME' | 'RECURRING_BILL')
                    }
                    className={`flex-1 py-2.5 rounded-xl items-center border ${
                      recordType === rt.key
                        ? 'bg-slate-900 border-slate-900'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        recordType === rt.key ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      {rt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <Text className="text-xs font-bold text-slate-600 mb-1.5">
              {mode === 'BUCKET'
                ? 'গোলের নাম (যেমন: ল্যাপটপ কেনা)'
                : mode === 'BUDGET'
                ? 'খরচের ক্যাটাগরি (যেমন: খাবার)'
                : 'ব্যক্তি বা বিলের নাম (যেমন: ইন্টারনেট বিল)'}
            </Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
              placeholder="নাম লিখুন"
              value={titleOrCategory}
              onChangeText={setTitleOrCategory}
            />

            <Text className="text-xs font-bold text-slate-600 mb-1.5">
              {mode === 'BUCKET' ? 'টার্গেট পরিমাণ (৳)' : 'টাকার পরিমাণ (৳)'}
            </Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-lg font-bold text-slate-900 mb-4 min-h-[48px]"
              keyboardType="numeric"
              placeholder="5000"
              value={amount}
              onChangeText={setAmount}
            />

            {mode === 'DEBT_BILL' && recordType === 'RECURRING_BILL' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-1.5">
                  প্রতি মাসের রিমাইন্ডার তারিখ (১-২৮)
                </Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
                  keyboardType="numeric"
                  value={dueDayOfMonth}
                  onChangeText={setDueDayOfMonth}
                />
              </>
            )}

            {mode === 'DEBT_BILL' && (
              <>
                <Text className="text-xs font-bold text-slate-600 mb-1.5">নোট (ঐচ্ছিক)</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
                  placeholder="বিস্তারিত"
                  value={note}
                  onChangeText={setNote}
                />
              </>
            )}

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center mb-4"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-white font-bold text-base">সংরক্ষণ করুন</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default BucketAndBudgetModal;
