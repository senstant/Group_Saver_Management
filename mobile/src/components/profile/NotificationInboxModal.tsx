import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { NotificationItem } from '../../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onUnreadChange: (count: number) => void;
}

const NotificationInboxModal: React.FC<Props> = ({ visible, onClose, onUnreadChange }) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    if (!visible) return;
    setLoading(true);
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data.notifications || []);
      onUnreadChange(res.data.data.unreadCount || 0);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [visible, onUnreadChange]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    await api.patch('/notifications/read-all').catch(() => {});
    loadNotifications();
  };

  const handleMarkSingleRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`).catch(() => {});
    loadNotifications();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl p-5 max-h-[85%]">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-lg font-bold text-slate-900">নোটিফিকেশন ইনবক্স</Text>
            <View className="flex-row items-center gap-3">
              <TouchableOpacity onPress={handleMarkAllRead}>
                <Text className="text-xs font-bold text-teal-700">সব পঠিত</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} className="p-1">
                <Ionicons name="close" size={24} color="#475569" />
              </TouchableOpacity>
            </View>
          </View>

          {loading ? (
            <View className="py-12 items-center">
              <ActivityIndicator size="large" color="#0F766E" />
            </View>
          ) : notifications.length === 0 ? (
            <View className="py-12 items-center">
              <Ionicons name="notifications-off-outline" size={44} color="#94A3B8" />
              <Text className="text-slate-500 text-sm mt-2">কোনো নোটিফিকেশন নেই।</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              {notifications.map((n) => (
                <TouchableOpacity
                  key={n._id}
                  onPress={() => !n.isRead && handleMarkSingleRead(n._id)}
                  className={`p-3.5 rounded-xl mb-2.5 border ${
                    n.isRead ? 'bg-white border-slate-100' : 'bg-teal-50 border-teal-200'
                  }`}
                >
                  <View className="flex-row justify-between items-start">
                    <Text className="text-sm font-bold text-slate-900 flex-1 pr-2">
                      {n.title}
                    </Text>
                    {!n.isRead && <View className="w-2.5 h-2.5 rounded-full bg-teal-600 mt-1" />}
                  </View>
                  <Text className="text-xs text-slate-600 mt-1">{n.body}</Text>
                  <Text className="text-[10px] text-slate-400 mt-1.5">
                    {new Date(n.createdAt).toLocaleString('bn-BD')}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default NotificationInboxModal;
