import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { GroupSummary } from '../../types';
import { AppStackParamList } from '../../navigation/RootNavigator';
import AdminPanelModal from '../../components/profile/AdminPanelModal';
import NotificationInboxModal from '../../components/profile/NotificationInboxModal';

const ProfileSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { user, hasPinLock, activeGroupId, setActiveGroupId, setPinLock, refreshMe, logout } =
    useAuth();

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(user?.name || '');

  const [pinInput, setPinInput] = useState('');
  const [showPinForm, setShowPinForm] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showInboxModal, setShowInboxModal] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const [groupsRes, notifRes] = await Promise.all([
        api.get('/groups/my-groups'),
        api.get('/notifications?limit=1'),
      ]);
      setGroups(groupsRes.data.data.groups || []);
      setUnreadCount(notifRes.data.data.unreadCount || 0);
    } catch {
      // Non-blocking overview refresh
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, activeGroupId]);

  const activeGroup =
    groups.find((g) => g.groupId === activeGroupId) || (groups.length > 0 ? groups[0] : null);

  const handleSaveName = async () => {
    if (!nameInput.trim()) return;
    try {
      await api.patch('/auth/profile', { name: nameInput.trim() });
      await refreshMe();
      setEditingName(false);
      Alert.alert('সফল', 'প্রোফাইল নাম আপডেট হয়েছে।');
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleToggleBiometric = async (enabled: boolean) => {
    try {
      await api.patch('/auth/profile', { biometricEnabled: enabled });
      await refreshMe();
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    }
  };

  const handleSavePin = async () => {
    if (!/^\d{4}$/.test(pinInput)) {
      Alert.alert('ভুল ফরম্যাট', 'ঠিক ৪ সংখ্যার ডিজিট দিয়ে PIN সেট করুন।');
      return;
    }
    setSavingPin(true);
    try {
      await setPinLock(pinInput);
      setPinInput('');
      setShowPinForm(false);
      Alert.alert('সুরক্ষিত', '৪ সংখ্যার PIN Lock সক্রিয় হয়েছে।');
    } catch (error) {
      Alert.alert('ব্যর্থ', (error as Error).message);
    } finally {
      setSavingPin(false);
    }
  };

  const handleCloudBackup = async () => {
    setBackingUp(true);
    try {
      const res = await api.post('/auth/cloud-backup');
      const counts = res.data.data.snapshotCounts;
      await refreshMe();
      Alert.alert(
        'ক্লাউড ব্যাকআপ সম্পন্ন',
        `ব্যক্তিগত লেনদেন: ${counts.personalTransactions}, গোল: ${counts.savingsBuckets}, বাজেট: ${counts.monthlyBudgets}, বিল: ${counts.debtsAndBills}`
      );
    } catch (error) {
      Alert.alert('ব্যাকআপ ব্যর্থ', (error as Error).message);
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadOverview();
            }}
          />
        }
        contentContainerStyle={{ paddingBottom: 36 }}
      >
        <View className="px-5 pt-3 pb-3 flex-row items-center justify-between">
          <Text className="text-2xl font-bold text-slate-900">প্রোফাইল ও সেটিংস</Text>
          <TouchableOpacity
            onPress={() => setShowInboxModal(true)}
            className="bg-white border border-slate-200 p-2.5 rounded-xl relative min-h-[44px] min-w-[44px] items-center justify-center"
          >
            <Ionicons name="notifications-outline" size={20} color="#0F172A" />
            {unreadCount > 0 && (
              <View className="absolute -top-1 -right-1 bg-rose-600 rounded-full px-1.5 py-0.5">
                <Text className="text-white text-[10px] font-bold">{unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* User Profile Card */}
        <View className="mx-5 bg-white rounded-2xl p-4 border border-slate-100 mb-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <View className="w-12 h-12 rounded-2xl bg-teal-700 items-center justify-center mr-3">
                <Text className="text-white text-lg font-bold">
                  {(user?.name || 'U').slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-base font-bold text-slate-900">{user?.name}</Text>
                <Text className="text-xs text-slate-500">{user?.phone}</Text>
                <Text className="text-xs text-slate-500">{user?.email}</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                setNameInput(user?.name || '');
                setEditingName((prev) => !prev);
              }}
              className="bg-slate-100 px-3 py-2 rounded-xl"
            >
              <Text className="text-xs font-bold text-slate-700">এডিট</Text>
            </TouchableOpacity>
          </View>

          {editingName && (
            <View className="flex-row items-center gap-2 mt-3 pt-3 border-t border-slate-100">
              <TextInput
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 min-h-[44px]"
                value={nameInput}
                onChangeText={setNameInput}
              />
              <TouchableOpacity
                onPress={handleSaveName}
                className="bg-teal-700 px-4 py-2.5 rounded-xl"
              >
                <Text className="text-white text-xs font-bold">সেভ</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Multi-Group Switcher */}
        <View className="mx-5 bg-white rounded-2xl p-4 border border-slate-100 mb-4">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-base font-bold text-slate-900">মাল্টি-গ্রুপ সুইচার</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('GroupOnboarding', { initialMode: 'JOIN' })}
              className="bg-teal-50 px-3 py-1.5 rounded-lg"
            >
              <Text className="text-teal-800 text-xs font-bold">+ তৈরি / জয়েন</Text>
            </TouchableOpacity>
          </View>

          {groups.length === 0 ? (
            <Text className="text-xs text-slate-500">আপনি এখনও কোনো গ্রুপে যুক্ত হননি।</Text>
          ) : (
            groups.map((g) => {
              const isSelected = activeGroup?.groupId === g.groupId;
              return (
                <TouchableOpacity
                  key={g.groupId}
                  onPress={async () => {
                    await setActiveGroupId(g.groupId);
                    Alert.alert('গ্রুপ পরিবর্তিত', `এখন সক্রিয় গ্রুপ: ${g.groupName}`);
                  }}
                  className={`p-3 rounded-xl border mb-2 flex-row items-center justify-between ${
                    isSelected ? 'bg-teal-50 border-teal-300' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-slate-900">{g.groupName}</Text>
                    <Text className="text-xs text-slate-500">
                      রোল: {g.myRole} • কোড: {g.inviteCode}
                    </Text>
                  </View>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={22} color="#0F766E" />
                  )}
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* Admin / Co-Admin Management Panel */}
        {activeGroup && (activeGroup.myRole === 'ADMIN' || activeGroup.myRole === 'CO_ADMIN') && (
          <View className="mx-5 bg-teal-900 rounded-2xl p-4 mb-4">
            <Text className="text-white font-bold text-base">Group Admin Panel</Text>
            <Text className="text-teal-200 text-xs mt-0.5 mb-3">
              {activeGroup.groupName} — নিয়ম পরিবর্তন, ওয়ালেট আপডেট, রোল ও এক্সিট সেটেলমেন্ট
            </Text>
            <TouchableOpacity
              onPress={() => setShowAdminModal(true)}
              className="bg-teal-700 border border-teal-500 rounded-xl py-3 items-center flex-row justify-center"
            >
              <Ionicons name="shield-outline" size={18} color="#FFFFFF" />
              <Text className="text-white font-bold text-sm ml-2">অ্যাডমিন প্যানেল খুলুন</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Security & Backup Settings */}
        <View className="mx-5 bg-white rounded-2xl p-4 border border-slate-100 mb-5">
          <Text className="text-base font-bold text-slate-900 mb-3">সিকিউরিটি ও ব্যাকআপ</Text>

          <TouchableOpacity
            onPress={() => setShowPinForm((prev) => !prev)}
            className="flex-row items-center justify-between py-3 border-b border-slate-100"
          >
            <View className="flex-row items-center">
              <Ionicons name="keypad-outline" size={20} color="#0F766E" />
              <View className="ml-3">
                <Text className="text-sm font-bold text-slate-800">৪ সংখ্যার PIN Lock</Text>
                <Text className="text-xs text-slate-500">
                  {hasPinLock ? 'PIN সক্রিয় আছে (পরিবর্তন করতে ট্যাপ করুন)' : 'PIN সেট করা নেই'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          {showPinForm && (
            <View className="flex-row items-center gap-2 py-3 border-b border-slate-100">
              <TextInput
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-center text-lg font-bold tracking-widest min-h-[46px]"
                placeholder="1234"
                keyboardType="numeric"
                maxLength={4}
                secureTextEntry
                value={pinInput}
                onChangeText={setPinInput}
              />
              <TouchableOpacity
                onPress={handleSavePin}
                disabled={savingPin}
                className="bg-teal-700 px-4 py-3 rounded-xl"
              >
                {savingPin ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text className="text-white text-xs font-bold">PIN সেভ</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          <View className="flex-row items-center justify-between py-3 border-b border-slate-100">
            <View className="flex-row items-center flex-1 pr-3">
              <Ionicons name="finger-print-outline" size={20} color="#0F766E" />
              <View className="ml-3">
                <Text className="text-sm font-bold text-slate-800">
                  Fingerprint / Biometric লক
                </Text>
                <Text className="text-xs text-slate-500">অ্যাপ ওপেনে বায়োমেট্রিক যাচাই</Text>
              </View>
            </View>
            <Switch
              value={Boolean(user?.biometricEnabled)}
              onValueChange={handleToggleBiometric}
              trackColor={{ false: '#CBD5E1', true: '#0F766E' }}
            />
          </View>

          <TouchableOpacity
            onPress={handleCloudBackup}
            disabled={backingUp}
            className="flex-row items-center justify-between py-3"
          >
            <View className="flex-row items-center flex-1 pr-3">
              <Ionicons name="cloud-done-outline" size={20} color="#0F766E" />
              <View className="ml-3">
                <Text className="text-sm font-bold text-slate-800">ক্লাউড ব্যাকআপ সিঙ্ক</Text>
                <Text className="text-xs text-slate-500">
                  {user?.lastBackupAt
                    ? `সর্বশেষ ব্যাকআপ: ${new Date(user.lastBackupAt).toLocaleString('bn-BD')}`
                    : 'স্ন্যাপশট যাচাই করতে ট্যাপ করুন'}
                </Text>
              </View>
            </View>
            {backingUp ? (
              <ActivityIndicator size="small" color="#0F766E" />
            ) : (
              <Text className="text-xs font-bold text-teal-700">ব্যাকআপ</Text>
            )}
          </TouchableOpacity>
        </View>

        <View className="px-5">
          <TouchableOpacity
            onPress={logout}
            className="rounded-xl bg-rose-50 border border-rose-200 min-h-[52px] flex-row items-center justify-center"
          >
            <Ionicons name="log-out-outline" size={20} color="#DC2626" />
            <Text className="text-rose-600 font-bold ml-2">লগআউট করুন</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {activeGroup && (
        <AdminPanelModal
          visible={showAdminModal}
          groupId={activeGroup.groupId}
          myRole={activeGroup.myRole}
          onClose={() => setShowAdminModal(false)}
          onSuccess={() => {
            loadOverview();
            refreshMe().catch(() => {});
          }}
        />
      )}

      <NotificationInboxModal
        visible={showInboxModal}
        onClose={() => setShowInboxModal(false)}
        onUnreadChange={setUnreadCount}
      />
    </SafeAreaView>
  );
};

export default ProfileSettingsScreen;
