export function Alert({ children, kind = 'error' }) {
  if (!children) return null;
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Loading({ label = 'Loading...' }) {
  return <p className="muted" role="status">{label}</p>;
}

const BADGE = {
  Waiting: 'waiting', 'In Progress': 'progress', Completed: 'done', Skipped: 'warn', Cancelled: 'warn',
  Open: 'done', Paused: 'warn', Closed: 'muted', Priority: 'priority', Normal: 'muted',
  sent: 'done', pending: 'waiting', failed: 'warn',
};

export function StatusBadge({ status }) {
  return <span className={`badge badge-${BADGE[status] || 'muted'}`}>{status}</span>;
}

export function LiveDot({ connected }) {
  return (
    <span className={`live ${connected ? 'live-on' : 'live-off'}`}>
      <span className="live-dot" aria-hidden="true" />
      {connected ? 'Live' : 'Reconnecting...'}
    </span>
  );
}
