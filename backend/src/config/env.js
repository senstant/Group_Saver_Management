const dotenv = require('dotenv');

dotenv.config();

const requiredInProduction = ['MONGODB_URI', 'JWT_SECRET'];
if (process.env.NODE_ENV === 'production') {
  for (const key of requiredInProduction) {
    if (!process.env[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }
}

module.exports = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || '*',
  MONGODB_URI: process.env.MONGODB_URI || '',
  JWT_SECRET: process.env.JWT_SECRET || 'dev_fallback_secret_change_in_env',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '30d',
  IMGBB_API_KEY: process.env.IMGBB_API_KEY || '',
  CRON_SECRET: process.env.CRON_SECRET || '',
  EMAIL_USER: process.env.EMAIL_USER || '',
  EMAIL_APP_PASSWORD: process.env.EMAIL_APP_PASSWORD || '',
  EXPO_PUSH_URL: process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send',
};
