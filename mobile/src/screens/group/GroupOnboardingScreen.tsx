import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { AppStackParamList } from '../../navigation/RootNavigator';

type Props = NativeStackScreenProps<AppStackParamList, 'GroupOnboarding'>;

const getCurrentYm = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const GroupOnboardingScreen: React.FC<Props> = ({ navigation, route }) => {
  const { refreshMe } = useAuth();
  const initialMode = route.params?.initialMode || 'JOIN';
  const [mode, setMode] = useState<'JOIN' | 'CREATE'>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  // Join State
  const [inviteCode, setInviteCode] = useState('');
  const [joiningStartMonth, setJoiningStartMonth] = useState(getCurrentYm());

  // Create State
  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('500');
  const [dueDayOfMonth, setDueDayOfMonth] = useState('10');
  const [lateFineEnabled, setLateFineEnabled] = useState(false);
  const [lateFineAmount, setLateFineAmount] = useState('20');
  const [targetGoal, setTargetGoal] = useState('50000');
  const [startMonth, setStartMonth] = useState(getCurrentYm());

  const handleJoinGroup = async () => {
    if (inviteCode.trim().length !== 6) {
      Alert.alert('সঠিক কোড দিন', '৬ অক্ষরের ভ্যালিড Invite Code দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post('/groups/join', {
        inviteCode: inviteCode.trim().toUpperCase(),
        joiningStartMonth: joiningStartMonth.trim(),
      });
      await refreshMe();
      Alert.alert('সফল!', response.data.message || 'গ্রুপে জয়েন সম্পন্ন হয়েছে।');
      navigation.goBack();
    } catch (error) {
      Alert.alert('সমস্যা হয়েছে', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || !(Number(monthlyAmount) > 0)) {
      Alert.alert('তথ্য প্রয়োজন', 'গ্রুপের নাম ও মাসিক জমার পরিমাণ দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post('/groups', {
        groupName: groupName.trim(),
        description: description.trim(),
        monthlyAmount: Number(monthlyAmount),
        dueDayOfMonth: Math.min(28, Math.max(1, Number(dueDayOfMonth) || 10)),
        lateFineEnabled,
        lateFineAmount: lateFineEnabled ? Number(lateFineAmount) || 0 : 0,
        startMonth: startMonth.trim(),
        targetGoal: Number(targetGoal) || 0,
      });
      await refreshMe();
      const created = response.data.data.group;
      Alert.alert(
        'গ্রুপ তৈরি হয়েছে!',
        `আপনার গ্রুপের Invite Code: ${created.inviteCode} (বন্ধুদের সাথে শেয়ার করুন)`
      );
      navigation.goBack();
    } catch (error) {
      Alert.alert('গ্রুপ তৈরি ব্যর্থ', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="flex-row items-center justify-between px-5 py-4 bg-white border-b border-slate-100">
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          className="p-2 -ml-2 min-h-[48px] justify-center"
        >
          <Ionicons name="close" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text className="text-lg font-bold text-slate-900">গ্রুপ তৈরি বা জয়েন</Text>
        <View className="w-8" />
      </View>

      <View className="flex-row mx-5 mt-4 bg-slate-200 rounded-xl p-1">
        <TouchableOpacity
          onPress={() => setMode('JOIN')}
          className={`flex-1 py-3 rounded-lg items-center ${
            mode === 'JOIN' ? 'bg-white shadow-sm' : ''
          }`}
        >
          <Text
            className={`font-bold text-sm ${
              mode === 'JOIN' ? 'text-teal-700' : 'text-slate-600'
            }`}
          >
            Invite Code দিয়ে জয়েন
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setMode('CREATE')}
          className={`flex-1 py-3 rounded-lg items-center ${
            mode === 'CREATE' ? 'bg-white shadow-sm' : ''
          }`}
        >
          <Text
            className={`font-bold text-sm ${
              mode === 'CREATE' ? 'text-teal-700' : 'text-slate-600'
            }`}
          >
            নতুন গ্রুপ তৈরি
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView className="flex-1 px-5 pt-5" keyboardShouldPersistTaps="handled">
        {mode === 'JOIN' ? (
          <View className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
            <Text className="text-base font-bold text-slate-900 mb-1">
              বন্ধুদের গ্রুপে জয়েন করুন
            </Text>
            <Text className="text-xs text-slate-500 mb-5">
              অ্যাডমিনের কাছ থেকে পাওয়া ৬ সংখ্যার ইনভাইট কোডটি দিন
            </Text>

            <Text className="text-sm font-semibold text-slate-700 mb-2">Invite Code</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-center text-2xl font-bold tracking-widest text-teal-800 uppercase mb-4 min-h-[56px]"
              placeholder="A7X9K2"
              placeholderTextColor="#94A3B8"
              maxLength={6}
              autoCapitalize="characters"
              value={inviteCode}
              onChangeText={setInviteCode}
            />

            <Text className="text-sm font-semibold text-slate-700 mb-2">
              জয়েনিং স্টার্ট মান্থ (YYYY-MM)
            </Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-6 min-h-[48px]"
              placeholder="2026-12"
              value={joiningStartMonth}
              onChangeText={setJoiningStartMonth}
            />

            <TouchableOpacity
              onPress={handleJoinGroup}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="enter-outline" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">গ্রুপে জয়েন করুন</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm mb-8">
            <Text className="text-base font-bold text-slate-900 mb-4">নতুন যৌথ ফান্ডের নিয়ম সেট করুন</Text>

            <Text className="text-sm font-semibold text-slate-700 mb-1.5">গ্রুপের নাম</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
              placeholder="যেমন: কলেজ ফ্রেন্ডস সেভিংস"
              value={groupName}
              onChangeText={setGroupName}
            />

            <Text className="text-sm font-semibold text-slate-700 mb-1.5">বিবরণ (ঐচ্ছিক)</Text>
            <TextInput
              className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 mb-4 min-h-[48px]"
              placeholder="ভবিষ্যৎ ট্যুর বা যৌথ বিনিয়োগ ফান্ড"
              value={description}
              onChangeText={setDescription}
            />

            <View className="flex-row gap-3 mb-4">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-slate-700 mb-1.5">মাসিক জমা (৳)</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                  keyboardType="numeric"
                  value={monthlyAmount}
                  onChangeText={setMonthlyAmount}
                />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-slate-700 mb-1.5">জমার শেষ তারিখ (১-২৮)</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                  keyboardType="numeric"
                  value={dueDayOfMonth}
                  onChangeText={setDueDayOfMonth}
                />
              </View>
            </View>

            <View className="flex-row gap-3 mb-4">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-slate-700 mb-1.5">শুরুর মাস (YYYY-MM)</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                  value={startMonth}
                  onChangeText={setStartMonth}
                />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-slate-700 mb-1.5">সেভিংস টার্গেট (৳)</Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                  keyboardType="numeric"
                  value={targetGoal}
                  onChangeText={setTargetGoal}
                />
              </View>
            </View>

            <View className="flex-row items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-200 mb-4">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-bold text-slate-800">লেট ফাইন (Late Fee) চালু</Text>
                <Text className="text-xs text-slate-500">
                  শেষ তারিখের পর জমা দিলে জরিমানা যোগ হবে
                </Text>
              </View>
              <Switch
                value={lateFineEnabled}
                onValueChange={setLateFineEnabled}
                trackColor={{ false: '#CBD5E1', true: '#0F766E' }}
              />
            </View>

            {lateFineEnabled && (
              <View className="mb-5">
                <Text className="text-sm font-semibold text-slate-700 mb-1.5">
                  লেট ফাইন পরিমাণ (৳)
                </Text>
                <TextInput
                  className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                  keyboardType="numeric"
                  value={lateFineAmount}
                  onChangeText={setLateFineAmount}
                />
              </View>
            )}

            <TouchableOpacity
              onPress={handleCreateGroup}
              disabled={submitting}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">গ্রুপ তৈরি করুন</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default GroupOnboardingScreen;
