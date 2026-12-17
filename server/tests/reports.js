// Needs: MongoDB, fresh `npm run seed`, server running with NODE_ENV=test. Run: node tests/reports.js
// Inserts tokens with hand-picked timestamps in the past, so every expected number can be checked by hand.
const crypto = require('crypto');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const { Office, Service, Counter, Token } = require('../src/models');
const { todayInTz, addDays } = require('../src/utils/date');
const { csvCell } = require('../src/services/reportService');

const B = process.env.API_BASE || 'http://127.0.0.1:5000/api';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + extra)); };
async function call(method, path, { token, body, raw } = {}) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) return r;
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const login = async (e) => (await call('POST', '/auth/login', { body: { email: e, password: 'Password@123' } })).j.token;

(async () => {
  await connectDB();
  const office = await Office.findOne({ code: 'MUM01' });
  const A = await Service.findOne({ office: office._id, name: 'Aadhaar Update' }); // opens 09:00
  const c1 = await Counter.findOne({ office: office._id, number: 1 });
  const c2 = await Counter.findOne({ office: office._id, number: 2 });

  const today = todayInTz(office.timezone);
  const D1 = addDays(today, -20), D0 = addDays(D1, -1), D2 = addDays(D1, 1);
  const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:30`); // Asia/Kolkata
  let seq = 900;
  const tok = (o) => ({
    office: office._id, service: A._id, sequence: ++seq, tokenNumber: `A-${seq}`, accessCode: crypto.randomBytes(16).toString('hex'),
    citizenName: '=HYPERLINK("x")', mobile: '9800000000', priority: 'Normal', ...o,
  });

  await Token.insertMany([
    // D1: wait 10, service 12, rated 5
    tok({ date: D1, status: 'Completed', counter: c1._id, bookedAt: at(D1, '09:00'), calledAt: at(D1, '09:10'), completedAt: at(D1, '09:22'), rating: 5 }),
    // wait 20, service 10, rated 4
    tok({ date: D1, status: 'Completed', counter: c1._id, bookedAt: at(D1, '09:05'), calledAt: at(D1, '09:25'), completedAt: at(D1, '09:35'), rating: 4 }),
    // booked 08:30 (before opening) -> counted from 09:00: wait 30. Skipped at counter 2
    tok({ date: D1, status: 'Skipped', counter: c2._id, bookedAt: at(D1, '08:30'), calledAt: at(D1, '09:30'), completedAt: at(D1, '09:31') }),
    // cancelled
    tok({ date: D1, status: 'Cancelled', bookedAt: at(D1, '10:00') }),
    // advance booking made the day before: left out of waiting time, service 5, rated 3
    tok({ date: D1, status: 'Completed', counter: c2._id, bookedAt: at(D0, '15:00'), calledAt: at(D1, '10:00'), completedAt: at(D1, '10:05'), rating: 3 }),
    // D2: wait 5, service 5, no rating
    tok({ date: D2, status: 'Completed', counter: c1._id, bookedAt: at(D2, '09:00'), calledAt: at(D2, '09:05'), completedAt: at(D2, '09:10') }),
  ]);

  const admin = await login('admin@queue.local');
  const staff = await login('staff1@queue.local');

  // ---- one day (D1) ----
  const r1 = (await call('GET', `/admin/reports/summary?from=${D1}&to=${D1}`, { token: admin })).j;
  ok('totals', r1.totals.booked === 5 && r1.totals.completed === 3 && r1.totals.skipped === 1 && r1.totals.cancelled === 1 && r1.totals.open === 0, JSON.stringify(r1.totals));
  ok('average wait = 20 min (advance booking excluded, pre-opening time not counted)', r1.kpis.avgWaitMin === 20, r1.kpis.avgWaitMin);
  ok('average service time = 9 min', r1.kpis.avgServiceMin === 9, r1.kpis.avgServiceMin);
  ok('completion rate = 3 of 5 = 60%', r1.kpis.completionRate === 60, r1.kpis.completionRate);
  ok('daily throughput = 3', r1.kpis.avgDailyThroughput === 3, r1.kpis.avgDailyThroughput);
  ok('satisfaction 4.0 from 3 ratings', r1.kpis.satisfaction.average === 4 && r1.kpis.satisfaction.responses === 3, JSON.stringify(r1.kpis.satisfaction));
  ok('no baseline -> no reduction figure', r1.kpis.waitReductionPct === null && r1.kpis.baselineWaitMin === null);
  ok('peak hour is 9 with 3 calls; hour 10 has 1', r1.peakHour === 9 && r1.hourly[9].called === 3 && r1.hourly[10].called === 1, JSON.stringify(r1.hourly.slice(8, 11)));
  ok('bookings by hour (8: pre-opening, 9: two, 10: cancelled, 15: advance)', r1.hourly[8].booked === 1 && r1.hourly[9].booked === 2 && r1.hourly[10].booked === 1 && r1.hourly[15].booked === 1);
  const k1 = r1.counters.find((c) => c.number === 1), k2 = r1.counters.find((c) => c.number === 2);
  ok('counter 1: served 2, avg service 11', k1.served === 2 && k1.avgServiceMin === 11, JSON.stringify(k1));
  ok('counter 2: served 1, skipped 1', k2.served === 1 && k2.skipped === 1, JSON.stringify(k2));
  const sv = r1.services.find((s) => s.name === 'Aadhaar Update');
  ok('per-service figures', sv.booked === 5 && sv.completed === 3 && sv.cancelled === 1 && sv.avgWaitMin === 20, JSON.stringify(sv));
  ok('daily series has one day', r1.daily.length === 1 && r1.daily[0].completed === 3);

  // ---- two days + baseline ----
  const bl = await call('PATCH', '/admin/office', { token: admin, body: { baselineWaitMin: 40 } });
  ok('baseline saved', bl.s === 200 && bl.j.office.baselineWaitMin === 40);
  const r2 = (await call('GET', `/admin/reports/summary?from=${D1}&to=${D2}`, { token: admin })).j;
  ok('two days: wait (10+20+30+5)/4 = 16.3', r2.kpis.avgWaitMin === 16.3, r2.kpis.avgWaitMin);
  ok('two days: throughput 4 completed over 2 active days = 2', r2.kpis.avgDailyThroughput === 2, r2.kpis.avgDailyThroughput);
  ok('wait reduction vs 40-minute baseline = 59.3%', r2.kpis.waitReductionPct === 59.3, r2.kpis.waitReductionPct);
  ok('daily series covers both days', r2.daily.length === 2 && r2.daily[1].date === D2 && r2.daily[1].completed === 1);
  const empty = (await call('GET', `/admin/reports/summary?from=${addDays(D1, -10)}&to=${addDays(D1, -9)}`, { token: admin })).j;
  ok('empty period returns nulls, not errors', empty.totals.booked === 0 && empty.kpis.avgWaitMin === null && empty.kpis.completionRate === null && empty.peakHour === null);
  ok('baseline can be cleared', (await call('PATCH', '/admin/office', { token: admin, body: { baselineWaitMin: null } })).j.office.baselineWaitMin === null);
  ok('invalid baseline rejected', (await call('PATCH', '/admin/office', { token: admin, body: { baselineWaitMin: -5 } })).s === 400);

  // ---- validation and access ----
  ok('range over 90 days rejected', (await call('GET', `/admin/reports/summary?from=${addDays(today, -100)}&to=${today}`, { token: admin })).s === 400);
  ok('from after to rejected', (await call('GET', `/admin/reports/summary?from=${D2}&to=${D1}`, { token: admin })).s === 400);
  ok('bad date rejected', (await call('GET', '/admin/reports/summary?from=nope', { token: admin })).s === 400);
  ok('default range works', (await call('GET', '/admin/reports/summary', { token: admin })).j.range.days === 7);
  ok('staff cannot read reports', (await call('GET', '/admin/reports/summary', { token: staff })).s === 403);

  // ---- CSV ----
  const csv = await call('GET', `/admin/reports/export.csv?from=${D1}&to=${D2}`, { token: admin, raw: true });
  const text = await csv.text();
  const lines = text.trim().split('\r\n');
  ok('CSV downloads with header and 6 rows', csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type')) && /attachment/.test(csv.headers.get('content-disposition')) && lines.length === 7 && lines[0].startsWith('Date,Token,Service'), `${csv.status} lines=${lines.length}`);
  ok('CSV has no names or phone numbers', !text.includes('9800000000') && !text.includes('HYPERLINK'));
  ok('CSV wait for the first token is 10', lines.some((l) => l.includes('09:00') && l.includes(',10,12,5')), lines.join('\n'));
  ok('CSV formulas are defused', csvCell('=1+1') === "'=1+1" && csvCell('a,b') === '"a,b"' && csvCell(-5) === '-5');
  ok('staff cannot export', (await call('GET', '/admin/reports/export.csv', { token: staff, raw: true })).status === 403);

  // ---- feedback ----
  const dept = (await call('GET', '/admin/departments', { token: admin })).j.departments[0]._id;
  const svc = (await call('POST', '/admin/services', { token: admin, body: { name: 'Report Test', prefix: 'R', department: dept, dailyTokenLimit: 50, avgDurationMin: 5, startTime: '00:00', endTime: '23:59' } })).j.service;
  const ctr = (await call('GET', '/admin/counters', { token: admin })).j.counters.find((c) => c.number === 1);
  await call('PATCH', `/admin/counters/${ctr._id}`, { token: admin, body: { services: [...ctr.services.map((s) => s._id), svc._id] } });
  const stamp = String(Date.now()).slice(-7);
  const t = (await call('POST', '/public/tokens', { body: { serviceId: svc._id, citizenName: 'Rater', mobile: '95' + stamp + '1' } })).j;
  const fb = (body) => call('POST', `/public/tokens/${t.accessCode}/feedback`, { body });
  ok('cannot rate before service is completed', (await fb({ rating: 5 })).s === 409);

  await call('POST', '/staff/counter/open', { token: staff });
  for (let i = 0; i < 6; i += 1) {
    const next = (await call('POST', '/staff/counter/call-next', { token: staff })).j.token;
    if (next) await call('POST', `/staff/tokens/${next.id}/complete`, { token: staff });
    if (next && next.tokenNumber === t.tokenNumber) break;
  }
  await call('POST', '/staff/counter/close', { token: staff });

  ok('rating must be 1-5', (await fb({ rating: 6 })).s === 400 && (await fb({ rating: 'five' })).s === 400 && (await fb({})).s === 400);
  const good = await fb({ rating: 5, comment: 'Quick service' });
  ok('rating accepted and shown on the token', good.s === 200 && good.j.rating === 5, JSON.stringify(good));
  ok('second rating refused', (await fb({ rating: 1 })).s === 409);
  ok('unknown token -> 404', (await call('POST', `/public/tokens/${'0'.repeat(32)}/feedback`, { body: { rating: 4 } })).s === 404);
  const today3 = (await call('GET', '/admin/reports/summary', { token: admin })).j;
  ok('new rating reaches the satisfaction KPI', today3.kpis.satisfaction.responses >= 1);

  await mongoose.disconnect();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TEST CRASH', e); process.exit(1); });
