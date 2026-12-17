const httpError = require('./httpError');

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const isObjectId = (v) => typeof v === 'string' && OBJECT_ID_RE.test(v);

function assertObjectId(v, label) {
  if (!isObjectId(v)) throw httpError(400, `${label} must be a valid id`);
  return v;
}

// Used with router.param('id', ...) to reject malformed ids before any DB query runs.
function validateIdParam(req, res, next, id) {
  if (!isObjectId(id)) return next(httpError(400, 'Invalid id in URL'));
  next();
}

function assertName(v, label = 'name') {
  if (typeof v !== 'string' || !v.trim()) throw httpError(400, `${label} is required`);
  if (v.trim().length > 100) throw httpError(400, `${label} must be 100 characters or fewer`);
  return v.trim();
}

function assertPositiveInt(v, label, max = 100000) {
  if (!Number.isInteger(v) || v < 1 || v > max) {
    throw httpError(400, `${label} must be a whole number between 1 and ${max}`);
  }
  return v;
}

function assertBoolean(v, label) {
  if (typeof v !== 'boolean') throw httpError(400, `${label} must be true or false`);
  return v;
}

function assertTime(v, label) {
  if (typeof v !== 'string' || !TIME_RE.test(v)) {
    throw httpError(400, `${label} must be in HH:mm format (e.g. 09:30)`);
  }
  return v;
}

function assertEmail(v, label = 'email') {
  if (typeof v !== 'string' || v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())) {
    throw httpError(400, `${label} must be a valid email address`);
  }
  return v.trim().toLowerCase();
}

// Accepts "98765 43210", "+91-98765-43210" etc. and returns digits with an optional leading +.
function assertMobile(v, label = 'mobile') {
  const cleaned = typeof v === 'string' ? v.replace(/[\s-]/g, '') : '';
  if (!/^\+?\d{10,13}$/.test(cleaned)) throw httpError(400, `${label} must be a valid mobile number`);
  return cleaned;
}

function assertDateString(v, label = 'date') {
  const ok = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
  if (!ok) throw httpError(400, `${label} must be a date in YYYY-MM-DD format`);
  return v;
}

function assertOneOf(v, allowed, label) {
  if (!allowed.includes(v)) throw httpError(400, `${label} must be one of: ${allowed.join(', ')}`);
  return v;
}

module.exports = {
  assertEmail,
  assertMobile,
  assertDateString,
  assertOneOf,
  isObjectId,
  assertObjectId,
  validateIdParam,
  assertName,
  assertPositiveInt,
  assertBoolean,
  assertTime,
};
