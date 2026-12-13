import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api, { TOKEN_STORAGE_KEY, onUnauthorized } from '../services/api';
import { registerForPushNotificationsAsync } from '../services/notifications';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  hasPinLock: boolean;
  isPinVerified: boolean;
  isLoading: boolean;
  activeGroupId: string | null;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    phone: string;
    email: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  setActiveGroupId: (groupId: string | null) => Promise<void>;
  verifyPin: (pin: string) => Promise<boolean>;
  unlockWithBiometric: () => void;
  setPinLock: (pin: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [hasPinLock, setHasPinLock] = useState(false);
  const [isPinVerified, setIsPinVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const syncPushTokenToServer = useCallback(async () => {
    const pushToken = await registerForPushNotificationsAsync();
    if (pushToken) {
      await api.put('/auth/push-token', { expoPushToken: pushToken }).catch(() => {});
    }
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setHasPinLock(false);
    setIsPinVerified(false);
  }, []);

  const refreshMe = useCallback(async () => {
    const response = await api.get('/auth/me');
    const data = response.data.data;
    setUser(data.user);
    setHasPinLock(Boolean(data.hasPinLock));
    if (!data.hasPinLock) {
      setIsPinVerified(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onUnauthorized(() => {
      setToken(null);
      setUser(null);
      setHasPinLock(false);
      setIsPinVerified(false);
    });

    const bootstrapAuth = async () => {
      try {
        const storedToken = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
        if (storedToken) {
          setToken(storedToken);
          const response = await api.get('/auth/me');
          const data = response.data.data;
          setUser(data.user);
          const pinEnabled = Boolean(data.hasPinLock);
          setHasPinLock(pinEnabled);
          setIsPinVerified(!pinEnabled);
          syncPushTokenToServer();
        }
      } catch {
        await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    bootstrapAuth();
    return unsubscribe;
  }, [syncPushTokenToServer]);

  const login = async (identifier: string, password: string) => {
    const pushToken = await registerForPushNotificationsAsync();
    const response = await api.post('/auth/login', {
      identifier,
      password,
      expoPushToken: pushToken,
    });
    const { token: newToken, user: loggedUser, hasPinLock: pinEnabled } = response.data.data;
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(loggedUser);
    setHasPinLock(Boolean(pinEnabled));
    setIsPinVerified(true);
  };

  const register = async (payload: {
    name: string;
    phone: string;
    email: string;
    password: string;
  }) => {
    const pushToken = await registerForPushNotificationsAsync();
    const response = await api.post('/auth/register', {
      ...payload,
      expoPushToken: pushToken,
    });
    const { token: newToken, user: createdUser } = response.data.data;
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(createdUser);
    setHasPinLock(false);
    setIsPinVerified(true);
  };

  const setActiveGroupId = async (groupId: string | null) => {
    const response = await api.patch('/auth/profile', { activeGroupId: groupId });
    setUser(response.data.data.user);
  };

  const verifyPin = async (pin: string) => {
    await api.post('/auth/pin-lock/verify', { pin });
    setIsPinVerified(true);
    return true;
  };

  const unlockWithBiometric = () => {
    setIsPinVerified(true);
  };

  const setPinLock = async (pin: string) => {
    await api.post('/auth/pin-lock', { pin });
    setHasPinLock(true);
    setIsPinVerified(true);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        hasPinLock,
        isPinVerified,
        isLoading,
        activeGroupId: user?.activeGroupId || null,
        login,
        register,
        logout,
        refreshMe,
        setActiveGroupId,
        verifyPin,
        unlockWithBiometric,
        setPinLock,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
};
