import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { connectSocket } from '../socket.js';
import { addDays, formatDate } from '../dates.js';
import { Alert, Loading, LiveDot, StatusBadge } from '../components/ui.jsx';

const ENDED = {
  Completed: 'Your service is complete. Thank you!',
  Skipped: 'Your token was skipped because you were not present when it was called. Please book a new token if you still need service.',
  Cancelled: 'This token was cancelled.',
};

export default function Track() {
  const { accessCode } = useParams();
  const location = useLocation();
  const [token, setToken] = useState(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');

  useEffect(() => {
    let alive = true;
    const refetch = () =>
      api(`/public/tokens/${accessCode}`, { auth: false })
        .then((t) => { if (alive) { setToken(t); setError(''); } })
        .catch((e) => { if (alive) setError(e.message); });

    refetch();
    const socket = connectSocket();
    socket.on('connect', () => {
      setLive(true);
      socket.emit('watch:token', { accessCode }, (ack) => { if (alive && ack && ack.token) setToken(ack.token); });
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('token:update', (u) => { if (alive && u.accessCode === accessCode) setToken(u); });
    const poll = setInterval(refetch, 30000); // safety net if live updates are blocked

    return () => { alive = false; clearInterval(poll); socket.close(); };
  }, [accessCode]);

  async function act(path, body) {
    setBusy(true);
    setError('');
    try {
      setToken(await api(`/public/tokens/${accessCode}/${path}`, { method: 'POST', body, auth: false }));
      setConfirmCancel(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!token) return error ? <><Alert>{error}</Alert><p><Link to="/">Back to home</Link></p></> : <Loading />;

  const today = new Date().toISOString().slice(0, 10);
  const options = Array.from({ length: 8 }, (_, i) => addDays(today, i)).filter((d) => d !== token.date);
  const waiting = token.status === 'Waiting';

  return (
    <>
      {location.state && location.state.justBooked && (
        <Alert kind="success">Your token is booked. Keep this page open, or save its link to check back later.</Alert>
      )}

      <div className="row spread">
        <h1>Your token</h1>
        <LiveDot connected={live} />
      </div>

      <section className="card" aria-labelledby="tk">
        <p className="muted" id="tk">{token.service.name} - {formatDate(token.date)}</p>
        <p className="token-number" data-testid="token-number">{token.tokenNumber}</p>
        <p><StatusBadge status={token.status} /> {token.priority === 'Priority' && <StatusBadge status="Priority" />}</p>

        {/* Screen readers announce changes here */}
        <div aria-live="polite" role="status">
          {waiting && (
            <div className="grid">
              <div><div className="muted">Your position</div><div className="stat">{token.position}</div></div>
              <div><div className="muted">Estimated wait</div><div className="stat">about {token.estimatedWaitMin} min</div></div>
              <div><div className="muted">Now serving</div><div className="stat">{token.nowServing || 'Not started'}</div></div>
            </div>
          )}
          {token.status === 'In Progress' && (
            <p className="stat">It is your turn. Please go to Counter {token.counter && token.counter.number}.</p>
          )}
          {ENDED[token.status] && <p>{ENDED[token.status]}</p>}
        </div>
      </section>

      <Alert>{error}</Alert>

      {token.status === 'Completed' && token.rating === null && (
        <section className="card" aria-labelledby="fb">
          <h2 id="fb" style={{ marginTop: 0 }}>How was your service?</h2>
          <fieldset>
            <legend className="sr-only">Rating from 1 (poor) to 5 (excellent)</legend>
            <div className="row">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="check">
                  <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
                  {n}{n === 1 ? ' (poor)' : n === 5 ? ' (excellent)' : ''}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="comment">Comment (optional)</label>
            <input id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} />
          </div>
          <button className="btn" disabled={!rating || busy} onClick={() => act('feedback', { rating, ...(comment ? { comment } : {}) })}>
            Send feedback
          </button>
        </section>
      )}
      {token.status === 'Completed' && token.rating !== null && (
        <Alert kind="success">Thank you for your feedback. You rated this service {token.rating} out of 5.</Alert>
      )}

      {waiting && (
        <section className="card" aria-labelledby="manage">
          <h2 id="manage">Change of plans?</h2>
          <div className="row">
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="resched">Move to another day</label>
              <select id="resched" value={newDate} onChange={(e) => setNewDate(e.target.value)}>
                <option value="">Choose a date</option>
                {options.map((d) => <option key={d} value={d}>{formatDate(d)} ({d})</option>)}
              </select>
            </div>
            <button className="btn btn-secondary" style={{ alignSelf: 'flex-end' }} disabled={!newDate || busy} onClick={() => act('reschedule', { date: newDate })}>
              Move my token
            </button>
          </div>
          <p className="muted">You will get a new token number on the new date.</p>

          {!confirmCancel ? (
            <button className="btn btn-danger" onClick={() => setConfirmCancel(true)}>Cancel this token</button>
          ) : (
            <div className="row" role="group" aria-label="Confirm cancellation">
              <strong>Cancel this token?</strong>
              <button className="btn btn-danger" disabled={busy} onClick={() => act('cancel')}>Yes, cancel it</button>
              <button className="btn btn-secondary" onClick={() => setConfirmCancel(false)}>Keep my token</button>
            </div>
          )}
        </section>
      )}
      <p><Link to="/">Back to home</Link></p>
    </>
  );
}
