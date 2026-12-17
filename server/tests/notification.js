// Self-contained: starts a fake SMTP server, a fake Twilio, and its own API instance (port 5099).
// Needs MongoDB running and a fresh seed:  npm run seed && npm run test:notifications
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { SMTPServer } = require('smtp-server');

const API_PORT = 5099, SMTP_PORT = 2525, TWILIO_PORT = 4010;
const B = `http://127.0.0.1:${API_PORT}/api`;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + extra)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000, step = 80) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(step); }
  return null;
}

// ---- fakes ----
const mails = []; // { to: [..], raw }
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', (c) => { raw += c.toString(); });
    stream.on('end', () => { mails.push({ to: session.envelope.rcptTo.map((r) => r.address), raw: raw.replace(/=\r?\n/g, '') }); cb(); });
  },
});

const sms = []; // { to, body, auth }
const failures = new Map(); // phone -> remaining failures (Infinity = always)
const twilio = http.createServer((req, res) => {
  let data = '';
  req.on('data', (c) => { data += c; });
  req.on('end', () => {
    const p = new URLSearchParams(data);
    const to = p.get('To');
    const left = failures.get(to);
    if (left) {
      if (left !== Infinity) failures.set(to, left - 1);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'simulated outage' }));
    }
    sms.push({ to, body: p.get('Body'), from: p.get('From'), auth: req.headers.authorization, url: req.url });
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ sid: 'SMfake', status: 'queued' }));
  });
});

