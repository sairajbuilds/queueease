import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { dateRange, formatDate } from '../dates.js';
import { saveMyToken } from '../myTokens.js';
import { Alert, Loading } from '../components/ui.jsx';

export default function Book() {
  const navigate = useNavigate();
  const [offices, setOffices] = useState([]);
  const [officeId, setOfficeId] = useState('');
  const [date, setDate] = useState(''); // '' = today
  const [info, setInfo] = useState(null); // { date, services }
  const [serviceId, setServiceId] = useState('');
  const [form, setForm] = useState({ name: '', mobile: '', email: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api('/public/offices', { auth: false })
      .then((d) => { setOffices(d.offices); if (d.offices[0]) setOfficeId(d.offices[0]._id); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!officeId) return;
    setServiceId('');
    api(`/public/offices/${officeId}/services${date ? `?date=${date}` : ''}`, { auth: false })
      .then((d) => { setInfo(d); setError(''); })
      .catch((e) => setError(e.message));
  }, [officeId, date]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const body = { serviceId, citizenName: form.name, mobile: form.mobile };
      if (form.email) body.email = form.email;
      if (date) body.date = date;
      const t = await api('/public/tokens', { method: 'POST', body, auth: false });
      saveMyToken({ accessCode: t.accessCode, tokenNumber: t.tokenNumber, service: t.service.name, date: t.date });
      navigate(`/track/${t.accessCode}`, { state: { justBooked: true } });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  if (loading) return <Loading />;
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <>
      <h1>Book a token</h1>
      <form onSubmit={submit}>
        {offices.length > 1 && (
          <div className="field">
            <label htmlFor="office">Office</label>
            <select id="office" value={officeId} onChange={(e) => setOfficeId(e.target.value)}>
              {offices.map((o) => <option key={o._id} value={o._id}>{o.name}{o.city ? `, ${o.city}` : ''}</option>)}
            </select>
          </div>
        )}
        {offices.length === 1 && <p className="muted">{offices[0].name}{offices[0].address ? `, ${offices[0].address}` : ''}</p>}

        {info && (
          <div className="field">
            <label htmlFor="date">Date</label>
            <select id="date" value={date || info.date} onChange={(e) => setDate(e.target.value)}>
              {dateRange(info.date, 8).map((d, i) => (
                <option key={d} value={d}>{i === 0 ? 'Today' : formatDate(d)} ({d})</option>
              ))}
            </select>
          </div>
        )}

        <fieldset>
          <legend>Choose a service</legend>
          {!info && <Loading />}
          {info && info.services.length === 0 && <p>No services are available right now.</p>}
          {info && info.services.map((s) => {
            const full = s.tokensRemaining === 0;
            return (
              <label key={s.id} className={`service-option${serviceId === s.id ? ' selected' : ''}${full ? ' disabled' : ''}`}>
                <input type="radio" name="service" value={s.id} checked={serviceId === s.id} disabled={full} onChange={() => setServiceId(s.id)} />
                <span>
                  <strong>{s.name}</strong> <span className="muted">({s.department})</span><br />
                  <span className="muted">
                    About {s.avgDurationMin} min per person, {s.startTime} to {s.endTime} -{' '}
                    {full ? 'no tokens left' : `${s.tokensRemaining} tokens left`}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className="card">
          <div className="field">
            <label htmlFor="name">Full name</label>
            <input id="name" value={form.name} onChange={set('name')} required autoComplete="name" maxLength={100} />
          </div>
          <div className="field">
            <label htmlFor="mobile">Mobile number</label>
            <input id="mobile" type="tel" inputMode="tel" value={form.mobile} onChange={set('mobile')} required autoComplete="tel" aria-describedby="mobile-help" />
            <span id="mobile-help" className="muted">We send your token and turn updates by SMS.</span>
          </div>
          <div className="field">
            <label htmlFor="email">Email (optional)</label>
            <input id="email" type="email" value={form.email} onChange={set('email')} autoComplete="email" />
          </div>
        </div>

        <Alert>{error}</Alert>
        <button className="btn" type="submit" disabled={!serviceId || submitting}>
          {submitting ? 'Booking...' : 'Get my token'}
        </button>
      </form>
    </>
  );
}
