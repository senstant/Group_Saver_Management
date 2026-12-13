const nodemailer = require('nodemailer');
const env = require('../config/env');

let cachedTransporter = null;

const getTransporter = () => {
  if (!env.EMAIL_USER || !env.EMAIL_APP_PASSWORD) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: env.EMAIL_USER,
        pass: env.EMAIL_APP_PASSWORD,
      },
    });
  }
  return cachedTransporter;
};

const sendEmail = async ({ to, subject, text, html }) => {
  const transporter = getTransporter();
  if (!transporter || !to) {
    return { sent: false, skipped: true };
  }

  try {
    const info = await transporter.sendMail({
      from: `"Group Saver" <${env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error('Email dispatch error:', error.message);
    return { sent: false, error: error.message };
  }
};

module.exports = { sendEmail };
