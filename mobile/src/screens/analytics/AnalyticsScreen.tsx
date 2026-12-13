import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import api, { API_BASE_URL, TOKEN_STORAGE_KEY } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { GroupSummary } from '../../types';

interface GroupAnalyticsData {
  totalFundBalance: number;
  totalContributedPool: number;
  memberContributionPie: Array<{
    userId: string;
    name: string;
    totalContributed: number;
    totalProfitShare: number;
    percentage: number;
  }>;
  monthlyGrowth: Array<{
    month: string;
    totalDeposited: number;
    count: number;
  }>;
  loanSummary: {
    totalOutstanding: number;
    activeLoansCount: number;
  };
}

interface PersonalAnalyticsData {
  periodLabel: string;
  totalExpense: number;
  expenseCategoryPie: Array<{
    category: string;
    totalAmount: number;
    count: number;
    percentage: number;
  }>;
  monthlyIncomeVsExpense: Array<{
    month: string;
    income: number;
    expense: number;
  }>;
}

const CHART_COLORS = ['#0F766E', '#0EA5E9', '#F59E0B', '#EC4899', '#8B5CF6', '#10B981', '#EF4444'];

const DonutChart: React.FC<{
  slices: Array<{ label: string; percentage: number; value: number }>;
  centerLabel: string;
  centerValue: string;
}> = ({ slices, centerLabel, centerValue }) => {
  const size = 156;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedOffset = 0;

  return (
    <View className="items-center justify-center my-2">
      <View className="relative items-center justify-center" style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="#E2E8F0"
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {slices.map((slice, idx) => {
              const strokeLength = (Math.max(0, slice.percentage) / 100) * circumference;
              const offset = accumulatedOffset;
              accumulatedOffset += strokeLength;
              if (strokeLength <= 0) return null;
              return (
                <Circle
                  key={`${slice.label}-${idx}`}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${strokeLength} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  fill="transparent"
                />
              );
            })}
          </G>
        </Svg>
        <View className="absolute items-center justify-center px-3">
          <Text className="text-[10px] font-semibold text-slate-500">{centerLabel}</Text>
          <Text className="text-sm font-bold text-slate-900 mt-0.5 text-center">{centerValue}</Text>
        </View>
      </View>
    </View>
  );
};

