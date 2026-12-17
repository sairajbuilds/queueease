const { Token, Service, Office, Counter } = require('../models');
const { bus } = require('../utils/events');
const { notifications: cfg } = require('../config/env');
const { toE164 } = require('../utils/phone');
const { describeToken, officeToday } = require('../services/tokenService');
const { enqueue } = require('./outbox');
const templates = require('./templates');

const ONE_TIME = { 'token:booked': 'booked', 'token:called': 'called', 'token:skipped': 'skipped', 'token:cancelled': 'cancelled', 'token:rescheduled': 'rescheduled' };
// Events after which the queue has moved, so someone may now be close to the front
const QUEUE_MOVERS = new Set(['token:called', 'token:completed', 'token:skipped', 'token:cancelled', 'token:rescheduled', 'token:priority']);

async function buildContext(token) {
  const [service, office, counter] = await Promise.all([
    Service.findById(token.service).select('name'),
    Office.findById(token.office).select('name'),
    token.counter ? Counter.findById(token.counter).select('number') : null,
  ]);
  return {
    tokenNumber: token.tokenNumber,
    citizenName: token.citizenName,
    serviceName: service ? service.name : 'your service',
    officeName: office ? office.name : 'the office',
    date: token.date,
    counterNumber: counter ? counter.number : null,
    link: cfg.publicAppUrl ? `${cfg.publicAppUrl}/track/${token.accessCode}` : null,
  };
}

// Queue an SMS (always) and an email (if the citizen gave one) for a token.
async function notifyToken(tokenId, type, extra = {}) {
  const token = await Token.findById(tokenId);
  if (!token) return;

  const ctx = { ...(await buildContext(token)), ...extra };
  if (type === 'booked' || type === 'rescheduled') {
    const info = await describeToken(token);
    ctx.position = info.position;
    ctx.estimatedWaitMin = info.estimatedWaitMin;
  }
  const msg = templates[type](ctx);

  const suffix = extra.dedupeSuffix ? `:${extra.dedupeSuffix}` : type === 'rescheduled' ? `:${token.date}` : '';
  const recipients = [{ channel: 'sms', to: toE164(token.mobile), body: msg.sms }];
  if (token.email) recipients.push({ channel: 'email', to: token.email, body: msg.email });

  await Promise.all(recipients.map((r) => enqueue({
    office: token.office, token: token._id, type, channel: r.channel, to: r.to,
    subject: msg.subject, body: r.body, dedupeKey: `${token._id}:${type}:${r.channel}${suffix}`,
  })));
}

// Tell the first few waiting people for a service that their turn is near (once per token).
async function checkApproaching(officeId, serviceId, date) {
  if (date !== (await officeToday(officeId))) return;
  const front = await Token.find({ service: serviceId, date, status: 'Waiting' })
    .sort({ priority: -1, sequence: 1 }).limit(cfg.approachingThreshold).select('_id');
  for (let i = 0; i < front.length; i += 1) {
    await notifyToken(front[i]._id, 'approaching', { position: i + 1 });
  }
}

const pendingChecks = new Set();
function scheduleApproaching(officeId, serviceId, date) {
  const key = `${serviceId}:${date}`;
  if (pendingChecks.has(key)) return;
  pendingChecks.add(key);
  setTimeout(async () => {
    pendingChecks.delete(key);
    try { await checkApproaching(officeId, serviceId, date); } catch (err) { console.error('approaching check failed:', err.message); }
  }, 400);
}

// A counter was paused or closed: if a service now has no open counter, warn people near the front.
async function handleCounterStatus(evt) {
  const counter = await Counter.findById(evt.counterId);
  if (!counter || counter.status === 'Open') return;
  const today = await officeToday(counter.office);
  const bucket = Math.floor(Date.now() / (30 * 60 * 1000)); // at most one delay notice per 30 minutes

  for (const serviceId of counter.services) {
    const open = await Counter.countDocuments({ office: counter.office, services: serviceId, status: 'Open' });
    if (open > 0) continue;
    const front = await Token.find({ service: serviceId, date: today, status: 'Waiting' })
      .sort({ priority: -1, sequence: 1 }).limit(cfg.delayThreshold).select('_id');
    for (const t of front) await notifyToken(t._id, 'delay', { dedupeSuffix: String(bucket) });
  }
}

async function handle(evt) {
  const oneTime = ONE_TIME[evt.type];
  if (oneTime) await notifyToken(evt.tokenId, oneTime);

  if (QUEUE_MOVERS.has(evt.type) && evt.serviceId) {
    scheduleApproaching(evt.officeId, evt.serviceId, evt.date);
    if (evt.oldDate) scheduleApproaching(evt.officeId, evt.serviceId, evt.oldDate);
  }
  if (evt.type === 'counter:status') await handleCounterStatus(evt);
}

function subscribe() {
  bus.on('queue', (evt) => {
    handle(evt).catch((err) => console.error(`notification handler failed for ${evt.type}:`, err.message));
  });
}

module.exports = { subscribe };
