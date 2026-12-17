import { useState } from 'react';
import { api } from '../../api.js';
import { useQueueEvents, useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, LiveDot, StatusBadge } from '../../components/ui.jsx';

const STATUSES = ['Waiting', 'In Progress', 'Completed', 'Skipped', 'Cancelled'];
const EMPTY = { serviceId: '', citizenName: '', mobile: '', email: '', priority: false, override: false };

export default function Overview() {
  const [status, setStatus] = useState('');
  const tokens = useResource(`/admin/tokens${status ? `?status=${encodeURIComponent(status)}` : ''}`);
  const services = useResource('/admin/services');
  const { run, error, busy } = useRunner(tokens.reload);
  const connected = useQueueEvents(tokens.reload);
  const [form, setForm] = useState(EMPTY);
  const [added, setAdded] = useState('');

  if (!tokens.data || !services.data) return tokens.error ? <Alert>{tokens.error}</Alert> : <Loading />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const activeServices = services.data.services.filter((s) => s.isActive);

  function walkIn(e) {
    e.preventDefault();
    run(async () => {
      const body = { serviceId: form.serviceId, citizenName: form.citizenName, mobile: form.mobile, override: form.override };
      if (form.email) body.email = form.email;
      if (form.priority) body.priority = 'Priority';
      const r = await api('/admin/tokens', { method: 'POST', body });
      setAdded(`Token ${r.token.tokenNumber} created for ${r.token.citizenName}.`);
      setForm(EMPTY);
    });
  }

  return (
    <>
      <section className="card" aria-labelledby="walkin">
        <h2 id="walkin" style={{ marginTop: 0 }}>Book for a walk-in or urgent case</h2>
        <form onSubmit={walkIn}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="w-service">Service</label>
              <select id="w-service" value={form.serviceId} onChange={set('serviceId')} required>
                <option value="">Choose...</option>
                {activeServices.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="w-name">Name</label><input id="w-name" value={form.citizenName} onChange={set('citizenName')} required /></div>
            <div className="field"><label htmlFor="w-mobile">Mobile</label><input id="w-mobile" type="tel" value={form.mobile} onChange={set('mobile')} required /></div>
            <div className="field"><label htmlFor="w-email">Email (optional)</label><input id="w-email" type="email" value={form.email} onChange={set('email')} /></div>
          </div>
          <div className="row" style={{ marginTop: '0.75rem' }}>
            <label className="check"><input type="checkbox" checked={form.priority} onChange={set('priority')} /> Priority token</label>
            <label className="check"><input type="checkbox" checked={form.override} onChange={set('override')} /> Override daily limit and closing time</label>
            <button className="btn" type="submit" disabled={busy}>Create token</button>
          </div>
        </form>
        <Alert kind="success">{added}</Alert>
      </section>

      <Alert>{error || tokens.error}</Alert>

      <div className="row spread">
        <h2>Tokens for {tokens.data.date} ({tokens.data.count})</h2>
        <div className="row">
          <LiveDot connected={connected} />
          <label htmlFor="filter" className="sr-only">Filter by status</label>
          <select id="filter" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Token</th><th>Service</th><th>Citizen</th><th>Status</th><th>Counter</th><th>Actions</th></tr></thead>
          <tbody>
            {tokens.data.tokens.length === 0 && <tr><td colSpan="6" className="muted">No tokens yet.</td></tr>}
            {tokens.data.tokens.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.tokenNumber}</strong> {t.priority === 'Priority' && <StatusBadge status="Priority" />}</td>
                <td>{t.service}</td>
                <td>{t.citizenName}<br /><span className="muted">{t.mobile}</span></td>
                <td><StatusBadge status={t.status} /></td>
                <td>{t.counter || '-'}</td>
                <td>
                  {t.status === 'Waiting' && (
                    <div className="row">
                      <button className="btn btn-secondary btn-small" disabled={busy}
                        onClick={() => run(() => api(`/admin/tokens/${t.id}/priority`, { method: 'PATCH', body: { priority: t.priority === 'Priority' ? 'Normal' : 'Priority' } }))}>
                        {t.priority === 'Priority' ? 'Make normal' : 'Make priority'}
                      </button>
                      <button className="btn btn-danger btn-small" disabled={busy}
                        onClick={() => run(() => api(`/admin/tokens/${t.id}/cancel`, { method: 'POST' }))}>Cancel</button>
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
