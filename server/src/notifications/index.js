const { nodeEnv } = require('../config/env');
const providers = require('./providers');
const { subscribe } = require('./subscribers');
const { startWorker } = require('./outbox');

function startNotifications() {
  providers.validate();
  subscribe();
  startWorker();

  const mode = providers.describe();
  console.log(`Notifications: email=${mode.email}, sms=${mode.sms}`);
  if (nodeEnv === 'production' && !mode.delivering) {
    console.warn('WARNING: notifications are in "console" mode, so citizens will NOT receive real SMS or email. ' +
      'Set NOTIFY_EMAIL_PROVIDER=smtp and NOTIFY_SMS_PROVIDER=twilio (see .env.example).');
  }
}

module.exports = { startNotifications };
