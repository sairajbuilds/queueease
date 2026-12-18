import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { connectSocket } from '../socket.js';
import { Alert, Loading, LiveDot, StatusBadge } from '../components/ui.jsx';

export function BoardIndex() {
  const [offices, setOffices] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/public/offices', { auth: false }).then((d) => setOffices(d.offices)).catch((e) => setError(e.message));
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!offices) return <Loading />;
  return (
    <>
      <h1>Live board</h1>
      <p>Pick an office to see which token each counter is serving. Open the link on a wall display for a full-screen board.</p>
      <ul>{offices.map((o) => <li key={o._id}><Link to={`/board/${o._id}`}>{o.name}{o.city ? `, ${o.city}` : ''}</Link></li>)}</ul>
    </>
  );
}


export default function Board() {
  const { officeId } = useParams();
  const [board, setBoard] = useState(null);
  const [office, setOffice] = useState(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;

    const refetch = () =>
      api(`/public/offices/${officeId}/board`, { auth: false })
        .then((b) => {
          if (alive) {
            setBoard(b);
            setError('');
          }
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });

    api('/public/offices', { auth: false })
      .then((d) => {
        if (alive) {
          setOffice(d.offices.find((o) => o._id === officeId) || null);
        }
      })
      .catch(() => {});

    refetch();

    const socket = connectSocket();

    socket.on('connect', () => {
      setLive(true);
      socket.emit('watch:board', { officeId }, (ack) => {
        if (alive && ack?.board) setBoard(ack.board);
      });
    });

    socket.on('disconnect', () => setLive(false));
    socket.on('board:update', (b) => {
      if (alive) setBoard(b);
    });

    const poll = setInterval(refetch, 20000);

    return () => {
      alive = false;
      clearInterval(poll);
      socket.close();
    };
  }, [officeId]);

  if (error && !board) return <Alert>{error}</Alert>;
  if (!board) return <Loading />;

  const totalWaiting = board.waiting.reduce(
    (total, service) => total + Number(service.waiting || 0),
    0
  );

  return (
    <main className="board-page">
      <header className="board-header">
        <div>
          <p className="board-eyebrow">CITIZEN SERVICE CENTRE</p>
          <h1>{office?.name || 'Live Queue Display'}</h1>
          <p className="board-subtitle">
            Real-time counter and queue information
          </p>
        </div>

        <div className={`board-live ${live ? 'connected' : ''}`}>
          <LiveDot connected={live} />
          <span>{live ? 'LIVE UPDATES' : 'RECONNECTING'}</span>
        </div>
      </header>

      <section className="board-summary">
        <div>
          <span className="board-section-label">TOTAL WAITING</span>
          <strong>{totalWaiting}</strong>
          <span className="board-summary-caption">
            Citizens in today's queue
          </span>
        </div>
        <div className="board-summary-side">
          <span className="board-section-label">SERVICE COUNTERS</span>
          <strong>{board.counters.length}</strong>
          <span className="board-summary-caption">Available counters</span>
        </div>
      </section>

      <section aria-labelledby="counter-heading">
        <div className="board-section-header">
          <div>
            <p className="board-eyebrow">COUNTER STATUS</p>
            <h2 id="counter-heading">Now Serving</h2>
          </div>
          <span className="board-section-label">
            {board.counters.length} COUNTERS
          </span>
        </div>

        <div className="board-grid" aria-live="polite">
          {board.counters.map((c) => (
            <article
              key={c.number}
              className={`board-card${c.nowServing ? '' : ' idle'}`}
              aria-label={`Counter ${c.number}`}
            >
              <div className="board-card-top">
                <span className="board-counter-label">
                  {c.label || `Counter ${c.number}`}
                </span>
                <StatusBadge status={c.status} />
              </div>

              <p className="board-token-label">
                {c.nowServing ? 'CURRENTLY SERVING' : 'COUNTER STATUS'}
              </p>

              <div className="serving">
                {c.nowServing || (c.status === 'Open' ? 'Ready' : '—')}
              </div>

              <div className="board-card-footer">
                {c.nowServing
                  ? 'Please proceed to this counter'
                  : c.status === 'Open'
                    ? 'Ready for next token'
                    : 'Currently unavailable'}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="board-waiting" aria-labelledby="waiting-heading">
        <div className="board-section-header">
          <div>
            <p className="board-eyebrow">QUEUE OVERVIEW</p>
            <h2 id="waiting-heading">Waiting Today</h2>
          </div>
          <span className="board-section-label">
            {board.waiting.length} SERVICES
          </span>
        </div>

        {board.waiting.length ? (
          <div className="waiting-grid" aria-live="polite">
            {board.waiting.map((w, index) => (
              <article className="waiting-card" key={w.service}>
                <div className={`waiting-icon waiting-icon-${index % 3}`}>
                  {String(index + 1).padStart(2, '0')}
                </div>

                <div className="waiting-card-info">
                  <h3>{w.service}</h3>
                  <p>People currently waiting</p>
                </div>

                <strong className="waiting-count">{w.waiting}</strong>
              </article>
            ))}
          </div>
        ) : (
          <div className="board-empty">
            <strong>No active queues</strong>
            <p>There are currently no citizens waiting for service.</p>
          </div>
        )}
      </section>

      {error && <p className="board-warning">{error}</p>}

      <footer className="board-footer">
        <span>QUEUE MANAGEMENT SYSTEM</span>
        <span>Live public information display</span>
      </footer>
    </main>
  );
}
