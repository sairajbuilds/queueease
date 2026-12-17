// Twilio's REST API called directly (no SDK needed).
async function sendTwilio(cfg, { to, body }) {
  const { accountSid, authToken, from, apiBase } = cfg.twilio;
  const params = new URLSearchParams({ To: to, Body: body });
  // "from" can be a phone number or a Messaging Service SID (starts with MG)
  params.set(from.startsWith('MG') ? 'MessagingServiceSid' : 'From', from);

  const res = await fetch(`${apiBase}/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Twilio responded ${res.status}: ${detail.slice(0, 200)}`);
  }
}

module.exports = { sendTwilio };
