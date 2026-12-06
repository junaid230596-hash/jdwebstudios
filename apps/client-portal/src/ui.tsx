import type { ReactNode } from 'react';
export const Field = ({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) => (
  <div><label htmlFor={id} className="font-semibold block">{label}</label>{children}{error && <p id={`${id}-err`} className="text-sm text-bad-fg mt-1">{error}</p>}</div>
);
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5 ${className}`}>{children}</div>;
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => (
  <Card className="min-w-0"><p className="text-sm text-muted break-words">{label}</p><p className="font-display text-2xl sm:text-3xl font-bold text-heading mt-1 break-words">{value}</p>{note && <p className="text-sm mt-1 text-muted break-words">{note}</p>}</Card>
);
export const Badge = ({ children, tone = 'plum' }: { children: ReactNode; tone?: 'plum' | 'green' | 'red' | 'grey' }) => {
  const c = { plum: 'bg-tint text-heading', green: 'bg-ok-bg text-ok-fg', red: 'bg-bad-bg text-bad-fg', grey: 'bg-subtle text-ink' }[tone];
  return <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold ${c}`}>{children}</span>;
};
export const Alert = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-lg bg-bad-bg text-bad-fg p-3 font-semibold">{children}</p>;
export const Spinner = () => <p role="status" className="py-8 text-center text-muted">Loading…</p>;
