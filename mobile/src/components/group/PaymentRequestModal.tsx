import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import api from '../../services/api';
import { WalletType } from '../../types';

interface Props {
  visible: boolean;
  groupId: string;
  defaultAmount: number;
  suggestedMonths: string[];
  onClose: () => void;
  onSuccess: () => void;
}

const METHODS: Array<{ key: WalletType; label: string }> = [
  { key: 'bkash', label: 'bKash' },
  { key: 'nagad', label: 'Nagad' },
  { key: 'bank', label: 'Bank' },
  { key: 'cash', label: 'Cash' },
];

const PaymentRequestModal: React.FC<Props> = ({
  visible,
  groupId,
  defaultAmount,
  suggestedMonths,
  onClose,
  onSuccess,
}) => {
  const [amount, setAmount] = useState(String(defaultAmount || 500));
  const [paymentMethod, setPaymentMethod] = useState<WalletType>('bkash');
  const [externalTrxId, setExternalTrxId] = useState('');
  const [forMonthsText, setForMonthsText] = useState(suggestedMonths.join(', '));
  const [paymentDateText, setPaymentDateText] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState('');
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofMime, setProofMime] = useState<string>('image/jpeg');
  const [submitting, setSubmitting] = useState(false);

  const pickScreenshot = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('অনুমতি প্রয়োজন', 'স্ক্রিনশট আপলোড করতে গ্যালারি ব্যবহারের অনুমতি দিন।');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.75,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setProofUri(asset.uri);
      setProofMime(asset.mimeType || 'image/jpeg');
    }
  };

  const handleSubmit = async () => {
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      Alert.alert('সঠিক পরিমাণ দিন', 'টাকার পরিমাণ ০-এর বেশি হতে হবে।');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('amount', String(numericAmount));
      formData.append('paymentMethod', paymentMethod);
      if (externalTrxId.trim()) {
        formData.append('externalTrxId', externalTrxId.trim());
      }
      if (forMonthsText.trim()) {
        formData.append('forMonths', forMonthsText.trim());
      }
      const parsedDate = paymentDateText.trim()
        ? new Date(`${paymentDateText.trim()}T12:00:00.000Z`).toISOString()
        : new Date().toISOString();
      formData.append('paymentDate', parsedDate);
      if (note.trim()) {
        formData.append('note', note.trim());
      }

      if (proofUri) {
        const ext = proofMime.includes('png') ? 'png' : 'jpg';
        formData.append('proofImage', {
          uri: proofUri,
          name: `payment_proof_${Date.now()}.${ext}`,
          type: proofMime,
        } as unknown as Blob);
      }

      await api.post(`/groups/${groupId}/transactions/request`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      Alert.alert('রিকোয়েস্ট পাঠানো হয়েছে', 'অ্যাডমিন যাচাই করে Approve করলে ব্যালেন্স আপডেট হবে।');
      setExternalTrxId('');
      setNote('');
      setProofUri(null);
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
            <Text className="text-lg font-bold text-slate-900">টাকা জমার রিকোয়েস্ট পাঠান</Text>
            <TouchableOpacity onPress={onClose} className="p-2">
              <Ionicons name="close" size={24} color="#475569" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text className="text-xs font-bold text-slate-600 mb-1.5">জমার পরিমাণ (৳)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-lg font-bold text-slate-900 mb-4 min-h-[48px]"
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />

            <Text className="text-xs font-bold text-slate-600 mb-2">পেমেন্ট মাধ্যম</Text>
            <View className="flex-row gap-2 mb-4">
              {METHODS.map((m) => (
                <TouchableOpacity
                  key={m.key}
                  onPress={() => setPaymentMethod(m.key)}
                  className={`flex-1 py-3 rounded-xl items-center border ${
                    paymentMethod === m.key
                      ? 'bg-teal-700 border-teal-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      paymentMethod === m.key ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">
              ট্রানজেকশন আইডি / TrxID (ঐচ্ছিক)
            </Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
              placeholder="যেমন: BKA928374X"
              value={externalTrxId}
              onChangeText={setExternalTrxId}
            />

            <View className="flex-row gap-3 mb-4">
              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-600 mb-1.5">কোন মাসের টাকা</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-3 text-slate-900 min-h-[48px]"
                  placeholder="2026-12"
                  value={forMonthsText}
                  onChangeText={setForMonthsText}
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-600 mb-1.5">পেমেন্টের তারিখ</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-3 text-slate-900 min-h-[48px]"
                  placeholder="YYYY-MM-DD"
                  value={paymentDateText}
                  onChangeText={setPaymentDateText}
                />
              </View>
            </View>

            <Text className="text-xs font-bold text-slate-600 mb-1.5">নোট (ঐচ্ছিক)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
              placeholder="যেকোনো মন্তব্য লিখুন"
              value={note}
              onChangeText={setNote}
            />

            <Text className="text-xs font-bold text-slate-600 mb-2">
              পেমেন্ট স্ক্রিনশট (ImgBB-তে আপলোড হবে)
            </Text>
            <TouchableOpacity
              onPress={pickScreenshot}
              className="border-2 border-dashed border-teal-300 bg-teal-50/60 rounded-2xl p-4 items-center justify-center mb-5"
            >
              {proofUri ? (
                <View className="items-center w-full">
                  <Image
                    source={{ uri: proofUri }}
                    className="w-full h-40 rounded-xl mb-2"
                    resizeMode="cover"
                  />
                  <Text className="text-teal-700 font-bold text-xs">
                    স্ক্রিনশট পরিবর্তন করতে ট্যাপ করুন
                  </Text>
                </View>
              ) : (
                <View className="items-center py-2">
                  <Ionicons name="cloud-upload-outline" size={30} color="#0F766E" />
                  <Text className="text-teal-800 font-bold text-sm mt-1">
                    গ্যালারি থেকে স্ক্রিনশট সিলেক্ট করুন
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row mb-4"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="send" size={18} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">রিকোয়েস্ট পাঠান</Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default PaymentRequestModal;
