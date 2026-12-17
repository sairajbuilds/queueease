const B = process.env.API_BASE || 'http://127.0.0.1:5000/api';
let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + extra)); };
async function call(method, path, { token, body } = {}) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const login = async (e) => (await call('POST', '/auth/login', { body: { email: e, password: 'Password@123' } })).j.token;
(async () => {
  const admin = await login('admin@queue.local'), s1 = await login('staff1@queue.local'), s3 = await login('staff3@queue.local');
  ok('logins', admin && s1 && s3);

  // auth boundaries
  ok('staff blocked from admin', (await call('GET', '/admin/tokens', { token: s1 })).s === 403);
  ok('admin blocked from staff', (await call('GET', '/staff/counter', { token: admin })).s === 403);
  ok('admin list departments works (step 3)', (await call('GET', '/admin/departments', { token: admin })).s === 200);

  // public discovery
  const offices = (await call('GET', '/public/offices')).j.offices;
  const officeId = offices[0]._id;
  let svc = (await call('GET', `/public/offices/${officeId}/services`)).j;
  const A = svc.services.find(s => s.name === 'Aadhaar Update'), C = svc.services.find(s => s.name === 'Income Certificate');
  ok('public services list', A && C && A.tokensRemaining === 80, JSON.stringify(A));

  // concurrency: new service with limit 5, 20 parallel bookings
  const dept = (await call('GET', '/admin/departments', { token: admin })).j.departments[0]._id;
  const raceServiceResponse = await call('POST', '/admin/services', {
  token: admin,
  body: {
    name: 'Race Test',
    prefix: 'T',
    department: dept,
    dailyTokenLimit: 5,
    avgDurationMin: 5,
    startTime: '00:00',
    endTime: '23:59',
  },
});

console.log('Race service creation response:', raceServiceResponse);

const T = raceServiceResponse.j?.service;
ok('created race-test service', raceServiceResponse.s === 201 && !!T);
if (!T) process.exit(1);
  ok('created race-test service', !!T);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', '/public/tokens', { body: { serviceId: T._id, citizenName: 'Racer ' + i, mobile: '90000000' + String(10 + i) } })));
  const good = results.filter(r => r.s === 201), bad = results.filter(r => r.s === 409);
  const nums = good.map(r => r.j.tokenNumber).sort();
  ok('exactly 5 of 20 concurrent bookings succeed', good.length === 5 && bad.length === 15, `good=${good.length} bad=${bad.length} others=${results.filter(r=>![201,409].includes(r.s)).map(r=>r.s+JSON.stringify(r.j))}`);
  ok('token numbers unique T-001..T-005', JSON.stringify(nums) === JSON.stringify(['T-001','T-002','T-003','T-004','T-005']), nums.join());

  // normal bookings for Aadhaar (A) + validation
  const book = (n, extra={}) => call('POST', '/public/tokens', { body: { serviceId: A.id, citizenName: 'Citizen ' + n, mobile: '98200000' + String(10 + n), ...extra } });
  const b1 = await book(1), b2 = await book(2), b3 = await book(3);
  ok('bookings A-001..003', [b1,b2,b3].map(r => r.j.tokenNumber).join() === 'A-001,A-002,A-003', JSON.stringify([b1.j,b2.j,b3.j]));
  ok('position/ETA on 3rd token', b3.j.position === 3 && b3.j.estimatedWaitMin >= 0, JSON.stringify(b3.j));
  ok('duplicate mobile same service -> 409', (await book(1)).s === 409);
  ok('bad mobile -> 400', (await call('POST', '/public/tokens', { body: { serviceId: A.id, citizenName: 'X', mobile: '123' } })).s === 400);
  ok('injection object -> 400', (await call('POST', '/public/tokens', { body: { serviceId: { $ne: 1 }, citizenName: 'X', mobile: '9820000099' } })).s === 400);
  ok('past date -> 400', (await book(7, { date: '2020-01-01' })).s === 400);

  // admin priority walk-in
  const pr = await call('POST', '/admin/tokens', { token: admin, body: { serviceId: A.id, citizenName: 'VIP', mobile: '9820000555', priority: 'Priority' } });
  ok('admin priority booking A-004', pr.s === 201 && pr.j.token.tokenNumber === 'A-004' && pr.j.token.priority === 'Priority', JSON.stringify(pr.j));
  const st = await call('GET', `/public/tokens/${b3.j.accessCode}`);
  ok('priority pushes normal token back (A-003 position 4)', st.j.position === 4, JSON.stringify(st.j));

  // staff flow
  ok('call-next before open -> 409', (await call('POST', '/staff/counter/call-next', { token: s1 })).s === 409);
  ok('open counter', (await call('POST', '/staff/counter/open', { token: s1 })).s === 200);
  ok('open twice -> 409', (await call('POST', '/staff/counter/open', { token: s1 })).s === 409);
  const n1 = await call('POST', '/staff/counter/call-next', { token: s1 });
  ok('priority token called first (A-004)', n1.j.token && n1.j.token.tokenNumber === 'A-004', JSON.stringify(n1.j));
  ok('call-next while serving -> 409', (await call('POST', '/staff/counter/call-next', { token: s1 })).s === 409);
  ok('close while serving -> 409', (await call('POST', '/staff/counter/close', { token: s1 })).s === 409);
  const dash = await call('GET', '/staff/counter', { token: s1 });
  ok('dashboard shows current + waiting', dash.j.currentToken && dash.j.currentToken.tokenNumber === 'A-004' && dash.j.waiting.find(w => w.name === 'Aadhaar Update').count === 3, JSON.stringify(dash.j));
  const pub = await call('GET', `/public/tokens/${b1.j.accessCode}`);
  ok('citizen sees nowServing A-004 and queue position', pub.j.nowServing === 'A-004' && pub.j.position === 1, JSON.stringify(pub.j));
  ok('complete token', (await call('POST', `/staff/tokens/${n1.j.token.id}/complete`, { token: s1 })).j.token.status === 'Completed');
  ok('complete again -> 404', (await call('POST', `/staff/tokens/${n1.j.token.id}/complete`, { token: s1 })).s === 404);

  // double-click race on call-next
  const race = await Promise.all([call('POST', '/staff/counter/call-next', { token: s1 }), call('POST', '/staff/counter/call-next', { token: s1 })]);
  const won = race.filter(r => r.s === 200 && r.j.token), lost = race.filter(r => r.s === 409);
  ok('double-click call-next: exactly one wins', won.length === 1 && lost.length === 1, JSON.stringify(race.map(r => [r.s, r.j])));
  ok('called token is A-001', won[0] && won[0].j.token.tokenNumber === 'A-001');
  ok('skip token', (await call('POST', `/staff/tokens/${won[0].j.token.id}/skip`, { token: s1 })).j.token.status === 'Skipped');

  // pause / resume
  ok('pause', (await call('POST', '/staff/counter/pause', { token: s1 })).s === 200);
  ok('call-next while paused -> 409', (await call('POST', '/staff/counter/call-next', { token: s1 })).s === 409);
  ok('resume', (await call('POST', '/staff/counter/resume', { token: s1 })).s === 200);

  // citizen cancel / reschedule
  const tomorrow = new Date(Date.now() + 86400000 * 1).toISOString().slice(0, 10);
  const rs = await call('POST', `/public/tokens/${b3.j.accessCode}/reschedule`, { body: { date: tomorrow } });
  ok('reschedule to a future date gets A-001 there', rs.s === 200 && rs.j.tokenNumber === 'A-001' && rs.j.date === tomorrow, JSON.stringify(rs.j));
  const cn = await call('POST', `/public/tokens/${b2.j.accessCode}/cancel`);
  ok('cancel waiting token', cn.s === 200 && cn.j.status === 'Cancelled');
  ok('cancel again -> 409', (await call('POST', `/public/tokens/${b2.j.accessCode}/cancel`)).s === 409);
  ok('bad access code -> 404', (await call('GET', '/public/tokens/nonsense')).s === 404);

  // queue drains: nothing waiting for today now
  const nx = await call('POST', '/staff/counter/call-next', { token: s1 });
  ok('call-next with empty queue returns null token', nx.s === 200 && nx.j.token === null, JSON.stringify(nx.j));
  ok('close counter when idle', (await call('POST', '/staff/counter/close', { token: s1 })).s === 200);

  // office scoping: staff3 (Income) cannot touch Aadhaar tokens
  ok('staff3 cannot complete other counter token', (await call('POST', `/staff/tokens/${n1.j.token.id}/complete`, { token: s3 })).s === 404);

  // admin token list + priority patch + cancel
  const list = await call('GET', '/admin/tokens', { token: admin });
  ok('admin list today tokens', list.s === 200 && list.j.count >= 8, `count=${list.j && list.j.count}`);
  const w = await book(9);
  const waitingList = (await call('GET', '/admin/tokens?status=Waiting', { token: admin })).j.tokens;
  const target = waitingList.find(t => t.tokenNumber === w.j.tokenNumber);
  ok('admin sets priority', (await call('PATCH', `/admin/tokens/${target.id}/priority`, { token: admin, body: { priority: 'Priority' } })).j.token.priority === 'Priority');

  // admin staff management
  const ctr = (await call('POST', '/admin/counters', { token: admin, body: { number: 4 } })).j.counter;
  const newStaff = await call('POST', '/admin/staff', { token: admin, body: { name: 'Staff Four', email: 'staff4@queue.local', password: 'Password@123', assignedCounter: ctr._id } });
  ok('admin creates staff', newStaff.s === 201 && !JSON.stringify(newStaff.j).includes('passwordHash'), JSON.stringify(newStaff.j));
  ok('second staff on same counter -> 409', (await call('POST', '/admin/staff', { token: admin, body: { name: 'Dup', email: 'dup@queue.local', password: 'Password@123', assignedCounter: ctr._id } })).s === 409);
  ok('new staff can log in and see counter', (await call('GET', '/staff/counter', { token: await login('staff4@queue.local') })).j.counter.number === 4);
  ok('duplicate email -> 409', (await call('POST', '/admin/staff', { token: admin, body: { name: 'Dup', email: 'staff4@queue.local', password: 'Password@123' } })).s === 409);
  ok('list staff', (await call('GET', '/admin/staff', { token: admin })).j.staff.length === 4);

  console.log(`\n${pass} passed, ${fail} failed`);
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });
