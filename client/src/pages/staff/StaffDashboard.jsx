import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useQueueEvents, useRunner } from '../../useResource.js';
import { Alert, Loading, LiveDot, StatusBadge } from '../../components/ui.jsx';

export default function StaffDashboard() {
  const [data, setData] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, q] = await Promise.all([api('/staff/counter'), api('/staff/queue')]);
      setData(d);
      setQueue(q.tokens);
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  const connected = useQueueEvents(load);
  const { run, error, busy } = useRunner(load);

  const post = (path, label) => run(async () => {
    const r = await api(path, { method: 'POST' });
    setNotice(r && r.message ? r.message : label || '');
  });

  if (!data) return loadError ? <Alert>{loadError}</Alert> : <Loading />;

  const { counter, currentToken, waiting } = data;
  const status = counter.status;
  const totalWaiting = waiting.reduce((n, w) => n + w.count, 0);

  return (
    <>
      <div className="row spread">
        <h1>{counter.label || `Counter ${counter.number}`}</h1>
        <LiveDot connected={connected} />
      </div>
      <p className="row">
        <span>Status:</span> <StatusBadge status={status} />
        <span className="muted">Serves: {counter.services.map((s) => s.name).join(', ') || 'no services yet'}</span>
      </p>

      <div className="row" role="group" aria-label="Counter controls">
        {status === 'Closed' && <button className="btn" disabled={busy} onClick={() => post('/staff/counter/open', 'Counter opened')}>Open counter</button>}
        {status === 'Open' && <button className="btn btn-secondary" disabled={busy} onClick={() => post('/staff/counter/pause', 'Queue paused')}>Pause queue</button>}
        {status === 'Paused' && <button className="btn" disabled={busy} onClick={() => post('/staff/counter/resume', 'Queue resumed')}>Resume queue</button>}
        {status !== 'Closed' && <button className="btn btn-danger" disabled={busy || !!currentToken} onClick={() => post('/staff/counter/close', 'Counter closed')}>Close counter</button>}
      </div>

      <Alert>{error || loadError}</Alert>
      <Alert kind="info">{notice}</Alert>

      <section className="card" aria-labelledby="serving">
        <h2 id="serving">Now serving</h2>
        {currentToken ? (
          <>
            <p className="token-number">{currentToken.tokenNumber}</p>
            <p>
              {currentToken.citizenName} - {currentToken.mobile} - {currentToken.service}{' '}
              {currentToken.priority === 'Priority' && <StatusBadge status="Priority" />}
            </p>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => post(`/staff/tokens/${currentToken.id}/complete`, 'Marked completed')}>Mark completed</button>
              <button className="btn btn-danger" disabled={busy} onClick={() => post(`/staff/tokens/${currentToken.id}/skip`, 'Marked as skipped')}>Skip (not present)</button>
            </div>
          </>
        ) : (
          <>
            <p>No token being served.</p>
            <button className="btn" disabled={busy || status !== 'Open' || totalWaiting === 0} onClick={() => post('/staff/counter/call-next', '')}>
              Call next token
            </button>
            {status !== 'Open' && <p className="muted">Open or resume the counter to call tokens.</p>}
            {status === 'Open' && totalWaiting === 0 && <p className="muted">Nobody is waiting.</p>}
          </>
        )}
      </section>

      <section className="card" aria-labelledby="queue">
        <h2 id="queue">Waiting ({totalWaiting})</h2>
        {queue.length === 0 ? <p className="muted">The queue is empty.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Token</th><th>Service</th><th>Name</th><th>Priority</th></tr></thead>
              <tbody>
                {queue.map((t, i) => (
                  <tr key={t.id}>
                    <td>{i + 1}</td><td><strong>{t.tokenNumber}</strong></td><td>{t.service}</td><td>{t.citizenName}</td>
                    <td>{t.priority === 'Priority' ? <StatusBadge status="Priority" /> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
