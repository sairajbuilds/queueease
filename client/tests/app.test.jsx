// Renders the real app against a running API (NODE_ENV=test npm start, fresh `npm run seed`).
// Run with:  TEST_API_URL=http://127.0.0.1:5000 npm test
import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import { AuthProvider } from '../src/auth.jsx';

const API = import.meta.env.VITE_API_URL;
const stamp = String(Date.now()).slice(-7);
const LONG = { timeout: 10000 };

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null;
  try { j = await res.json(); } catch (e) { /* none */ }
  return { s: res.status, j };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'Password@123' })).j.token;

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><App /></AuthProvider>
    </MemoryRouter>
  );
}

let admin, staffJwt, svc, officeId;

beforeAll(async () => {
  admin = await login('admin@queue.local');
  staffJwt = await login('staff1@queue.local');
  const dept = (await call('GET', '/admin/departments', admin)).j.departments[0]._id;
  svc = (await call('POST', '/admin/services', admin, {
    name: 'UI Test Service', prefix: 'U', department: dept, dailyTokenLimit: 100,
    avgDurationMin: 5, startTime: '00:00', endTime: '23:59',
  })).j.service;
  const c1 = (await call('GET', '/admin/counters', admin)).j.counters.find((c) => c.number === 1);
  await call('PATCH', `/admin/counters/${c1._id}`, admin, { services: [...c1.services.map((s) => s._id), svc._id] });
  officeId = (await call('GET', '/public/offices')).j.offices[0]._id;
});

// Staff calls tokens until ours is being served, then completes it.
async function serveAndComplete(tokenNumber) {
  await call('POST', '/staff/counter/open', staffJwt);
  for (let i = 0; i < 8; i += 1) {
    const next = (await call('POST', '/staff/counter/call-next', staffJwt)).j.token;
    if (next) await call('POST', `/staff/tokens/${next.id}/complete`, staffJwt);
    if (!next || next.tokenNumber === tokenNumber) break;
  }
  await call('POST', '/staff/counter/close', staffJwt);
}

const bookViaApi = (n) => call('POST', '/public/tokens', null, { serviceId: svc._id, citizenName: `Api ${n}`, mobile: `97${stamp}${n}` });

describe('citizen', () => {
  it('books a token through the form and lands on the tracking page', async () => {
    const user = userEvent.setup();
    renderAt('/book');
    await user.click(await screen.findByRole('radio', { name: /UI Test Service/ }, LONG));
    await user.type(screen.getByLabelText('Full name'), 'Test Citizen');
    await user.type(screen.getByLabelText('Mobile number'), `98${stamp}1`);
    await user.click(screen.getByRole('button', { name: 'Get my token' }));

    const number = await screen.findByTestId('token-number', {}, LONG);
    expect(number.textContent).toMatch(/^U-\d{3}$/);
    expect(await screen.findByText(/Your token is booked/)).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(localStorage.getItem('queue_my_tokens')).toContain(number.textContent);
  });

  it('shows a readable error for a bad mobile number', async () => {
    const user = userEvent.setup();
    renderAt('/book');
    await user.click(await screen.findByRole('radio', { name: /UI Test Service/ }, LONG));
    await user.type(screen.getByLabelText('Full name'), 'Bad Number');
    await user.type(screen.getByLabelText('Mobile number'), '123');
    await user.click(screen.getByRole('button', { name: 'Get my token' }));
    expect(await screen.findByRole('alert', {}, LONG)).toHaveTextContent(/valid mobile number/);
  });

  it('tracking page updates live when the token is called', async () => {
    const booked = (await bookViaApi(2)).j;
    renderAt(`/track/${booked.accessCode}`);
    expect((await screen.findByTestId('token-number', {}, LONG)).textContent).toBe(booked.tokenNumber);
    await screen.findByText('Live', {}, LONG); // socket connected

    // Staff calls tokens until ours comes up (earlier tests left others waiting)
    await call('POST', '/staff/counter/open', staffJwt);
    for (let i = 0; i < 6; i += 1) {
      const next = (await call('POST', '/staff/counter/call-next', staffJwt)).j.token;
      if (next && next.tokenNumber === booked.tokenNumber) break;
      if (next) await call('POST', `/staff/tokens/${next.id}/complete`, staffJwt);
    }
    expect(await screen.findByText(/go to Counter 1/, {}, LONG)).toBeInTheDocument();

    const ours = (await call('GET', '/staff/counter', staffJwt)).j.currentToken;
    await call('POST', `/staff/tokens/${ours.id}/complete`, staffJwt);
    expect(await screen.findByText(/Your service is complete/, {}, LONG)).toBeInTheDocument();
    await call('POST', '/staff/counter/close', staffJwt);
  });

  it('lets a citizen rate a completed service', async () => {
    const user = userEvent.setup();
    const booked = (await bookViaApi(6)).j;
    await serveAndComplete(booked.tokenNumber);
    renderAt(`/track/${booked.accessCode}`);
    expect(await screen.findByText('How was your service?', {}, LONG)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /5/ }));
    await user.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByText(/Thank you for your feedback/, {}, LONG)).toBeInTheDocument();
    expect(screen.queryByText('How was your service?')).not.toBeInTheDocument();
  });

  it('can cancel a waiting token', async () => {
    const user = userEvent.setup();
    const booked = (await bookViaApi(3)).j;
    renderAt(`/track/${booked.accessCode}`);
    await user.click(await screen.findByRole('button', { name: 'Cancel this token' }, LONG));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }));
    expect(await screen.findByText('This token was cancelled.', {}, LONG)).toBeInTheDocument();
  });

  it('shows the public board', async () => {
    renderAt(`/board/${officeId}`);
    expect(await screen.findByText('Waiting today', {}, LONG)).toBeInTheDocument();
    expect((await screen.findAllByText(/Counter 1/)).length).toBeGreaterThan(0);
  });
});

