import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getMyTokens } from '../myTokens.js';
import { formatDate } from '../dates.js';

export default function Home() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const mine = getMyTokens();

  function submit(e) {
    e.preventDefault();
    const match = code.trim().match(/[a-f0-9]{32}/i);
    if (match) {
      setError('');
      navigate(`/track/${match[0].toLowerCase()}`);
    } else {
      setError('Enter a valid tracking code or paste your tracking link.');
    }
  }

  return (
    <>
      <section className="hero">
        <div className="eyebrow">Government services, made simpler</div>
        <h1>Spend less time waiting. More time getting things done.</h1>
        <p>Book your service token before you visit. Follow your queue position live and arrive when your turn is getting close.</p>
        <div className="row">
          <Link className="btn" to="/book">Book a token <span aria-hidden="true">→</span></Link>
          <Link className="btn btn-secondary" to="/board">View live queue</Link>
        </div>
      </section>

      <section className="feature-grid" aria-label="How it works">
        <article className="feature"><strong>01 · Choose a service</strong><p>Find your office and select the service you need.</p></article>
        <article className="feature"><strong>02 · Get your token</strong><p>Receive a token number and a private tracking link.</p></article>
        <article className="feature"><strong>03 · Track your turn</strong><p>Check your position and estimated waiting time live.</p></article>
      </section>

      <section className="card" aria-labelledby="find">
        <div className="section-heading">
          <div><div className="eyebrow" style={{ color: 'var(--primary)' }}>Already have a token?</div><h2 id="find">Track your place in the queue</h2></div>
        </div>
        <form onSubmit={submit} className="row">
          <div className="field" style={{ margin: 0, flex: 1, minWidth: 220 }}>
            <label htmlFor="code">Tracking code or link</label>
            <input id="code" value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} placeholder="Paste your token tracking link" />
          </div>
          <button className="btn" type="submit" style={{ alignSelf: 'flex-end' }}>Track token</button>
        </form>
        {error && <p role="alert" className="alert alert-error">{error}</p>}
      </section>

      {mine.length > 0 && (
        <section className="card" aria-labelledby="mine">
          <div className="section-heading"><h2 id="mine">Your recent tokens</h2><span className="muted">Saved on this device</span></div>
          <ul>
            {mine.map((t) => (
              <li key={t.accessCode}><Link to={`/track/${t.accessCode}`}>{t.tokenNumber}</Link> · {t.service}, {formatDate(t.date)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
