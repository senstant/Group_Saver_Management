import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import GroupDashboardScreen from '../screens/group/GroupDashboardScreen';
import PersonalDashboardScreen from '../screens/personal/PersonalDashboardScreen';
import AnalyticsScreen from '../screens/analytics/AnalyticsScreen';
import ProfileSettingsScreen from '../screens/profile/ProfileSettingsScreen';

export type MainTabParamList = {
  GroupTab: undefined;
  PersonalTab: undefined;
  AnalyticsTab: undefined;
  ProfileTab: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const MainTabNavigator: React.FC = () => {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#0F766E',
        tabBarInactiveTintColor: '#64748B',
        tabBarStyle: {
          height: 66,
          paddingBottom: 10,
          paddingTop: 8,
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E2E8F0',
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'people';
          if (route.name === 'GroupTab') {
            iconName = focused ? 'people' : 'people-outline';
          } else if (route.name === 'PersonalTab') {
            iconName = focused ? 'wallet' : 'wallet-outline';
          } else if (route.name === 'AnalyticsTab') {
            iconName = focused ? 'pie-chart' : 'pie-chart-outline';
          } else if (route.name === 'ProfileTab') {
            iconName = focused ? 'settings' : 'settings-outline';
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="GroupTab"
        component={GroupDashboardScreen}
        options={{ title: 'বন্ধুদের ফান্ড' }}
      />
      <Tab.Screen
        name="PersonalTab"
        component={PersonalDashboardScreen}
        options={{ title: 'আমার হিসাব' }}
      />
      <Tab.Screen
        name="AnalyticsTab"
        component={AnalyticsScreen}
        options={{ title: 'চার্ট ও রিপোর্ট' }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileSettingsScreen}
        options={{ title: 'প্রোফাইল' }}
      />
    </Tab.Navigator>
  );
};

export default MainTabNavigator;
