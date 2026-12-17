import { useState } from 'react';
import { api } from '../../api.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, StatusBadge } from '../../components/ui.jsx';

export default function Staff() {
  const staff = useResource('/admin/staff');
  const counters = useResource('/admin/counters');
  const { run, error, busy } = useRunner(staff.reload);
  const [form, setForm] = useState({ name: '', email: '', password: '', assignedCounter: '' });
  const [resetFor, setResetFor] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  if (!staff.data || !counters.data) return staff.error ? <Alert>{staff.error}</Alert> : <Loading />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Staff</h2>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const body = { name: form.name, email: form.email, password: form.password };
          if (form.assignedCounter) body.assignedCounter = form.assignedCounter;
          await api('/admin/staff', { method: 'POST', body });
          setForm({ name: '', email: '', password: '', assignedCounter: '' });
        });
      }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="st-name">Name</label><input id="st-name" value={form.name} onChange={set('name')} required /></div>
          <div className="field"><label htmlFor="st-email">Email</label><input id="st-email" type="email" value={form.email} onChange={set('email')} required /></div>
          <div className="field"><label htmlFor="st-pass">Temporary password (8+ characters)</label><input id="st-pass" type="password" minLength={8} value={form.password} onChange={set('password')} required autoComplete="new-password" /></div>
          <div className="field">
            <label htmlFor="st-counter">Counter</label>
            <select id="st-counter" value={form.assignedCounter} onChange={set('assignedCounter')}>
              <option value="">Not assigned</option>
              {counters.data.counters.map((c) => <option key={c._id} value={c._id}>Counter {c.number}</option>)}
            </select>
          </div>
        </div>
        <p><button className="btn" type="submit" disabled={busy}>Add staff member</button></p>
      </form>
      <Alert>{error}</Alert>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Counter</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {staff.data.staff.map((s) => (
              <tr key={s.id}>
                <td>{s.name}<br /><span className="muted">{s.email}</span></td>
                <td>
                  <select aria-label={`Counter for ${s.name}`} value={(s.assignedCounter && s.assignedCounter.id) || ''} disabled={busy}
                    onChange={(e) => run(() => api(`/admin/staff/${s.id}`, { method: 'PATCH', body: { assignedCounter: e.target.value || null } }))}>
                    <option value="">Not assigned</option>
                    {counters.data.counters.map((c) => <option key={c._id} value={c._id}>Counter {c.number}</option>)}
                  </select>
                </td>
                <td><StatusBadge status={s.isActive ? 'Open' : 'Closed'} /> {s.isActive ? 'Active' : 'Disabled'}</td>
                <td>
                  {resetFor === s.id ? (
                    <div className="row">
                      <input aria-label={`New password for ${s.name}`} type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
                      <button className="btn btn-small" disabled={busy || newPassword.length < 8} onClick={() => run(async () => { await api(`/admin/staff/${s.id}`, { method: 'PATCH', body: { password: newPassword } }); setResetFor(null); setNewPassword(''); })}>Save</button>
                      <button className="btn btn-secondary btn-small" onClick={() => setResetFor(null)}>Cancel</button>
                    </div>
                  ) : (
                    <div className="row">
                      <button className="btn btn-secondary btn-small" onClick={() => { setResetFor(s.id); setNewPassword(''); }}>Reset password</button>
                      <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => run(() => api(`/admin/staff/${s.id}`, { method: 'PATCH', body: { isActive: !s.isActive } }))}>
                        {s.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
