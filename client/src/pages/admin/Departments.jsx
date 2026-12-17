import { useState } from 'react';
import { api } from '../../api.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading, StatusBadge } from '../../components/ui.jsx';

export default function Departments() {
  const { data, error: loadError, reload } = useResource('/admin/departments');
  const { run, error, busy } = useRunner(reload);
  const [name, setName] = useState('');
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');

  if (!data) return loadError ? <Alert>{loadError}</Alert> : <Loading />;

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Departments</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/admin/departments', { method: 'POST', body: { name } }); setName(''); }); }}>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="dept-name">New department</label>
          <input id="dept-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <button className="btn" type="submit" disabled={busy} style={{ alignSelf: 'flex-end' }}>Add</button>
      </form>
      <Alert>{error}</Alert>

      <div className="table-wrap" style={{ marginTop: '1rem' }}>
        <table>
          <thead><tr><th>Name</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {data.departments.map((d) => (
              <tr key={d._id}>
                <td>
                  {editId === d._id
                    ? <input aria-label={`Rename ${d.name}`} value={editName} onChange={(e) => setEditName(e.target.value)} />
                    : d.name}
                </td>
                <td><StatusBadge status={d.isActive ? 'Open' : 'Closed'} /> {d.isActive ? 'Active' : 'Inactive'}</td>
                <td className="row">
                  {editId === d._id ? (
                    <>
                      <button className="btn btn-small" disabled={busy} onClick={() => run(async () => { await api(`/admin/departments/${d._id}`, { method: 'PATCH', body: { name: editName } }); setEditId(null); })}>Save</button>
                      <button className="btn btn-secondary btn-small" onClick={() => setEditId(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button className="btn btn-secondary btn-small" onClick={() => { setEditId(d._id); setEditName(d.name); }}>Rename</button>
                      <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => run(() => api(`/admin/departments/${d._id}`, { method: 'PATCH', body: { isActive: !d.isActive } }))}>
                        {d.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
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
