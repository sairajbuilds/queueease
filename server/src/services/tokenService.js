const crypto = require('crypto');
const { Office, Department, Service, Counter, Token, TokenSequence } = require('../models');
const httpError = require('../utils/httpError');
const { emitQueueEvent } = require('../utils/events');
const { now, todayInTz, minutesNowInTz, timeToMinutes, addDays } = require('../utils/date');

const MAX_ADVANCE_DAYS = 7;
const ACTIVE_STATUSES = ['Waiting', 'In Progress'];

// Order in which waiting tokens are called: priority first, then token sequence, then booking time.
// 'Priority' sorts after 'Normal' alphabetically, so descending order puts priority tokens first.
const CALL_ORDER = { priority: -1, sequence: 1, bookedAt: 1 };

const formatTokenNumber = (prefix, sequence) => `${prefix}-${String(sequence).padStart(3, '0')}`;

async function officeToday(officeId) {
  const office = await Office.findById(officeId).select('timezone');
  return todayInTz(office ? office.timezone : 'Asia/Kolkata');
}

// Conflict-free allocation: one counter document per (service, day), incremented atomically.
// The filter `seq < limit` makes the increment refuse once the daily limit is reached.
async function allocateSequence(service, date, { ignoreLimit = false } = {}) {
  try {
    await TokenSequence.updateOne(
      { service: service._id, date },
      { $setOnInsert: { seq: 0 } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // another request created it at the same moment: fine
  }

  const filter = { service: service._id, date };
  if (!ignoreLimit) filter.seq = { $lt: service.dailyTokenLimit };

  const doc = await TokenSequence.findOneAndUpdate(filter, { $inc: { seq: 1 } }, { new: true });
  if (!doc) throw httpError(409, 'No tokens are left for this service on that date');
  return doc.seq;
}

function assertBookable({ office, service, date, override }) {
  const currentTime = now();
  const today = todayInTz(office.timezone, currentTime);
  const last = addDays(today, MAX_ADVANCE_DAYS);

  if (date < today || date > last) {
    throw httpError(400, `date must be between ${today} and ${last}`);
  }

  if (
    date === today &&
    !override &&
    minutesNowInTz(office.timezone, currentTime) >= timeToMinutes(service.endTime)
  ) {
    throw httpError(409, 'This service is closed for today');
  }
}

async function assertNoActiveClash(serviceId, date, mobile) {
  const clash = await Token.exists({
    service: serviceId, date, mobile, status: { $in: ACTIVE_STATUSES },
  });
  if (clash) throw httpError(409, 'This mobile number already has an active token for this service on that date');
}

async function loadBookingContext(serviceId, officeId) {
  const service = await Service.findById(serviceId);
  if (!service || !service.isActive || (officeId && String(service.office) !== String(officeId))) {
    throw httpError(404, 'Service not found or unavailable');
  }
  const [office, department] = await Promise.all([
    Office.findById(service.office),
    Department.findById(service.department),
  ]);
  if (!office || !office.isActive || !department || !department.isActive) {
    throw httpError(404, 'Service not found or unavailable');
  }
  return { service, office };
}

async function bookToken({ serviceId, officeId = null, citizenName, mobile, email, date, priority = 'Normal', override = false }) {
  const { service, office } = await loadBookingContext(serviceId, officeId);
  const bookingDate = date || todayInTz(office.timezone);

  assertBookable({ office, service, date: bookingDate, override });
  await assertNoActiveClash(service._id, bookingDate, mobile);

  const sequence = await allocateSequence(service, bookingDate, { ignoreLimit: override });
  const token = await Token.create({
    office: service.office,
    service: service._id,
    date: bookingDate,
    sequence,
    tokenNumber: formatTokenNumber(service.prefix, sequence),
    accessCode: crypto.randomBytes(16).toString('hex'),
    citizenName,
    mobile,
    email: email || undefined,
    priority,
  });

  emitQueueEvent('token:booked', {
    officeId: String(token.office), serviceId: String(token.service), date: token.date, tokenId: String(token._id),
  });
  return token;
}

async function findByAccessCode(accessCode) {
  const token = await Token.findOne({ accessCode });
  if (!token) throw httpError(404, 'Token not found');
  return token;
}

// Cancels a token only while it is still Waiting. `filter` identifies the token.
async function cancelWaiting(filter) {
  const token = await Token.findOneAndUpdate(
    { ...filter, status: 'Waiting' },
    { $set: { status: 'Cancelled', cancelledAt: new Date() } },
    { new: true }
  );
  if (!token) {
    const exists = await Token.exists(filter);
    throw exists ? httpError(409, 'Only waiting tokens can be cancelled') : httpError(404, 'Token not found');
  }
  emitQueueEvent('token:cancelled', {
    officeId: String(token.office), serviceId: String(token.service), date: token.date, tokenId: String(token._id),
  });
  return token;
}

// Reschedule = move a waiting token to another date. It gets a fresh number on that date.
async function rescheduleToken(accessCode, newDate) {
  const token = await findByAccessCode(accessCode);
  if (token.status !== 'Waiting') throw httpError(409, 'Only waiting tokens can be rescheduled');
  if (newDate === token.date) throw httpError(400, 'Choose a different date');

  const { service, office } = await loadBookingContext(token.service, null);
  if (!service.allowReschedule) throw httpError(403, 'Rescheduling is not allowed for this service');

  assertBookable({ office, service, date: newDate, override: false });
  await assertNoActiveClash(service._id, newDate, token.mobile);

  const sequence = await allocateSequence(service, newDate);
  const oldDate = token.date;
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: 'Waiting' },
    { $set: { date: newDate, sequence, tokenNumber: formatTokenNumber(service.prefix, sequence), bookedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw httpError(409, 'Only waiting tokens can be rescheduled');

  emitQueueEvent('token:rescheduled', {
    officeId: String(updated.office), serviceId: String(updated.service), date: updated.date, oldDate, tokenId: String(updated._id),
  });
  return updated;
}

// ---- Queue position and wait-time estimate ----

async function waitingAhead(token) {
  const base = { service: token.service, date: token.date, status: 'Waiting' };
  if (token.priority === 'Priority') {
    return Token.countDocuments({ ...base, priority: 'Priority', sequence: { $lt: token.sequence } });
  }
  return Token.countDocuments({
    ...base,
    $or: [{ priority: 'Priority' }, { sequence: { $lt: token.sequence } }],
  });
}

// Average of the last 20 real service times today; falls back to the admin's estimate early in the day.
async function averageServiceMinutes(service, date) {
  const recent = await Token.find({
    service: service._id, date, status: 'Completed',
    calledAt: { $ne: null }, completedAt: { $ne: null },
  }).sort('-completedAt').limit(20).select('calledAt completedAt');

  if (recent.length < 3) return service.avgDurationMin;
  const totalMs = recent.reduce((sum, t) => sum + (t.completedAt - t.calledAt), 0);
  return Math.max(1, totalMs / recent.length / 60000);
}

// wait = (people ahead + half of each token being served) x average service time / open counters
async function queueInfo(token, service) {
  const [ahead, inProgress, openCounters, avg] = await Promise.all([
    waitingAhead(token),
    Token.countDocuments({ service: token.service, date: token.date, status: 'In Progress' }),
    Counter.countDocuments({ office: service.office, services: service._id, status: 'Open' }),
    averageServiceMinutes(service, token.date),
  ]);
  return {
    position: ahead + 1,
    estimatedWaitMin: Math.ceil(((ahead + inProgress * 0.5) * avg) / Math.max(1, openCounters)),
  };
}

// What a citizen is allowed to see about their own token.
async function describeToken(token) {
  const service = await Service.findById(token.service).select('name office avgDurationMin');
  const counter = token.counter ? await Counter.findById(token.counter).select('number label') : null;
  const info = token.status === 'Waiting' ? await queueInfo(token, service) : null;
  const lastCalled = await Token.findOne({
    service: token.service, date: token.date, calledAt: { $ne: null },
  }).sort('-calledAt').select('tokenNumber');

  return {
    tokenNumber: token.tokenNumber,
    status: token.status,
    date: token.date,
    priority: token.priority,
    service: { id: service._id, name: service.name },
    counter: counter ? { number: counter.number, label: counter.label } : null,
    position: info ? info.position : null,
    estimatedWaitMin: info ? info.estimatedWaitMin : null,
    nowServing: lastCalled ? lastCalled.tokenNumber : null,
    bookedAt: token.bookedAt,
    rating: token.rating === undefined ? null : token.rating,
  };
}

// Data for a public "now serving" screen: each counter's current token and how many are waiting per service.
async function getBoard(officeId) {
  const today = await officeToday(officeId);
  const [counters, services] = await Promise.all([
    Counter.find({ office: officeId }).sort('number'),
    Service.find({ office: officeId, isActive: true }).sort('name').select('name'),
  ]);

  const ids = counters.map((c) => c.currentToken).filter(Boolean);
  const serving = ids.length
    ? await Token.find({ _id: { $in: ids }, status: 'In Progress' }).select('tokenNumber')
    : [];
  const servingById = new Map(serving.map((t) => [String(t._id), t.tokenNumber]));

  const waiting = await Promise.all(
    services.map(async (s) => ({
      service: s.name,
      waiting: await Token.countDocuments({ office: officeId, service: s._id, date: today, status: 'Waiting' }),
    }))
  );

  return {
    date: today,
    counters: counters.map((c) => ({
      number: c.number,
      label: c.label,
      status: c.status,
      nowServing: servingById.get(String(c.currentToken)) || null,
    })),
    waiting,
  };
}

module.exports = {
  getBoard,
  ACTIVE_STATUSES,
  CALL_ORDER,
  officeToday,
  bookToken,
  findByAccessCode,
  cancelWaiting,
  rescheduleToken,
  describeToken,
};
