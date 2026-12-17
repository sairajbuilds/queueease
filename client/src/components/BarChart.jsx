// A small accessible bar chart: the picture is for sighted users, the table below is for everyone else.
export default function BarChart({ title, data, unit = '' }) {
  const width = 600;
  const height = 150;
  const pad = 8;
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = (width - pad * 2) / Math.max(1, data.length);
  const labelEvery = Math.ceil(data.length / 10);
  const total = data.reduce((n, d) => n + d.value, 0);

  return (
    <figure className="chart">
      <figcaption><strong>{title}</strong></figcaption>
      <svg viewBox={`0 0 ${width} ${height + 24}`} role="img" aria-label={`${title}. Total ${total}${unit}.`} className="bars">
        <line x1={pad} y1={height} x2={width - pad} y2={height} className="bars-axis" />
        {data.map((d, i) => {
          const h = (d.value / max) * (height - 14);
          const x = pad + i * slot;
          return (
            <g key={d.label}>
              <rect x={x + 2} y={height - h} width={Math.max(2, slot - 4)} height={h} rx="2">
                <title>{`${d.label}: ${d.value}${unit}`}</title>
              </rect>
              {d.value > 0 && data.length <= 14 && <text x={x + slot / 2} y={height - h - 3} textAnchor="middle" className="bars-value">{d.value}</text>}
              {i % labelEvery === 0 && <text x={x + slot / 2} y={height + 15} textAnchor="middle" className="bars-label">{d.short || d.label}</text>}
            </g>
          );
        })}
      </svg>
      <details>
        <summary>View as table</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{title.split(' by ')[1] ? title.split(' by ')[1] : 'Item'}</th><th>Value{unit ? ` (${unit.trim()})` : ''}</th></tr></thead>
            <tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td>{d.value}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
