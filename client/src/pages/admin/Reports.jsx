
import { useEffect, useState } from 'react';
import { api, apiBlob } from '../../api.js';
import { addDays } from '../../dates.js';
import { useResource, useRunner } from '../../useResource.js';
import { Alert, Loading } from '../../components/ui.jsx';
import BarChart from '../../components/BarChart.jsx';

const show = (v, suffix = '') =>
  (v === null || v === undefined ? '-' : `${v}${suffix}`);

const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

function Kpi({ label, value, hint }) {
  return (
    <div className="card" style={{ marginBottom: 0 }}>
      <div className="muted">{label}</div>
      <div className="stat">{value}</div>
      {hint && (
        <div className="muted" style={{ fontSize: '0.85rem' }}>
          {hint}
        </div>
      )}
    </div>
  );
}

export default function Reports() {
  const [applied, setApplied] = useState(null);
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [today, setToday] = useState('');
  const [baseline, setBaseline] = useState('');
  const [saved, setSaved] = useState('');

  const query = applied
    ? `?from=${applied.from}&to=${applied.to}`
    : '';

  const report = useResource(`/admin/reports/summary${query}`);
  const office = useResource('/admin/office');

  const officeRunner = useRunner(async () => {
    await office.reload();
    await report.reload();
  });

  const download = useRunner();
  const data = report.data;

  useEffect(() => {
    if (!data) return;

    if (!applied) {
      setToday(data.range.to);
      setDraft({
        from: data.range.from,
        to: data.range.to,
      });
    }
  }, [data, applied]);

  useEffect(() => {
    if (office.data) {
      setBaseline(
        office.data.office.baselineWaitMin === null
          ? ''
          : String(office.data.office.baselineWaitMin)
      );
    }
  }, [office.data]);

  if (!data || !office.data) {
    return report.error ? <Alert>{report.error}</Alert> : <Loading />;
  }

  const { kpis, totals } = data;

  const updateRange = (field, value) => {
    const next = { ...draft, [field]: value };
    setDraft(next);

    if (
      next.from &&
      next.to &&
      next.from <= next.to
    ) {
      setApplied(next);
    }
  };

  const apply = (range) => {
    setDraft(range);
    setApplied(range);
  };

  const preset = (days) =>
    apply({
      from: addDays(today, -(days - 1)),
      to: today,
    });

  function saveBaseline(e) {
    e.preventDefault();
    setSaved('');

    officeRunner.run(async () => {
      const value =
        baseline === '' ? null : Number(baseline);

      await api('/admin/office', {
        method: 'PATCH',
        body: { baselineWaitMin: value },
      });

      setSaved(
        value === null
          ? 'Baseline cleared.'
          : 'Baseline saved.'
      );
    });
  }

  function exportCsv() {
    download.run(async () => {
      const blob = await apiBlob(
        `/admin/reports/export.csv?from=${data.range.from}&to=${data.range.to}`
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');

      a.href = url;
      a.download = `queue-report-${data.range.from}-to-${data.range.to}.csv`;

      document.body.appendChild(a);
      a.click();
      a.remove();

      URL.revokeObjectURL(url);
    });
  }

  const reduction = kpis.waitReductionPct;

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Reports</h2>

      <div className="card">
        <div className="row">
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="r-from">From</label>
            <input
              id="r-from"
              type="date"
              value={draft.from}
              onChange={(e) =>
                updateRange('from', e.target.value)
              }
            />
          </div>

          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="r-to">To</label>
            <input
              id="r-to"
              type="date"
              value={draft.to}
              onChange={(e) =>
                updateRange('to', e.target.value)
              }
            />
          </div>

          <span
            style={{ alignSelf: 'flex-end' }}
            className="row"
          >
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={!today}
              onClick={() => preset(1)}
            >
              Today
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={!today}
              onClick={() => preset(7)}
            >
              Last 7 days
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={!today}
              onClick={() => preset(30)}
            >
              Last 30 days
            </button>
          </span>
        </div>

        <p className="muted" style={{ marginBottom: 0 }}>
          Showing {data.range.from} to {data.range.to} (
          {data.range.days}{' '}
          {data.range.days === 1 ? 'day' : 'days'}
          ), up to 90 days. Times are in {data.timezone}.
        </p>
      </div>

      <Alert>{report.error || download.error}</Alert>

      <div
        className="grid"
        role="list"
        aria-label="Key figures"
      >
        <div role="listitem">
          <Kpi
            label="Average waiting time"
            value={show(kpis.avgWaitMin, ' min')}
            hint="Same-day bookings, from joining the queue (or opening time) until called"
          />
        </div>

        <div role="listitem">
          <Kpi
            label="Average service time"
            value={show(kpis.avgServiceMin, ' min')}
            hint="Time at the counter for completed tokens"
          />
        </div>

        <div role="listitem">
          <Kpi
            label="Completion rate"
            value={show(kpis.completionRate, '%')}
            hint="Completed / (completed + skipped + cancelled)"
          />
        </div>

        <div role="listitem">
          <Kpi
            label="Tokens served per day"
            value={show(kpis.avgDailyThroughput)}
            hint="Average over days with bookings"
          />
        </div>

        <div role="listitem">
          <Kpi
            label="Citizen satisfaction"
            value={
              kpis.satisfaction.responses
                ? `${kpis.satisfaction.average} / 5`
                : '-'
            }
            hint={`${kpis.satisfaction.responses} ${
              kpis.satisfaction.responses === 1
                ? 'rating'
                : 'ratings'
            }`}
          />
        </div>

        <div role="listitem">
          <Kpi
            label="Wait-time reduction"
            value={
              reduction === null ? '-' : `${reduction}%`
            }
            hint={
              kpis.baselineWaitMin
                ? `Compared with ${kpis.baselineWaitMin} min before`
                : 'Set a baseline below to see this'
            }
          />
        </div>
      </div>

      <p>
        {totals.booked} booked - {totals.completed} completed
        - {totals.skipped} skipped - {totals.cancelled}{' '}
        cancelled - {totals.open} still open.
        Peak hour:{' '}
        {data.peakHour === null
          ? '-'
          : hourLabel(data.peakHour)}
        .
      </p>

      <div
        className="grid"
        style={{
          gridTemplateColumns:
            'repeat(auto-fit, minmax(300px, 1fr))',
        }}
      >
        <div className="card" style={{ marginBottom: 0 }}>
          <BarChart
            title="Tokens completed by day"
            data={data.daily.map((d) => ({
              label: d.date,
              short: d.date.slice(5),
              value: d.completed,
            }))}
          />
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <BarChart
            title="Tokens called by hour"
            data={data.hourly.map((h) => ({
              label: hourLabel(h.hour),
              short: String(h.hour),
              value: h.called,
            }))}
          />
        </div>
      </div>

      <h3>Counters</h3>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Counter</th>
              <th>Tokens served</th>
              <th>Skipped</th>
              <th>Avg service time</th>
            </tr>
          </thead>

          <tbody>
            {data.counters.map((c) => (
              <tr key={c.number}>
                <td>{c.label}</td>
                <td>{c.served}</td>
                <td>{c.skipped}</td>
                <td>{show(c.avgServiceMin, ' min')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Services</h3>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Booked</th>
              <th>Completed</th>
              <th>Cancelled</th>
              <th>Avg wait</th>
              <th>Avg service time</th>
            </tr>
          </thead>

          <tbody>
            {data.services.length === 0 && (
              <tr>
                <td colSpan="6" className="muted">
                  No bookings in this period.
                </td>
              </tr>
            )}

            {data.services.map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td>{s.booked}</td>
                <td>{s.completed}</td>
                <td>{s.cancelled}</td>
                <td>{show(s.avgWaitMin, ' min')}</td>
                <td>{show(s.avgServiceMin, ' min')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row" style={{ margin: '1rem 0' }}>
        <button
          className="btn btn-secondary"
          onClick={exportCsv}
          disabled={download.busy}
        >
          Download CSV
        </button>

        <span className="muted">
          One row per token, without names or phone numbers.
        </span>
      </div>

      <section className="card" aria-labelledby="baseline">
        <h3 id="baseline" style={{ marginTop: 0 }}>
          Wait-time baseline
        </h3>

        <p className="muted">
          Enter the average waiting time before this system
          (for example from a manual survey). The report then
          shows how much it has dropped.
        </p>

        <form className="row" onSubmit={saveBaseline}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="baseline-input">
              Average wait before, in minutes
            </label>

            <input
              id="baseline-input"
              type="number"
              min="1"
              step="any"
              value={baseline}
              onChange={(e) =>
                setBaseline(e.target.value)
              }
            />
          </div>

          <button
            className="btn"
            type="submit"
            disabled={officeRunner.busy}
            style={{ alignSelf: 'flex-end' }}
          >
            Save
          </button>
        </form>

        <Alert>{officeRunner.error}</Alert>
        <Alert kind="success">{saved}</Alert>
      </section>

      <p className="muted">
        Server running for{' '}
        {Math.floor(data.system.serverUptimeSeconds / 3600)} h{' '}
        {Math.floor(
          (data.system.serverUptimeSeconds % 3600) / 60
        )}{' '}
        min. Uptime percentage needs an external monitor
        (set up with deployment).
      </p>
    </>
  );
}
