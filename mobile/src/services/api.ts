import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOKEN_STORAGE_KEY = '@group_saver_jwt_token';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://group-saving-management.vercel.app/api';

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export const onUnauthorized = (listener: UnauthorizedListener) => {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message?: string }>) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthAttempt =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/pin-lock/verify');

    if (status === 401 && !isAuthAttempt) {
      await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
      unauthorizedListeners.forEach((listener) => listener());
    }

    const message =
      error.response?.data?.message ||
      error.message ||
      'নেটওয়ার্ক বা সার্ভার সমস্যা হয়েছে।';

    return Promise.reject(new Error(message));
  }
);

export default api;
