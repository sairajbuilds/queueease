import { useState } from 'react';
import { api } from '../../api.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, StatusBadge } from '../../components/ui.jsx';

function ServicePicker({ services, selected, onChange, idPrefix }) {
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset>
      <legend className="sr-only">Services handled</legend>
      <div className="row">
        {services.map((s) => (
          <label key={s._id} className="check" htmlFor={`${idPrefix}-${s._id}`}>
            <input id={`${idPrefix}-${s._id}`} type="checkbox" checked={selected.includes(s._id)} onChange={() => toggle(s._id)} /> {s.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Counters() {
  const counters = useResource('/admin/counters');
  const services = useResource('/admin/services');
  const { run, error, busy } = useRunner(counters.reload);
  const [form, setForm] = useState({ number: '', label: '', services: [] });
  const [edit, setEdit] = useState(null);

  if (!counters.data || !services.data) return counters.error ? <Alert>{counters.error}</Alert> : <Loading />;
  const active = services.data.services.filter((s) => s.isActive);

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Counters</h2>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api('/admin/counters', { method: 'POST', body: { number: Number(form.number), ...(form.label ? { label: form.label } : {}), services: form.services } });
          setForm({ number: '', label: '', services: [] });
        });
      }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="c-number">Counter number</label><input id="c-number" type="number" min="1" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} required /></div>
          <div className="field"><label htmlFor="c-label">Label (optional)</label><input id="c-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></div>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>Services this counter handles:</p>
        <ServicePicker services={active} selected={form.services} onChange={(s) => setForm({ ...form, services: s })} idPrefix="new-c" />
        <button className="btn" type="submit" disabled={busy}>Add counter</button>
      </form>
      <Alert>{error}</Alert>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Counter</th><th>Status</th><th>Services</th><th>Actions</th></tr></thead>
          <tbody>
            {counters.data.counters.map((c) => {
              const editing = edit && edit._id === c._id;
              return (
                <tr key={c._id}>
                  <td>
                    {editing ? <input aria-label={`Label for counter ${c.number}`} value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} /> : <><strong>{c.number}</strong> {c.label}</>}
                  </td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>
                    {editing
                      ? <ServicePicker services={active} selected={edit.services} onChange={(s) => setEdit({ ...edit, services: s })} idPrefix={`c-${c._id}`} />
                      : c.services.map((s) => s.name).join(', ') || <span className="muted">none</span>}
                  </td>
                  <td className="row">
                    {editing ? (
                      <>
                        <button className="btn btn-small" disabled={busy} onClick={() => run(async () => { await api(`/admin/counters/${c._id}`, { method: 'PATCH', body: { label: edit.label, services: edit.services } }); setEdit(null); })}>Save</button>
                        <button className="btn btn-secondary btn-small" onClick={() => setEdit(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-secondary btn-small" onClick={() => setEdit({ _id: c._id, label: c.label || '', services: c.services.map((s) => s._id) })}>Edit</button>
                        <button className="btn btn-danger btn-small" disabled={busy} onClick={() => run(() => api(`/admin/counters/${c._id}`, { method: 'DELETE' }))}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
