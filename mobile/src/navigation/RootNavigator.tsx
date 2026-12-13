import React, { useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import AnimatedSplashScreen from '../screens/auth/AnimatedSplashScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import PinLockScreen from '../screens/auth/PinLockScreen';
import GroupOnboardingScreen from '../screens/group/GroupOnboardingScreen';
import MainTabNavigator from './MainTabNavigator';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type AppStackParamList = {
  MainTabs: undefined;
  GroupOnboarding: { initialMode?: 'JOIN' | 'CREATE' } | undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();

const RootNavigator: React.FC = () => {
  const { token, isLoading, hasPinLock, isPinVerified } = useAuth();
  const [splashFinished, setSplashFinished] = useState(false);

  if (!splashFinished) {
    return (
      <AnimatedSplashScreen
        isAuthReady={!isLoading}
        onFinish={() => setSplashFinished(true)}
      />
    );
  }

  return (
    <NavigationContainer>
      {!token ? (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Register" component={RegisterScreen} />
        </AuthStack.Navigator>
      ) : hasPinLock && !isPinVerified ? (
        <PinLockScreen />
      ) : (
        <AppStack.Navigator screenOptions={{ headerShown: false }}>
          <AppStack.Screen name="MainTabs" component={MainTabNavigator} />
          <AppStack.Screen
            name="GroupOnboarding"
            component={GroupOnboardingScreen}
            options={{ presentation: 'modal' }}
          />
        </AppStack.Navigator>
      )}
    </NavigationContainer>
  );
};

export default RootNavigator;
