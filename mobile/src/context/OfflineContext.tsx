import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import api from '../services/api';
import { OfflineQueuedTransaction } from '../types';
import { useAuth } from './AuthContext';

const OFFLINE_QUEUE_KEY = '@group_saver_offline_personal_queue';

interface OfflineContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  pendingQueue: OfflineQueuedTransaction[];
  enqueueTransaction: (
    tx: Omit<OfflineQueuedTransaction, 'clientLocalId' | 'date'> & { date?: string }
  ) => Promise<OfflineQueuedTransaction>;
  syncNow: () => Promise<{ syncedCount: number }>;
  clearQueue: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | undefined>(undefined);

const generateLocalId = () =>
  `local_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

export const OfflineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, refreshMe } = useAuth();
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingQueue, setPendingQueue] = useState<OfflineQueuedTransaction[]>([]);

  const loadQueue = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setPendingQueue(parsed);
        }
      }
    } catch {
      setPendingQueue([]);
    }
  }, []);

  const persistQueue = useCallback(async (items: OfflineQueuedTransaction[]) => {
    setPendingQueue(items);
    await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  }, []);

  const syncNow = useCallback(async (): Promise<{ syncedCount: number }> => {
    if (!token || isSyncing) {
      return { syncedCount: 0 };
    }

    const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    const currentQueue: OfflineQueuedTransaction[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(currentQueue) || currentQueue.length === 0) {
      return { syncedCount: 0 };
    }

    setIsSyncing(true);
    try {
      const response = await api.post('/personal/transactions/sync', {
        transactions: currentQueue,
      });
      const syncedCount = Number(response.data?.data?.syncedCount || 0);
      await persistQueue([]);
      await refreshMe().catch(() => {});
      return { syncedCount };
    } catch {
      return { syncedCount: 0 };
    } finally {
      setIsSyncing(false);
    }
  }, [token, isSyncing, persistQueue, refreshMe]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(connected);
      if (connected && token) {
        syncNow();
      }
    });
    return () => unsubscribe();
  }, [token, syncNow]);

  const enqueueTransaction = async (
    tx: Omit<OfflineQueuedTransaction, 'clientLocalId' | 'date'> & { date?: string }
  ) => {
    const item: OfflineQueuedTransaction = {
      ...tx,
      clientLocalId: generateLocalId(),
      date: tx.date || new Date().toISOString(),
    };
    const nextQueue = [...pendingQueue, item];
    await persistQueue(nextQueue);

    if (isOnline && token) {
      syncNow();
    }
    return item;
  };

  const clearQueue = async () => {
    await persistQueue([]);
  };

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        isSyncing,
        pendingQueue,
        enqueueTransaction,
        syncNow,
        clearQueue,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
};

export const useOffline = () => {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error('useOffline must be used inside OfflineProvider');
  }
  return ctx;
};
