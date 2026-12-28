type Status = 'ok' | 'warn' | 'danger' | 'pending' | 'info';

const map: Record<Status, string> = {
  ok: 'pill pill-ok',
  warn: 'pill pill-warn',
  danger: 'pill pill-danger',
  pending: 'pill pill-pending',
  info: 'pill',
};

export function StatusPill({
  status = 'pending',
  children,
}: {
  status?: Status;
  children: React.ReactNode;
}) {
  return <span className={map[status]}>{children}</span>;
}
