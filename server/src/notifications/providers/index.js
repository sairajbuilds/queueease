const { notifications: cfg } = require('../../config/env');
const {
  sendSmtp,
  sendBrevo,
  sendConsole,
} = require('./email');
const { sendTwilio } = require('./twilio');

const EMAIL_PROVIDERS = ['console', 'smtp', 'brevo'];
const SMS_PROVIDERS = ['console', 'twilio'];

const nameFor = (channel) =>
  channel === 'sms' ? cfg.smsProvider : cfg.emailProvider;

function validate() {
  if (!EMAIL_PROVIDERS.includes(cfg.emailProvider)) {
    throw new Error(
      `NOTIFY_EMAIL_PROVIDER must be one of: ${EMAIL_PROVIDERS.join(', ')}`
    );
  }

  if (!SMS_PROVIDERS.includes(cfg.smsProvider)) {
    throw new Error(
      `NOTIFY_SMS_PROVIDER must be one of: ${SMS_PROVIDERS.join(', ')}`
    );
  }

  if (cfg.emailProvider === 'smtp' && (!cfg.smtp.host || !cfg.mailFrom)) {
    throw new Error(
      'SMTP email needs SMTP_HOST and MAIL_FROM'
    );
  }

  if (cfg.emailProvider === 'brevo' && (!cfg.brevoApiKey || !cfg.mailFrom)) {
    throw new Error(
      'Brevo email needs BREVO_API_KEY and MAIL_FROM'
    );
  }

  const t = cfg.twilio;

  if (cfg.smsProvider === 'twilio' && (!t.accountSid || !t.authToken || !t.from)) {
    throw new Error(
      'Twilio SMS needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM'
    );
  }
}

async function send(channel, message) {
  if (channel === 'sms') {
    if (cfg.smsProvider === 'twilio') {
      return sendTwilio(cfg, message);
    }

    return sendConsole('sms', message);
  }

  if (cfg.emailProvider === 'smtp') {
    return sendSmtp(cfg, message);
  }

  if (cfg.emailProvider === 'brevo') {
    return sendBrevo(cfg, message);
  }

  return sendConsole('email', message);
}

function describe() {
  return {
    email: cfg.emailProvider,
    sms: cfg.smsProvider,
    delivering:
      cfg.emailProvider !== 'console' &&
      cfg.smsProvider !== 'console',
  };
}

module.exports = {
  nameFor,
  validate,
  send,
  describe,
};
