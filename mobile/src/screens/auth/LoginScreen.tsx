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

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      Alert.alert('তথ্য প্রয়োজন', 'ইমেইল বা ফোন নম্বর এবং পাসওয়ার্ড দিন।');
      return;
    }

    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
    } catch (error) {
      Alert.alert('লগইন ব্যর্থ হয়েছে', (error as Error).message);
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
          className="px-6 py-8"
          keyboardShouldPersistTaps="handled"
        >
          <View className="items-center mb-8">
            <GroupSaverLogo size={84} variant="full" theme="light" />
          </View>

          <View className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
            <Text className="text-xl font-bold text-slate-900 mb-5">অ্যাকাউন্টে লগইন করুন</Text>

            <View className="mb-4">
              <Text className="text-sm font-semibold text-slate-700 mb-2">
                ইমেইল বা মোবাইল নম্বর
              </Text>
              <View className="flex-row items-center bg-slate-50 border border-slate-200 rounded-xl px-4 min-h-[48px]">
                <Ionicons name="person-outline" size={20} color="#64748B" />
                <TextInput
                  className="flex-1 ml-3 text-slate-900 text-base py-3"
                  placeholder="example@email.com অথবা 017XXXXXXXX"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={identifier}
                  onChangeText={setIdentifier}
                />
              </View>
            </View>

            <View className="mb-6">
              <Text className="text-sm font-semibold text-slate-700 mb-2">পাসওয়ার্ড</Text>
              <View className="flex-row items-center bg-slate-50 border border-slate-200 rounded-xl px-4 min-h-[48px]">
                <Ionicons name="lock-closed-outline" size={20} color="#64748B" />
                <TextInput
                  className="flex-1 ml-3 text-slate-900 text-base py-3"
                  placeholder="আপনার পাসওয়ার্ড দিন"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  className="p-2"
                  accessibilityLabel="Toggle password visibility"
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#64748B"
                  />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              onPress={handleLogin}
              disabled={submitting}
              activeOpacity={0.85}
              className="bg-teal-700 rounded-xl min-h-[52px] items-center justify-center flex-row"
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={20} color="#FFFFFF" />
                  <Text className="text-white font-bold text-base ml-2">লগইন করুন</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <View className="flex-row justify-center items-center mt-6">
            <Text className="text-slate-600 text-sm">নতুন অ্যাকাউন্ট খুলতে চান?</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('Register')}
              className="ml-2 py-2 px-3"
            >
              <Text className="text-teal-700 font-bold text-sm">রেজিস্ট্রেশন করুন</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default LoginScreen;
