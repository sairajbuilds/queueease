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
        .then((b) => { if (alive) { setBoard(b); setError(''); } })
        .catch((e) => { if (alive) setError(e.message); });

    api('/public/offices', { auth: false }).then((d) => { if (alive) setOffice(d.offices.find((o) => o._id === officeId) || null); }).catch(() => {});
    refetch();

    const socket = connectSocket();
    socket.on('connect', () => {
      setLive(true);
      socket.emit('watch:board', { officeId }, (ack) => { if (alive && ack && ack.board) setBoard(ack.board); });
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('board:update', (b) => { if (alive) setBoard(b); });
    const poll = setInterval(refetch, 20000);
    return () => { alive = false; clearInterval(poll); socket.close(); };
  }, [officeId]);

  if (error && !board) return <Alert>{error}</Alert>;
  if (!board) return <Loading />;

  return (
    <>
      <div className="row spread">
        <h1>{office ? office.name : 'Now serving'}</h1>
        <LiveDot connected={live} />
      </div>
      <div className="board-grid" aria-live="polite">
        {board.counters.map((c) => (
          <section key={c.number} className={`board-card${c.nowServing ? '' : ' idle'}`} aria-label={`Counter ${c.number}`}>
            <h2>{c.label || `Counter ${c.number}`}</h2>
            <StatusBadge status={c.status} />
            <div className="serving">{c.nowServing || (c.status === 'Open' ? 'Ready' : '-')}</div>
          </section>
        ))}
      </div>
      <h2>Waiting today</h2>
      <ul>{board.waiting.map((w) => <li key={w.service}>{w.service}: {w.waiting}</li>)}</ul>
    </>
  );
}