describe('staff', () => {
  it('rejects a wrong password with an error message', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'staff1@queue.local');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert', {}, LONG)).toHaveTextContent('Invalid email or password');
  });

  it('opens the counter, calls a token and completes it', async () => {
    const user = userEvent.setup();
    await bookViaApi(4);
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'staff1@queue.local');
    await user.type(screen.getByLabelText('Password'), 'Password@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByRole('heading', { name: /Counter 1/ }, LONG);
    await user.click(await screen.findByRole('button', { name: 'Open counter' }, LONG));
    await screen.findByRole('button', { name: 'Pause queue' }, LONG);

    const callNext = await screen.findByRole('button', { name: 'Call next token' }, LONG);
    await waitFor(() => expect(callNext).toBeEnabled(), LONG);
    await user.click(callNext);

    await user.click(await screen.findByRole('button', { name: 'Mark completed' }, LONG));
    expect(await screen.findByText('No token being served.', {}, LONG)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close counter' }));
    expect(await screen.findByRole('button', { name: 'Open counter' }, LONG)).toBeInTheDocument();
  });

  it('shows a permission message when staff open an admin page', async () => {
    localStorage.setItem('queue_auth_token', staffJwt);
    renderAt('/admin');
    expect(await screen.findByText(/do not have permission/, {}, LONG)).toBeInTheDocument();
  });

  it('sends visitors who are not logged in to the login page', async () => {
    renderAt('/staff');
    expect(await screen.findByRole('heading', { name: 'Staff and admin login' }, LONG)).toBeInTheDocument();
  });
});

describe('admin', () => {
  it('logs in, sees today\'s tokens, and adds a department', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'admin@queue.local');
    await user.type(screen.getByLabelText('Password'), 'Password@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/Tokens for \d{4}-\d{2}-\d{2}/, {}, LONG)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Departments' }));
    await user.type(await screen.findByLabelText('New department', {}, LONG), `UI Dept ${stamp}`);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText(`UI Dept ${stamp}`, {}, LONG)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Services' }));
    expect(await screen.findByText('UI Test Service', {}, LONG)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Notifications' }));
    expect(await screen.findByText('SMS and email delivery', {}, LONG)).toBeInTheDocument();
  });

  it('creates a priority walk-in token from the Today tab', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'admin@queue.local');
    await user.type(screen.getByLabelText('Password'), 'Password@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await user.selectOptions(await screen.findByLabelText('Service', {}, LONG), svc._id);
    await user.type(screen.getByLabelText('Name'), 'Walk In');
    await user.type(screen.getByLabelText('Mobile'), `96${stamp}5`);
    await user.click(screen.getByLabelText('Priority token'));
    await user.click(screen.getByRole('button', { name: 'Create token' }));
    expect(await screen.findByText(/created for Walk In/, {}, LONG)).toBeInTheDocument();
  });

  it('shows reports, saves a wait-time baseline, and offers the CSV download', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'admin@queue.local');
    await user.type(screen.getByLabelText('Password'), 'Password@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await user.click(await screen.findByRole('link', { name: 'Reports' }, LONG));
    expect(await screen.findByText('Average waiting time', {}, LONG)).toBeInTheDocument();
    expect(screen.getByText('Completion rate')).toBeInTheDocument();
    expect(screen.getByText('Citizen satisfaction')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Tokens completed by day/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Average wait before, in minutes'), '45');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Baseline saved.', {}, LONG)).toBeInTheDocument();
    expect(await screen.findByText('Compared with 45 min before', {}, LONG)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Last 30 days' }));
    expect(await screen.findByText(/\(30 days\)/, {}, LONG)).toBeInTheDocument();
  });
});
