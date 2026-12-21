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
      auth: smtp.user
        ? { user: smtp.user, pass: smtp.pass }
        : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }

  return transporter;
}

async function sendSmtp(cfg, { to, subject, body }) {
  await getTransporter(cfg.smtp).sendMail({
    from: cfg.mailFrom,
    to,
    subject,
    text: body,
  });
}

async function sendBrevo(cfg, { to, subject, body }) {
  if (!cfg.brevoApiKey || !cfg.mailFrom) {
    throw new Error('Brevo requires BREVO_API_KEY and MAIL_FROM');
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'api-key': cfg.brevoApiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        email: cfg.mailFrom,
        name: cfg.mailFromName || 'QueueEase',
      },
      to: [{ email: to }],
      subject,
      textContent: body,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Brevo API error (${response.status}): ${responseText}`
    );
  }

  return responseText ? JSON.parse(responseText) : {};
}

function sendConsole(channelLabel, { to, subject, body }) {
  console.log(
    `[${channelLabel}:console] to=${to}` +
    `${subject ? ` subject="${subject}"` : ''}\n${body}\n`
  );
}

module.exports = {
  sendSmtp,
  sendBrevo,
  sendConsole,
};
