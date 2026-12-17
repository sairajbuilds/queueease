import { useState } from 'react';
import { api } from '../../api.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, StatusBadge } from '../../components/ui.jsx';

const NEW = { name: '', prefix: '', department: '', avgDurationMin: 10, dailyTokenLimit: 100, startTime: '09:00', endTime: '17:00' };

export default function Services() {
  const services = useResource('/admin/services');
  const departments = useResource('/admin/departments');
  const { run, error, busy } = useRunner(services.reload);
  const [form, setForm] = useState(NEW);
  const [edit, setEdit] = useState(null); // service being edited

  if (!services.data || !departments.data) return services.error ? <Alert>{services.error}</Alert> : <Loading />;
  const activeDepts = departments.data.departments.filter((d) => d.isActive);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setE = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  function create(e) {
    e.preventDefault();
    run(async () => {
      await api('/admin/services', {
        method: 'POST',
        body: { ...form, avgDurationMin: Number(form.avgDurationMin), dailyTokenLimit: Number(form.dailyTokenLimit) },
      });
      setForm(NEW);
    });
  }

  function save() {
    run(async () => {
      await api(`/admin/services/${edit._id}`, {
        method: 'PATCH',
        body: {
          avgDurationMin: Number(edit.avgDurationMin), dailyTokenLimit: Number(edit.dailyTokenLimit),
          startTime: edit.startTime, endTime: edit.endTime, allowReschedule: edit.allowReschedule,
        },
      });
      setEdit(null);
    });
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Services</h2>
      <form className="card" onSubmit={create}>
        <div className="form-grid">
          <div className="field"><label htmlFor="s-name">Service name</label><input id="s-name" value={form.name} onChange={set('name')} required /></div>
          <div className="field"><label htmlFor="s-prefix">Token letter (1-3)</label><input id="s-prefix" value={form.prefix} onChange={set('prefix')} required maxLength={3} /></div>
          <div className="field">
            <label htmlFor="s-dept">Department</label>
            <select id="s-dept" value={form.department} onChange={set('department')} required>
              <option value="">Choose...</option>
              {activeDepts.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="s-avg">Minutes per person</label><input id="s-avg" type="number" min="1" value={form.avgDurationMin} onChange={set('avgDurationMin')} required /></div>
          <div className="field"><label htmlFor="s-limit">Daily token limit</label><input id="s-limit" type="number" min="1" value={form.dailyTokenLimit} onChange={set('dailyTokenLimit')} required /></div>
          <div className="field"><label htmlFor="s-start">Opens</label><input id="s-start" type="time" value={form.startTime} onChange={set('startTime')} required /></div>
          <div className="field"><label htmlFor="s-end">Closes</label><input id="s-end" type="time" value={form.endTime} onChange={set('endTime')} required /></div>
        </div>
        <p><button className="btn" type="submit" disabled={busy}>Add service</button></p>
      </form>
      <Alert>{error}</Alert>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Service</th><th>Letter</th><th>Min/person</th><th>Daily limit</th><th>Hours</th><th>Reschedule</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {services.data.services.map((s) => {
              const editing = edit && edit._id === s._id;
              return (
                <tr key={s._id}>
                  <td>{s.name}<br /><span className="muted">{s.department && s.department.name}</span></td>
                  <td>{s.prefix}</td>
                  <td>{editing ? <input aria-label={`Minutes per person for ${s.name}`} type="number" min="1" value={edit.avgDurationMin} onChange={setE('avgDurationMin')} /> : s.avgDurationMin}</td>
                  <td>{editing ? <input aria-label={`Daily limit for ${s.name}`} type="number" min="1" value={edit.dailyTokenLimit} onChange={setE('dailyTokenLimit')} /> : s.dailyTokenLimit}</td>
                  <td>
                    {editing ? (
                      <div className="row">
                        <input aria-label={`Opens for ${s.name}`} type="time" value={edit.startTime} onChange={setE('startTime')} />
                        <input aria-label={`Closes for ${s.name}`} type="time" value={edit.endTime} onChange={setE('endTime')} />
                      </div>
                    ) : `${s.startTime} - ${s.endTime}`}
                  </td>
                  <td>{editing ? <input aria-label={`Allow reschedule for ${s.name}`} type="checkbox" checked={edit.allowReschedule} onChange={setE('allowReschedule')} /> : (s.allowReschedule ? 'Yes' : 'No')}</td>
                  <td><StatusBadge status={s.isActive ? 'Open' : 'Closed'} /> {s.isActive ? 'Active' : 'Inactive'}</td>
                  <td className="row">
                    {editing ? (
                      <>
                        <button className="btn btn-small" disabled={busy} onClick={save}>Save</button>
                        <button className="btn btn-secondary btn-small" onClick={() => setEdit(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-secondary btn-small" onClick={() => setEdit({ ...s })}>Edit</button>
                        <button className="btn btn-secondary btn-small" disabled={busy}
                          onClick={() => run(() => s.isActive ? api(`/admin/services/${s._id}`, { method: 'DELETE' }) : api(`/admin/services/${s._id}`, { method: 'PATCH', body: { isActive: true } }))}>
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </button>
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
