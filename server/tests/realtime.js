// Run after `npm run seed`, with the server started via: NODE_ENV=test npm start
const { io } = require('socket.io-client');
const HOST = process.env.API_HOST || 'http://127.0.0.1:5000';
const B = HOST + '/api';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + extra)); };

async function call(method, path, { token, body } = {}) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const login = async (email) => (await call('POST', '/auth/login', { body: { email, password: 'Password@123' } })).j.token;

const connect = (auth) => new Promise((resolve, reject) => {
  const s = io(HOST, { auth, reconnection: false, transports: ['websocket'] });
  s.once('connect', () => resolve(s));
  s.once('connect_error', (e) => reject(e));
});
const emitAck = (s, ev, payload) => new Promise((resolve) => s.emit(ev, payload, resolve));
const waitFor = (s, ev, pred = () => true, ms = 4000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => { s.off(ev, h); reject(new Error(`timeout waiting for ${ev}`)); }, ms);
  const h = (data) => { if (pred(data)) { clearTimeout(t); s.off(ev, h); resolve(data); } };
  s.on(ev, h);
});

(async () => {
  const admin = await login('admin@queue.local');
  const staffJwt = await login('staff1@queue.local');
  const officeId = (await call('GET', '/public/offices')).j.offices[0]._id;
  const A = (await call('GET', `/public/offices/${officeId}/services`)).j.services.find((s) => s.name === 'Aadhaar Update');

  // auth on sockets
  let rejected = false;
  try { await connect({ token: 'garbage' }); } catch (e) { rejected = /unauthorized/.test(e.message); }
  ok('bad JWT is rejected on connect', rejected);

  const stamp = String(Date.now()).slice(-7);
  const book = (n) => call('POST', '/public/tokens', { body: { serviceId: A.id, citizenName: 'Live ' + n, mobile: '98' + stamp + n } });
  const t1 = (await book(1)).j, t2 = (await book(2)).j;

  const cit1 = await connect(), cit2 = await connect();
  const staff = await connect({ token: staffJwt });
  const board = await connect();

  const bad = await emitAck(cit1, 'watch:token', { accessCode: 'nope' });
  ok('invalid access code -> error ack', !!bad.error);
  const w1 = await emitAck(cit1, 'watch:token', { accessCode: t1.accessCode });
  const w2 = await emitAck(cit2, 'watch:token', { accessCode: t2.accessCode });
  ok('watch:token returns snapshots', w1.ok && w2.ok && w2.token.position === w1.token.position + 1, JSON.stringify([w1, w2]));
  const b0 = await emitAck(board, 'watch:board', { officeId });
  ok('watch:board returns counters', b0.ok && b0.board.counters.length >= 3, JSON.stringify(b0));
  const rest = (await call('GET', `/public/offices/${officeId}/board`)).j;
  ok('REST board matches', rest.counters.length === b0.board.counters.length);

  // counter opens -> staff event + board update
  let pStaff = waitFor(staff, 'queue:event', (e) => e.type === 'counter:status');
  let pBoard = waitFor(board, 'board:update', (b) => b.counters.find((c) => c.number === 1 && c.status === 'Open'));
  await call('POST', '/staff/counter/open', { token: staffJwt });
  try { await Promise.all([pStaff, pBoard]); ok('open counter pushes staff event + board update', true); } catch (e) { ok('open counter pushes staff event + board update', false, e.message); }

  // call next -> citizen 1 told "In Progress", citizen 2 moves up, board shows now serving
  const before2 = w2.token.position;
  const pC1 = waitFor(cit1, 'token:update', (u) => u.status === 'In Progress');
  const pC2 = waitFor(cit2, 'token:update', (u) => u.position !== null && u.position < before2);
  const pB = waitFor(board, 'board:update', (b) => b.counters.find((c) => c.number === 1 && c.nowServing === t1.tokenNumber));
  const pS = waitFor(staff, 'queue:event', (e) => e.type === 'token:called');
  const next = await call('POST', '/staff/counter/call-next', { token: staffJwt });
  ok('call-next served citizen 1', next.j.token && next.j.token.tokenNumber === t1.tokenNumber, JSON.stringify(next.j));
  try {
    const [u1, u2] = await Promise.all([pC1, pC2, pB, pS]);
    ok('citizen 1 gets In Progress with counter number', u1.counter && u1.counter.number === 1, JSON.stringify(u1));
    ok('citizen 2 position improves live', u2.position < before2, JSON.stringify(u2));
    ok('board shows now serving', true);
  } catch (e) { ok('call-next pushes to citizens, board and staff', false, e.message); }

  // complete -> citizen 1 sees Completed
  const pDone = waitFor(cit1, 'token:update', (u) => u.status === 'Completed');
  await call('POST', `/staff/tokens/${next.j.token.id}/complete`, { token: staffJwt });
  try { await pDone; ok('citizen 1 sees Completed', true); } catch (e) { ok('citizen 1 sees Completed', false, e.message); }

  // reschedule citizen 2 -> they follow the token to the new date
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const pMove = waitFor(cit2, 'token:update', (u) => u.date === tomorrow);
  await call('POST', `/public/tokens/${t2.accessCode}/reschedule`, { body: { date: tomorrow } });
  try { const u = await pMove; ok('rescheduled token update follows to new date', u.status === 'Waiting'); } catch (e) { ok('rescheduled token update follows to new date', false, e.message); }

  // cancel -> citizen 2 sees Cancelled (proves the room switch worked)
  const pCancel = waitFor(cit2, 'token:update', (u) => u.status === 'Cancelled');
  await call('POST', `/public/tokens/${t2.accessCode}/cancel`);
  try { await pCancel; ok('after reschedule, still receives updates (Cancelled)', true); } catch (e) { ok('after reschedule, still receives updates (Cancelled)', false, e.message); }

  // admin sockets work too
  const adminSock = await connect({ token: admin });
  const pAdmin = waitFor(adminSock, 'queue:event', (e) => e.type === 'token:booked');
  await call('POST', '/public/tokens', { body: { serviceId: A.id, citizenName: 'Late', mobile: '97' + stamp + '9' } });
  try { await pAdmin; ok('admin socket gets queue events', true); } catch (e) { ok('admin socket gets queue events', false, e.message); }

  await call('POST', '/staff/counter/close', { token: staffJwt });
  [cit1, cit2, staff, board, adminSock].forEach((s) => s.close());
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TEST CRASH', e); process.exit(1); });
