const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter(smtp) {
  if (!transporter) {
    transporter = nodemailer.createTransport({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.secure,
  ignoreTLS: smtp.ignoreTLS,
  requireTLS: false,
  auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
});
  }
  return transporter;
}

async function sendSmtp(cfg, { to, subject, body }) {
  await getTransporter(cfg.smtp).sendMail({ from: cfg.mailFrom, to, subject, text: body });
}

function sendConsole(channelLabel, { to, subject, body }) {
  console.log(`[${channelLabel}:console] to=${to}${subject ? ` subject="${subject}"` : ''}\n${body}\n`);
}

module.exports = { sendSmtp, sendConsole };