const AnalyticsScreen: React.FC = () => {
  const { activeGroupId } = useAuth();
  const [mode, setMode] = useState<'GROUP' | 'PERSONAL'>('GROUP');
  const [period, setPeriod] = useState<'ALL' | 'MONTH' | 'YEAR'>('ALL');

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(activeGroupId);
  const [groupName, setGroupName] = useState<string>('');
  const [groupData, setGroupData] = useState<GroupAnalyticsData | null>(null);
  const [personalData, setPersonalData] = useState<PersonalAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const buildPeriodQuery = useCallback(() => {
    const now = new Date();
    if (period === 'MONTH') {
      return `year=${now.getFullYear()}&month=${now.getMonth() + 1}`;
    }
    if (period === 'YEAR') {
      return `year=${now.getFullYear()}`;
    }
    return '';
  }, [period]);

  const loadAnalytics = useCallback(async () => {
    try {
      const query = buildPeriodQuery();
      const querySuffix = query ? `?${query}` : '';

      const [groupsRes, personalRes] = await Promise.all([
        api.get('/groups/my-groups'),
        api.get(`/reports/personal/analytics${querySuffix}`),
      ]);

      setPersonalData(personalRes.data.data);

      const groups: GroupSummary[] = groupsRes.data.data.groups || [];
      if (groups.length > 0) {
        const targetGroup =
          groups.find((g) => g.groupId === (selectedGroupId || activeGroupId)) || groups[0];
        setSelectedGroupId(targetGroup.groupId);
        setGroupName(targetGroup.groupName);

        const groupRes = await api.get(`/reports/groups/${targetGroup.groupId}/analytics`);
        setGroupData(groupRes.data.data);
      } else {
        setSelectedGroupId(null);
        setGroupData(null);
      }
    } catch (error) {
      Alert.alert('অ্যানালিটিক্স লোড ব্যর্থ', (error as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeGroupId, buildPeriodQuery, selectedGroupId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExportReport = async (format: 'pdf' | 'xlsx' | 'csv') => {
    if (mode === 'GROUP' && !selectedGroupId) {
      Alert.alert('গ্রুপ নেই', 'রিপোর্ট ডাউনলোড করতে প্রথমে একটি গ্রুপে যুক্ত হন।');
      return;
    }

    setExportingFormat(`${mode}_${format}`);
    try {
      const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
      const periodQuery = buildPeriodQuery();
      const extraQuery = periodQuery ? `&${periodQuery}` : '';
      const endpoint =
        mode === 'GROUP'
          ? `${API_BASE_URL}/reports/groups/${selectedGroupId}/export?format=${format}${extraQuery}`
          : `${API_BASE_URL}/reports/personal/export?format=${format}${extraQuery}`;

      const filename = `${mode.toLowerCase()}_report_${period.toLowerCase()}_${Date.now()}.${format}`;
      const localUri = `${FileSystem.documentDirectory}${filename}`;

      const downloadRes = await FileSystem.downloadAsync(endpoint, localUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (downloadRes.status !== 200) {
        throw new Error('সার্ভার থেকে রিপোর্ট ডাউনলোড করা যায়নি।');
      }

      const mimeType =
        format === 'pdf'
          ? 'application/pdf'
          : format === 'csv'
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloadRes.uri, {
          mimeType,
          dialogTitle: 'রিপোর্ট শেয়ার করুন (WhatsApp / Messenger)',
        });
      } else {
        Alert.alert('ডাউনলোড সম্পন্ন', `ফাইল সংরক্ষিত হয়েছে: ${downloadRes.uri}`);
      }
    } catch (error) {
      Alert.alert('এক্সপোর্ট ব্যর্থ হয়েছে', (error as Error).message);
    } finally {
      setExportingFormat(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 items-center justify-center">
        <ActivityIndicator size="large" color="#0F766E" />
      </SafeAreaView>
    );
  }

  const maxGroupMonthly = Math.max(
    1,
    ...(groupData?.monthlyGrowth || []).map((m) => m.totalDeposited)
  );
  const maxPersonalMonthly = Math.max(
    1,
    ...(personalData?.monthlyIncomeVsExpense || []).map((m) => Math.max(m.income, m.expense))
  );

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAnalytics();
            }}
          />
        }
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <View className="px-5 pt-3 pb-3">
          <Text className="text-2xl font-bold text-slate-900">চার্ট ও স্টেটমেন্ট</Text>
          <Text className="text-xs text-slate-500 mt-0.5">
            আর্থিক বিশ্লেষণ ও PDF/Excel/CSV রিপোর্ট এক্সপোর্ট
          </Text>
        </View>

        {/* Mode Switcher */}
        <View className="flex-row mx-5 bg-slate-200 rounded-xl p-1 mb-3">
          <TouchableOpacity
            onPress={() => setMode('GROUP')}
            className={`flex-1 py-2.5 rounded-lg items-center ${
              mode === 'GROUP' ? 'bg-white shadow-sm' : ''
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                mode === 'GROUP' ? 'text-teal-700' : 'text-slate-600'
              }`}
            >
              Group Analytics
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setMode('PERSONAL')}
            className={`flex-1 py-2.5 rounded-lg items-center ${
              mode === 'PERSONAL' ? 'bg-white shadow-sm' : ''
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                mode === 'PERSONAL' ? 'text-teal-700' : 'text-slate-600'
              }`}
            >
              Personal Analytics
            </Text>
          </TouchableOpacity>
        </View>

        {/* Period Filter */}
        <View className="flex-row gap-2 px-5 mb-4">
          {[
            { key: 'ALL', label: 'সর্বমোট' },
            { key: 'MONTH', label: 'চলতি মাস' },
            { key: 'YEAR', label: 'চলতি বছর' },
          ].map((p) => (
            <TouchableOpacity
              key={p.key}
              onPress={() => setPeriod(p.key as 'ALL' | 'MONTH' | 'YEAR')}
              className={`flex-1 py-2 rounded-xl items-center border ${
                period === p.key ? 'bg-slate-900 border-slate-900' : 'bg-white border-slate-200'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  period === p.key ? 'text-white' : 'text-slate-600'
                }`}
              >
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Export & Share Card */}
        <View className="mx-5 bg-teal-900 rounded-2xl p-4 mb-4">
          <Text className="text-white font-bold text-sm">
            {mode === 'GROUP' ? `${groupName || 'গ্রুপ'} লেজার` : 'পার্সোনাল স্টেটমেন্ট'} ডাউনলোড ও শেয়ার
          </Text>
          <Text className="text-teal-200 text-xs mt-0.5 mb-3">
            এক ট্যাপে ডাউনলোড করে WhatsApp বা Messenger-এ শেয়ার করুন
          </Text>
          <View className="flex-row gap-2">
            {[
              { format: 'pdf', label: 'PDF', icon: 'document-text-outline' },
              { format: 'xlsx', label: 'Excel', icon: 'grid-outline' },
              { format: 'csv', label: 'CSV', icon: 'download-outline' },
            ].map((btn) => {
              const busy = exportingFormat === `${mode}_${btn.format}`;
              return (
                <TouchableOpacity
                  key={btn.format}
                  onPress={() => handleExportReport(btn.format as 'pdf' | 'xlsx' | 'csv')}
                  disabled={Boolean(exportingFormat)}
                  className="flex-1 bg-teal-700 border border-teal-500 py-2.5 rounded-xl flex-row items-center justify-center min-h-[44px]"
                >
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons
                        name={btn.icon as keyof typeof Ionicons.glyphMap}
                        size={15}
                        color="#FFFFFF"
                      />
                      <Text className="text-white font-bold text-xs ml-1.5">{btn.label}</Text>
                    </>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Analytics Content */}
        <View className="px-5">
          {mode === 'GROUP' ? (
            !groupData ? (
              <View className="bg-white rounded-2xl p-6 items-center border border-slate-100">
                <Text className="text-slate-600 text-sm">
                  গ্রুপ অ্যানালিটিক্স দেখার জন্য একটি গ্রুপে যুক্ত হোন।
                </Text>
              </View>
            ) : (
              <View className="gap-4">
                {/* Member Contribution Pie */}
                <View className="bg-white rounded-2xl p-4 border border-slate-100">
                  <Text className="text-base font-bold text-slate-900 mb-1">
                    সদস্যদের কন্ট্রিবিউশন অনুপাত
                  </Text>
                  <Text className="text-xs text-slate-500 mb-2">
                    মোট জমা পুল: ৳{groupData.totalContributedPool.toLocaleString()}
                  </Text>

                  <DonutChart
                    slices={groupData.memberContributionPie.map((m) => ({
                      label: m.name,
                      percentage: m.percentage,
                      value: m.totalContributed,
                    }))}
                    centerLabel="মোট ফান্ড"
                    centerValue={`৳${groupData.totalFundBalance.toLocaleString()}`}
                  />

                  <View className="mt-3 gap-2.5">
                    {groupData.memberContributionPie.map((m, idx) => (
                      <View key={m.userId}>
                        <View className="flex-row items-center justify-between mb-1">
                          <View className="flex-row items-center flex-1 pr-2">
                            <View
                              className="w-3 h-3 rounded-full mr-2"
                              style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            <Text className="text-xs font-bold text-slate-800">{m.name}</Text>
                          </View>
                          <Text className="text-xs font-bold text-slate-900">
                            ৳{m.totalContributed.toLocaleString()} ({m.percentage}%)
                          </Text>
                        </View>
                        <View className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <View
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, m.percentage)}%`,
                              backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                            }}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                </View>

                {/* Monthly Fund Growth */}
                <View className="bg-white rounded-2xl p-4 border border-slate-100">
                  <Text className="text-base font-bold text-slate-900 mb-3">
                    মাসভিত্তিক ফান্ড গ্রোথ
                  </Text>
                  {groupData.monthlyGrowth.length === 0 ? (
                    <Text className="text-xs text-slate-500">এখনও কোনো অনুমোদিত জমা নেই।</Text>
                  ) : (
                    <View className="gap-2.5">
                      {groupData.monthlyGrowth.map((item) => {
                        const widthPct = Math.round((item.totalDeposited / maxGroupMonthly) * 100);
                        return (
                          <View key={item.month}>
                            <View className="flex-row justify-between mb-1">
                              <Text className="text-xs font-semibold text-slate-700">
                                {item.month} ({item.count}টি জমা)
                              </Text>
                              <Text className="text-xs font-bold text-teal-700">
                                ৳{item.totalDeposited.toLocaleString()}
                              </Text>
                            </View>
                            <View className="h-3 bg-slate-100 rounded-full overflow-hidden">
                              <View
                                className="h-full bg-teal-600 rounded-full"
                                style={{ width: `${Math.max(4, widthPct)}%` }}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </View>
            )
          ) : (
            <View className="gap-4">
              {/* Personal Expense Category Pie */}
              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-1">
                  ক্যাটাগরি-ভিত্তিক ব্যক্তিগত খরচ
                </Text>
                <Text className="text-xs text-slate-500 mb-2">
                  সময়কাল: {personalData?.periodLabel || 'All Time'}
                </Text>

                <DonutChart
                  slices={(personalData?.expenseCategoryPie || []).map((c) => ({
                    label: c.category,
                    percentage: c.percentage,
                    value: c.totalAmount,
                  }))}
                  centerLabel="মোট খরচ"
                  centerValue={`৳${(personalData?.totalExpense || 0).toLocaleString()}`}
                />

                {(personalData?.expenseCategoryPie || []).length === 0 ? (
                  <Text className="text-xs text-slate-500 text-center mt-2">
                    এই সময়কালে কোনো খরচের ডাটা নেই।
                  </Text>
                ) : (
                  <View className="mt-3 gap-2.5">
                    {personalData?.expenseCategoryPie.map((cat, idx) => (
                      <View key={cat.category}>
                        <View className="flex-row items-center justify-between mb-1">
                          <View className="flex-row items-center flex-1 pr-2">
                            <View
                              className="w-3 h-3 rounded-full mr-2"
                              style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            <Text className="text-xs font-bold text-slate-800">{cat.category}</Text>
                          </View>
                          <Text className="text-xs font-bold text-slate-900">
                            ৳{cat.totalAmount.toLocaleString()} ({cat.percentage}%)
                          </Text>
                        </View>
                        <View className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <View
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, cat.percentage)}%`,
                              backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                            }}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              {/* Monthly Income vs Expense Comparison */}
              <View className="bg-white rounded-2xl p-4 border border-slate-100">
                <Text className="text-base font-bold text-slate-900 mb-3">
                  মাসিক আয় বনাম ব্যয় তুলনা
                </Text>
                {(personalData?.monthlyIncomeVsExpense || []).length === 0 ? (
                  <Text className="text-xs text-slate-500">তুলনামূলক ডাটা এখনও তৈরি হয়নি।</Text>
                ) : (
                  <View className="gap-3">
                    {personalData?.monthlyIncomeVsExpense.map((row) => {
                      const incPct = Math.round((row.income / maxPersonalMonthly) * 100);
                      const expPct = Math.round((row.expense / maxPersonalMonthly) * 100);
                      return (
                        <View key={row.month} className="bg-slate-50 p-3 rounded-xl">
                          <Text className="text-xs font-bold text-slate-800 mb-2">{row.month}</Text>
                          <View className="flex-row items-center mb-1.5">
                            <Text className="w-14 text-[11px] text-emerald-700 font-bold">আয়</Text>
                            <View className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden mx-2">
                              <View
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${Math.max(2, incPct)}%` }}
                              />
                            </View>
                            <Text className="text-xs font-bold text-slate-900">
                              ৳{row.income.toLocaleString()}
                            </Text>
                          </View>
                          <View className="flex-row items-center">
                            <Text className="w-14 text-[11px] text-rose-700 font-bold">ব্যয়</Text>
                            <View className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden mx-2">
                              <View
                                className="h-full bg-rose-500 rounded-full"
                                style={{ width: `${Math.max(2, expPct)}%` }}
                              />
                            </View>
                            <Text className="text-xs font-bold text-slate-900">
                              ৳{row.expense.toLocaleString()}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

export default AnalyticsScreen;
