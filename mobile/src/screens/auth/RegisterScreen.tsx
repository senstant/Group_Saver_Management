import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList } from '../../navigation/RootNavigator';
import GroupSaverLogo from '../../components/common/GroupSaverLogo';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    if (!name.trim() || !phone.trim() || !email.trim() || password.length < 6) {
      Alert.alert(
        'তথ্য যাচাই করুন',
        'সঠিক নাম, ফোন নম্বর, ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
      );
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
    } catch (error) {
      Alert.alert('রেজিস্ট্রেশন ব্যর্থ', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
          className="px-6 py-6"
          keyboardShouldPersistTaps="handled"
        >
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            className="flex-row items-center mb-3 py-2 self-start"
          >
            <Ionicons name="arrow-back" size={22} color="#0F766E" />
            <Text className="text-teal-700 font-semibold ml-1 text-base">লগইনে ফিরে যান</Text>
          </TouchableOpacity>

          <View className="items-center mb-5">
            <GroupSaverLogo size={64} variant="full" theme="light" showTagline={false} />
          </View>

          <View className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
            <Text className="text-2xl font-bold text-slate-900">নতুন অ্যাকাউন্ট তৈরি</Text>
            <Text className="text-sm text-slate-500 mt-1 mb-5">
              Group Saver-এ যৌথ ফান্ড ও পার্সোনাল হিসাব একসাথে পরিচালনা করুন
            </Text>

            <View className="mb-4">
              <Text className="text-sm font-semibold text-slate-700 mb-1.5">পূর্ণ নাম</Text>
              <TextInput
                className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                placeholder="যেমন: হাসান মাহমুদ"
                placeholderTextColor="#94A3B8"
                value={name}
                onChangeText={setName}
              />
            </View>

            <View className="mb-4">
              <Text className="text-sm font-semibold text-slate-700 mb-1.5">মোবাইল নম্বর</Text>
              <TextInput
                className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                placeholder="017XXXXXXXX"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
            </View>

            <View className="mb-4">
              <Text className="text-sm font-semibold text-slate-700 mb-1.5">ইমেইল</Text>
              <TextInput
                className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                placeholder="hasan@example.com"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            </View>

            <View className="mb-6">
              <Text className="text-sm font-semibold text-slate-700 mb-1.5">
                পাসওয়ার্ড (সর্বনিম্ন ৬ অক্ষর)
              </Text>
              <TextInput
                className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 min-h-[48px]"
                placeholder="শক্তিশালী পাসওয়ার্ড দিন"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </View>

            <TouchableOpacity
              onPress={handleRegister}
              disabled={submitting}
              activeOpacity={0.85}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="person-add-outline" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">অ্যাকাউন্ট খুলুন</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default RegisterScreen;
