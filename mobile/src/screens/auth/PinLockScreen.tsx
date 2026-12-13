import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '../../context/AuthContext';
import GroupSaverLogo from '../../components/common/GroupSaverLogo';

const KEYPAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
];

const PinLockScreen: React.FC = () => {
  const { user, verifyPin, unlockWithBiometric, logout } = useAuth();
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    const checkBiometrics = async () => {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      const enabled = Boolean(user?.biometricEnabled && compatible && enrolled);
      setBiometricAvailable(enabled);
      if (enabled) {
        triggerBiometric();
      }
    };
    checkBiometrics();
  }, [user?.biometricEnabled]);

  const triggerBiometric = async () => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Group Saver আনলক করুন',
        fallbackLabel: '৪ সংখ্যার PIN ব্যবহার করুন',
      });
      if (result.success) {
        unlockWithBiometric();
      }
    } catch {
      // User can continue with 4-digit PIN
    }
  };

  const handleDigitPress = async (key: string) => {
    if (verifying) return;
    if (key === 'bio') {
      if (biometricAvailable) {
        await triggerBiometric();
      }
      return;
    }
    if (key === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }

    const nextPin = `${pin}${key}`.slice(0, 4);
    setPin(nextPin);

    if (nextPin.length === 4) {
      setVerifying(true);
      try {
        await verifyPin(nextPin);
      } catch (error) {
        Alert.alert('ভুল PIN', (error as Error).message);
        setPin('');
      } finally {
        setVerifying(false);
      }
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-900 justify-between px-6 py-8">
      <View className="items-center mt-6">
        <View className="mb-4">
          <GroupSaverLogo size={72} variant="icon" theme="dark" />
        </View>
        <Text className="text-xs font-bold uppercase tracking-widest text-emerald-400 mb-1">
          Group Saver
        </Text>
        <Text className="text-2xl font-bold text-white">স্বাগতম, {user?.name}</Text>
        <Text className="text-slate-300 text-sm mt-1">
          অ্যাপ আনলক করতে ৪ সংখ্যার PIN দিন
        </Text>

        <View className="flex-row gap-4 mt-8">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <View
                key={idx}
                className={`w-5 h-5 rounded-full border-2 ${
                  filled ? 'bg-emerald-400 border-emerald-400' : 'border-slate-600 bg-transparent'
                }`}
              />
            );
          })}
        </View>

        {verifying && (
          <View className="mt-4">
            <ActivityIndicator color="#99F6E4" />
          </View>
        )}
      </View>

      <View className="mb-4">
        {KEYPAD.map((row, rowIdx) => (
          <View key={rowIdx} className="flex-row justify-around mb-4">
            {row.map((key) => {
              if (key === 'bio' && !biometricAvailable) {
                return <View key={key} className="w-20 h-16" />;
              }
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => handleDigitPress(key)}
                  activeOpacity={0.7}
                  className="w-20 h-16 rounded-2xl bg-slate-800 border border-slate-700 items-center justify-center"
                >
                  {key === 'del' ? (
                    <Ionicons name="backspace-outline" size={26} color="#FFFFFF" />
                  ) : key === 'bio' ? (
                    <Ionicons name="finger-print" size={28} color="#34D399" />
                  ) : (
                    <Text className="text-2xl font-bold text-white">{key}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}

        <TouchableOpacity
          onPress={logout}
          className="items-center py-3 mt-2"
        >
          <Text className="text-teal-200 font-semibold text-sm">
            ভিন্ন অ্যাকাউন্ট দিয়ে লগইন করুন
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export default PinLockScreen;
