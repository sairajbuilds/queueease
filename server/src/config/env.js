require('dotenv').config();

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'dev-secret-change-me';

// Refuse to boot in production with a missing/default secret.
if (nodeEnv === 'production' && (!process.env.JWT_SECRET || jwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production');
}

const numberList = (value, fallback) =>
  (value || fallback).split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0);

module.exports = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/queue_system',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',

  notifications: {
    // 'console' only prints messages (development). Use 'smtp' / 'twilio' for real delivery.
    emailProvider: process.env.NOTIFY_EMAIL_PROVIDER || 'console',
    smsProvider: process.env.NOTIFY_SMS_PROVIDER || 'console',
    publicAppUrl: (process.env.PUBLIC_APP_URL || '').replace(/\/$/, ''), // e.g. https://queue.example.gov.in
    defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || '+91',
    approachingThreshold: Number(process.env.APPROACHING_THRESHOLD) || 3, // "your turn is near" at this position
    delayThreshold: Number(process.env.DELAY_THRESHOLD) || 5, // who is told about a paused service
    backoffMs: numberList(process.env.NOTIFY_BACKOFF_MS, '30000,120000,600000,1800000'), // waits between retries
    mailFrom: process.env.MAIL_FROM || '',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true', // true for port 465
      ignoreTLS: process.env.SMTP_IGNORE_TLS === 'true', // only for local test servers
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID || '',
      authToken: process.env.TWILIO_AUTH_TOKEN || '',
      from: process.env.TWILIO_FROM || '', // a phone number, or a Messaging Service SID starting with MG
      apiBase: (process.env.TWILIO_API_BASE || 'https://api.twilio.com').replace(/\/$/, ''),
    },
  },
};
