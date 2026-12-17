function now() {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_NOW) {
    return new Date(process.env.TEST_NOW);
  }

  return new Date();
}

// "Today" is determined in the office's own timezone.
function todayInTz(timeZone, timestamp = now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(timestamp);
}

function minutesNowInTz(timeZone, timestamp = now()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(timestamp);

  const get = (type) => Number(parts.find((p) => p.type === type).value);

  return get('hour') * 60 + get('minute');
}

function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

module.exports = {
  now,
  todayInTz,
  minutesNowInTz,
  timeToMinutes,
  addDays,
};
