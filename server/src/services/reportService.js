const { addDays, timeToMinutes } = require('../utils/date');

const round1 = (n) => (n === null || n === undefined || Number.isNaN(n) ? null : Math.round(n * 10) / 10);
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const pct = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : null);

// Reads dates in the office's own timezone
function makeClock(timeZone) {
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const minutes = (d) => {
    const parts = timeFmt.formatToParts(d);
    const get = (type) => Number(parts.find((p) => p.type === type).value);
    return get('hour') * 60 + get('minute');
  };
  return {
    day: (d) => dayFmt.format(d),
    minutes,
    hour: (d) => Math.floor(minutes(d) / 60),
    local: (d) => `${dayFmt.format(d)} ${timeFmt.format(d)}`,
  };
}

// Waiting time = from joining the queue until being called.
// Time before the service opened does not count. Advance bookings (booked on an earlier day) are
// left out, because their "wait" would include days of not queueing.
function waitMinutes(token, service, clock) {
  if (!token.calledAt || !token.bookedAt) return null;
  if (clock.day(token.bookedAt) !== token.date) return null;
  let start = token.bookedAt.getTime();
  const open = timeToMinutes(service && service.startTime ? service.startTime : '00:00');
  const bookedAt = clock.minutes(token.bookedAt);
  if (bookedAt < open) start += (open - bookedAt) * 60000;
  return Math.max(0, (token.calledAt.getTime() - start) / 60000);
}

function serviceMinutes(token) {
  if (token.status !== 'Completed' || !token.calledAt || !token.completedAt) return null;
  return Math.max(0, (token.completedAt.getTime() - token.calledAt.getTime()) / 60000);
}

function buildReport({ tokens, services, counters, timeZone, from, to, baselineWaitMin = null, uptimeSeconds = 0 }) {
  const clock = makeClock(timeZone);
  const serviceById = new Map(services.map((s) => [String(s._id), s]));

  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const daily = new Map(dates.map((d) => [d, { date: d, booked: 0, completed: 0, skipped: 0, cancelled: 0, waits: [] }]));
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, booked: 0, called: 0 }));

  const counterStats = new Map(counters.map((c) => [String(c._id), {
    number: c.number, label: c.label || `Counter ${c.number}`, served: 0, skipped: 0, times: [],
  }]));
  const serviceStats = new Map(services.map((s) => [String(s._id), {
    name: s.name, booked: 0, completed: 0, cancelled: 0, waits: [], times: [],
  }]));

  const totals = { booked: 0, completed: 0, skipped: 0, cancelled: 0, open: 0 };
  const waits = [];
  const times = [];
  const ratings = [];

  for (const t of tokens) {
    const day = daily.get(t.date);
    if (!day) continue;
    const service = serviceById.get(String(t.service));
    const sStat = serviceStats.get(String(t.service));
    const wait = waitMinutes(t, service, clock);
    const svcTime = serviceMinutes(t);

    totals.booked += 1; day.booked += 1; if (sStat) sStat.booked += 1;
    if (t.status === 'Completed') { totals.completed += 1; day.completed += 1; if (sStat) sStat.completed += 1; }
    else if (t.status === 'Skipped') { totals.skipped += 1; day.skipped += 1; }
    else if (t.status === 'Cancelled') { totals.cancelled += 1; day.cancelled += 1; if (sStat) sStat.cancelled += 1; }
    else totals.open += 1;

    if (wait !== null) { waits.push(wait); day.waits.push(wait); if (sStat) sStat.waits.push(wait); }
    if (svcTime !== null) { times.push(svcTime); if (sStat) sStat.times.push(svcTime); }
    if (t.rating) ratings.push(t.rating);

    if (t.bookedAt) hourly[clock.hour(t.bookedAt)].booked += 1;
    if (t.calledAt) hourly[clock.hour(t.calledAt)].called += 1;

    const cStat = t.counter ? counterStats.get(String(t.counter)) : null;
    if (cStat) {
      if (t.status === 'Completed') { cStat.served += 1; if (svcTime !== null) cStat.times.push(svcTime); }
      if (t.status === 'Skipped') cStat.skipped += 1;
    }
  }

  const finished = totals.completed + totals.skipped + totals.cancelled;
  const activeDays = [...daily.values()].filter((d) => d.booked > 0).length;
  const avgWaitMin = round1(average(waits));
  const peak = hourly.reduce((best, h) => (h.called > best.called ? h : best), { hour: null, called: 0 });

  return {
    range: { from, to, days: dates.length },
    timezone: timeZone,
    totals,
    kpis: {
      avgWaitMin,
      avgServiceMin: round1(average(times)),
      completionRate: pct(totals.completed, finished),
      avgDailyThroughput: activeDays ? round1(totals.completed / activeDays) : null,
      satisfaction: { average: round1(average(ratings)), responses: ratings.length },
      baselineWaitMin,
      waitReductionPct: baselineWaitMin && avgWaitMin !== null ? round1(((baselineWaitMin - avgWaitMin) / baselineWaitMin) * 100) : null,
    },
    system: { serverUptimeSeconds: Math.round(uptimeSeconds) },
    daily: [...daily.values()].map((d) => ({
      date: d.date, booked: d.booked, completed: d.completed, skipped: d.skipped, cancelled: d.cancelled, avgWaitMin: round1(average(d.waits)),
    })),
    hourly,
    peakHour: peak.hour,
    counters: [...counterStats.values()].sort((a, b) => a.number - b.number).map((c) => ({
      number: c.number, label: c.label, served: c.served, skipped: c.skipped, avgServiceMin: round1(average(c.times)),
    })),
    services: [...serviceStats.values()].filter((s) => s.booked > 0).map((s) => ({
      name: s.name, booked: s.booked, completed: s.completed, cancelled: s.cancelled,
      avgWaitMin: round1(average(s.waits)), avgServiceMin: round1(average(s.times)),
    })),
  };
}

// ---- CSV export (no names or phone numbers: reports are for planning, not for identifying people) ----

// Quotes values, and defuses spreadsheet formulas ("=...", "+...") in text.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv({ tokens, services, counters, timeZone }) {
  const clock = makeClock(timeZone);
  const serviceById = new Map(services.map((s) => [String(s._id), s]));
  const counterById = new Map(counters.map((c) => [String(c._id), c]));
  const header = ['Date', 'Token', 'Service', 'Counter', 'Status', 'Priority', 'Booked at', 'Called at', 'Finished at', 'Wait (min)', 'Service time (min)', 'Rating'];

  const rows = [...tokens]
    .sort((a, b) => (a.date === b.date ? String(a.tokenNumber).localeCompare(String(b.tokenNumber)) : a.date.localeCompare(b.date)))
    .map((t) => {
      const service = serviceById.get(String(t.service));
      const counter = t.counter ? counterById.get(String(t.counter)) : null;
      const wait = waitMinutes(t, service, clock);
      const svc = serviceMinutes(t);
      return [
        t.date, t.tokenNumber, service ? service.name : '', counter ? counter.number : '', t.status, t.priority,
        t.bookedAt ? clock.local(t.bookedAt) : '', t.calledAt ? clock.local(t.calledAt) : '', t.completedAt ? clock.local(t.completedAt) : '',
        wait === null ? '' : round1(wait), svc === null ? '' : round1(svc), t.rating || '',
      ];
    });

  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { buildReport, buildCsv, csvCell, makeClock, waitMinutes };
