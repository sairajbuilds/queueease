import { useState } from 'react';
import { api } from '../../api.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, StatusBadge } from '../../components/ui.jsx';

export default function Notifications() {
  const [status, setStatus] = useState('failed');
  const { data, error: loadError, reload } = useResource(`/admin/notifications${status ? `?status=${status}` : ''}`);
  const { run, error, busy } = useRunner(reload);

  if (!data) return loadError ? <Alert>{loadError}</Alert> : <Loading />;

  return (
    <>
      <h2 style={{ marginTop: 0 }}>SMS and email delivery</h2>
      <div className="grid">
        <div className="card"><div className="muted">Delivered</div><div className="stat">{data.counts.sent}</div></div>
        <div className="card"><div className="muted">Waiting or retrying</div><div className="stat">{data.counts.pending}</div></div>
        <div className="card"><div className="muted">Failed</div><div className="stat">{data.counts.failed}</div></div>
      </div>
      {data.counts.failed > 0 && <Alert>Some messages could not be delivered. Check the provider settings, then retry them below.</Alert>}
      <Alert>{error}</Alert>

      <div className="row">
        <label htmlFor="n-status">Show</label>
        <select id="n-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="failed">Failed</option>
          <option value="pending">Waiting or retrying</option>
          <option value="sent">Delivered</option>
          <option value="">All</option>
        </select>
        <button className="btn btn-secondary btn-small" onClick={reload}>Refresh</button>
      </div>

      <div className="table-wrap" style={{ marginTop: '1rem' }}>
        <table>
          <thead><tr><th>Token</th><th>Message</th><th>To</th><th>Status</th><th>Tries</th><th>Last error</th><th></th></tr></thead>
          <tbody>
            {data.notifications.length === 0 && <tr><td colSpan="7" className="muted">Nothing to show.</td></tr>}
            {data.notifications.map((n) => (
              <tr key={n.id}>
                <td>{n.token}</td>
                <td>{n.type} ({n.channel})</td>
                <td>{n.to}</td>
                <td><StatusBadge status={n.status} /></td>
                <td>{n.attempts}</td>
                <td>{n.lastError || ''}</td>
                <td>{n.status === 'failed' && <button className="btn btn-small" disabled={busy} onClick={() => run(() => api(`/admin/notifications/${n.id}/retry`, { method: 'POST' }))}>Retry</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
