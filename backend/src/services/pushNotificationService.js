const axios = require('axios');
const env = require('../config/env');
const { Notification, User } = require('../models');

const isValidExpoPushToken = (token) => {
  if (typeof token !== 'string') return false;
  return /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token.trim());
};

const chunkArray = (arr, size) => {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
};

/**
 * Persists notifications in MongoDB and dispatches push notifications via Expo Push API.
 * Handles invalid tokens, DeviceNotRegistered tickets, and Expo API rate/chunk limits.
 */
const sendPushNotifications = async (messages = []) => {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { sentCount: 0, failedCount: 0, tickets: [] };
  }

  // Persist all in-app notifications first
  const notificationDocs = messages
    .filter((m) => m.userId)
    .map((m) => ({
      userId: m.userId,
      groupId: m.groupId || null,
      type: m.type || 'GENERAL',
      title: String(m.title || 'Group Saver').slice(0, 120),
      body: String(m.body || '').slice(0, 500),
      data: m.data || {},
      isRead: false,
    }));

  if (notificationDocs.length > 0) {
    await Notification.insertMany(notificationDocs, { ordered: false }).catch((err) => {
      console.error('Failed to persist in-app notifications:', err.message);
    });
  }

  const pushPayloads = messages
    .filter((m) => isValidExpoPushToken(m.to))
    .map((m) => ({
      to: m.to.trim(),
      sound: 'default',
      title: m.title,
      body: m.body,
      data: m.data || {},
      priority: 'high',
      channelId: 'default',
    }));

  if (pushPayloads.length === 0) {
    return { sentCount: 0, failedCount: 0, tickets: [] };
  }

  const chunks = chunkArray(pushPayloads, 100);
  const allTickets = [];
  let sentCount = 0;
  let failedCount = 0;
  const tokensToInvalidate = [];

  for (const chunk of chunks) {
    try {
      const response = await axios.post(env.EXPO_PUSH_URL, chunk, {
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      });

      const tickets = response.data?.data || [];
      tickets.forEach((ticket, idx) => {
        allTickets.push(ticket);
        if (ticket.status === 'ok') {
          sentCount += 1;
        } else {
          failedCount += 1;
          const errorCode = ticket.details?.error;
          if (errorCode === 'DeviceNotRegistered') {
            tokensToInvalidate.push(chunk[idx].to);
          }
          console.warn('Expo push ticket error:', ticket.message || errorCode);
        }
      });
    } catch (error) {
      failedCount += chunk.length;
      const errDetail = error.response?.data || error.message;
      console.error('Expo Push API request failed:', errDetail);
    }
  }

  // Clean up unregistered Expo tokens so we don't repeatedly hit dead endpoints
  if (tokensToInvalidate.length > 0) {
    await User.updateMany(
      { expoPushToken: { $in: tokensToInvalidate } },
      { $set: { expoPushToken: null } }
    ).catch((err) => {
      console.error('Failed to clear unregistered push tokens:', err.message);
    });
  }

  return { sentCount, failedCount, tickets: allTickets };
};

const notifyUser = async ({
  user,
  groupId = null,
  type = 'GENERAL',
  title,
  body,
  data = {},
}) => {
  if (!user) return null;
  return sendPushNotifications([
    {
      userId: user._id,
      groupId,
      to: user.expoPushToken,
      type,
      title,
      body,
      data,
    },
  ]);
};

module.exports = {
  isValidExpoPushToken,
  sendPushNotifications,
  notifyUser,
};