// ---- helpers ----
async function call(method, p, { token, body } = {}) {
  const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const login = async (email) => (await call('POST', '/auth/login', { body: { email, password: 'Password@123' } })).j.token;
const smsTo = (phone, text) => sms.filter((m) => m.to === '+91' + phone && (!text || m.body.includes(text)));

(async () => {
  await new Promise((r) => smtp.listen(SMTP_PORT, '127.0.0.1', r));
  await new Promise((r) => twilio.listen(TWILIO_PORT, '127.0.0.1', r));

  const child = spawn('node', ['src/server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(API_PORT), NODE_ENV: 'test',
      NOTIFY_EMAIL_PROVIDER: 'smtp', NOTIFY_SMS_PROVIDER: 'twilio',
      SMTP_HOST: '127.0.0.1', SMTP_PORT: String(SMTP_PORT), SMTP_IGNORE_TLS: 'true', SMTP_SECURE: 'false', MAIL_FROM: 'Queue <no-reply@test.local>',SMTP_USER: '',
      SMTP_PASS: '',
      TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'authtest', TWILIO_FROM: '+15550001111', TWILIO_API_BASE: `http://127.0.0.1:${TWILIO_PORT}`,
      NOTIFY_BACKOFF_MS: '300,300,300,300', PUBLIC_APP_URL: 'http://localhost:5173',
    },
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });
  const finish = (code) => { child.kill(); smtp.close(); twilio.close(); setTimeout(() => process.exit(code), 200); };

  try {
    if (!(await until(() => serverLog.includes('live updates running'), 15000))) throw new Error('API did not start:\n' + serverLog);

    const health = (await (await fetch(B + '/health')).json());
    ok('health reports real providers', health.notifications.email === 'smtp' && health.notifications.sms === 'twilio' && health.notifications.delivering === true, JSON.stringify(health.notifications));

    const admin = await login('admin@queue.local'), staff = await login('staff1@queue.local');
    ok('staff blocked from notification admin', (await call('GET', '/admin/notifications', { token: staff })).s === 403);

    // own service that is open all day, attached to counter 1
    const dept = (await call('GET', '/admin/departments', { token: admin })).j.departments[0]._id;
    const svc = (await call('POST', '/admin/services', { token: admin, body: { name: 'Notify Test', prefix: 'N', department: dept, dailyTokenLimit: 100, avgDurationMin: 5, startTime: '00:00', endTime: '23:59' } })).j.service;
    const counters = (await call('GET', '/admin/counters', { token: admin })).j.counters;
    const c1 = counters.find((c) => c.number === 1);
    await call('PATCH', `/admin/counters/${c1._id}`, { token: admin, body: { services: [...c1.services.map((s) => s._id), svc._id] } });

    const stamp = String(Date.now()).slice(-7);
    const phone = (n) => '97' + stamp + n;
    const book = (n, email) => call('POST', '/public/tokens', { body: { serviceId: svc._id, citizenName: 'Citizen ' + n, mobile: phone(n), ...(email ? { email } : {}) } });

    // 1. booking confirmation: SMS + email
    const t1 = (await book(1, 'alice@test.local')).j;
    const s1 = await until(() => smsTo(phone(1), t1.tokenNumber)[0]);
    ok('booking SMS delivered to +91 number with token number', !!s1 && s1.body.includes('Notify Test'), JSON.stringify(sms));
    ok('SMS uses correct Twilio credentials and sender', s1 && s1.auth === 'Basic ' + Buffer.from('ACtest:authtest').toString('base64') && s1.from === '+15550001111' && s1.url.includes('/Accounts/ACtest/Messages.json'), JSON.stringify(s1));
    ok('SMS contains tracking link', s1 && s1.body.includes(`http://localhost:5173/track/${t1.accessCode}`), s1 && s1.body);
    const m1 = await until(() => mails.find((m) => m.to.includes('alice@test.local') && m.raw.includes(t1.tokenNumber)));
    ok('booking email delivered with token details', !!m1 && m1.raw.includes('Notify Test') && m1.raw.includes('Subject:'), m1 && m1.raw.slice(0, 300));

    // 2. no email given -> SMS only
    const others = [];
    for (let n = 2; n <= 6; n++) others.push((await book(n)).j);
    const lastOk = await until(() => smsTo(phone(6), others[4].tokenNumber)[0]);
    ok('all booking SMS delivered', !!lastOk && [2, 3, 4, 5].every((n) => smsTo(phone(n))[0]));
    ok('no email sent when citizen gave none', mails.length === 1, `mails=${mails.length}`);
    const [t2, t3, t4, t5, t6] = others;

    // 3. counter opens; first token called
    await call('POST', '/staff/counter/open', { token: staff });
    const n1 = await call('POST', '/staff/counter/call-next', { token: staff });
    ok('call-next served first token', n1.j.token && n1.j.token.tokenNumber === t1.tokenNumber, JSON.stringify(n1.j));
    ok('called SMS names the counter', !!(await until(() => smsTo(phone(1), 'Counter 1')[0])));
    ok('called email also sent', !!(await until(() => mails.find((m) => m.to.includes('alice@test.local') && m.raw.includes('Counter 1')))));

    // 4. "turn is near" for positions 1-3
    ok('token at position 3 told turn is near', !!(await until(() => smsTo(phone(4), 'turn is near')[0])));
    ok('token at position 1 told "you are next"', !!(await until(() => smsTo(phone(2), 'you are next')[0])));
    await sleep(700);
    ok('token at position 4 NOT yet told', smsTo(phone(5), 'turn is near').length === 0);

    // 5. queue moves: next token gets near notice; no duplicates
    await call('POST', `/staff/tokens/${n1.j.token.id}/complete`, { token: staff });
    const n2 = await call('POST', '/staff/counter/call-next', { token: staff });
    ok('second token called', n2.j.token && n2.j.token.tokenNumber === t2.tokenNumber);
    ok('next-in-line (position 3 now) gets near notice', !!(await until(() => smsTo(phone(5), 'turn is near')[0])));
    await sleep(700);
    ok('no duplicate near notices', smsTo(phone(3), 'turn is near').length === 1 && smsTo(phone(4), 'turn is near').length === 1, `${smsTo(phone(3), 'turn is near').length},${smsTo(phone(4), 'turn is near').length}`);

    // 6. counter paused -> delay notice (counter 2 is closed, so nobody else serves this service)
    await call('POST', '/staff/counter/pause', { token: staff });
    ok('pausing the only open counter sends delay notices', !!(await until(() => smsTo(phone(3), 'briefly paused')[0])));
    await call('POST', '/staff/counter/resume', { token: staff });

    // 7. cancel and reschedule
    await call('POST', `/public/tokens/${t6.accessCode}/cancel`);
    ok('cancel SMS sent', !!(await until(() => smsTo(phone(6), 'cancelled')[0])));
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const dayAfterTomorrow = new Date(`${tomorrow}T00:00:00`);
dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);
const rescheduleDate = dayAfterTomorrow.toISOString().slice(0, 10);

const rs = await call('POST', `/public/tokens/${t5.accessCode}/reschedule`, {
  body: { date: rescheduleDate }
});
    console.log('RESCHEDULE RESPONSE:', JSON.stringify(rs, null, 2));
    ok('reschedule SMS carries new token number and date', !!(await until(() => smsTo(phone(5), 'rescheduled')[0] && smsTo(phone(5), 'rescheduled')[0].body.includes(rs.j.tokenNumber) && smsTo(phone(5), 'rescheduled')[0].body.includes(tomorrow))), JSON.stringify(smsTo(phone(5))));

    // 8. skipped
    await call('POST', `/staff/tokens/${n2.j.token.id}/complete`, { token: staff });
    const n3 = await call('POST', '/staff/counter/call-next', { token: staff });
    await call('POST', `/staff/tokens/${n3.j.token.id}/skip`, { token: staff });
    ok('skipped SMS sent', !!(await until(() => smsTo(phone(3), 'skipped')[0])));

    // 9. provider outage: first two attempts fail, then it recovers by itself
    failures.set('+91' + phone(7), 2);
    const t7 = (await book(7)).j;
    ok('SMS is delivered after transient provider failures', !!(await until(() => smsTo(phone(7), t7.tokenNumber)[0], 8000)));
    const list1 = (await call('GET', '/admin/notifications?status=sent', { token: admin })).j;
    const rec7 = list1.notifications.find((n) => n.to === '+91' + phone(7) && n.type === 'booked');
    ok('admin view shows the booking SMS as sent after retries', rec7 && rec7.status === 'sent' && rec7.attempts >= 2, JSON.stringify(rec7));

    // 10. permanent failure becomes visible, then can be retried
    failures.set('+91' + phone(8), Infinity);
    const t8 = (await book(8)).j;
    let failedList = null;
    const endAt = Date.now() + 9000;
    while (Date.now() < endAt && !failedList) {
      const r = (await call('GET', '/admin/notifications?status=failed', { token: admin })).j;
      if (r.notifications.some((n) => n.to === '+91' + phone(8))) failedList = r;
      else await sleep(250);
    }
    const f = failedList && failedList.notifications.find((n) => n.to === '+91' + phone(8));
    ok('exhausted retries show up as failed for admins', f && f.status === 'failed' && f.attempts === 5 && /Twilio responded 500/.test(f.lastError), JSON.stringify(f));
    ok('failed count reported', failedList && failedList.counts.failed >= 1);
    failures.delete('+91' + phone(8));
    const rt = await call('POST', `/admin/notifications/${f.id}/retry`, { token: admin });
    ok('admin retry re-queues it', rt.s === 200);
    ok('retried SMS is delivered', !!(await until(() => smsTo(phone(8), t8.tokenNumber)[0], 6000)));
    ok('retrying a non-failed notification -> 404', (await call('POST', `/admin/notifications/${f.id}/retry`, { token: admin })).s === 404);
  } catch (e) {
    console.error('TEST CRASH', e.message);
    fail++;
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  finish(fail ? 1 : 0);
})();
