import { Fragment, useEffect, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api';
import { Icon, type IconName } from './components/icons';
import { ThemeMenu } from './components/ThemeMenu';

export { Modal, ConfirmDialog, Menu, ToastProvider, useToast } from './components/overlay';
export { Icon } from './components/icons';

/* ───────── Form field ───────── */
export const Field = ({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) => (
  <div><label htmlFor={id} className="font-semibold block mb-1 text-heading">{label}</label>{children}
    {error && <p id={`${id}-err`} className="text-sm text-bad-fg mt-1">{error}</p>}</div>
);

/* ───────── Surfaces ───────── */
export const Card = ({ children, className = '', ...rest }: { children: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) =>
  <div {...rest} className={`card min-w-0 p-4 sm:p-5 ${className}`}>{children}</div>;

/** KPI card. `icon` is optional decoration; the label/value/note contract is unchanged. */
export const Stat = ({ label, value, note, icon }: { label: string; value: ReactNode; note?: string; icon?: IconName }) => (
  <Card className="min-w-0">
    <div className="flex items-start justify-between gap-3">
      <p className="text-sm text-muted break-words font-medium">{label}</p>
      {icon && <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-heading"><Icon name={icon} size={18} /></span>}
    </div>
    <p className="font-display text-2xl sm:text-[1.7rem] font-bold text-heading mt-1.5 break-words tracking-tight">{value}</p>
    {note && <p className="text-sm mt-1 text-muted break-words">{note}</p>}
  </Card>
);

export const Badge = ({ children, tone = 'plum' }: { children: ReactNode; tone?: 'plum' | 'green' | 'red' | 'grey' | 'amber' }) => {
  const c = { plum: 'bg-tint text-heading', green: 'bg-ok-bg text-ok-fg', red: 'bg-bad-bg text-bad-fg', grey: 'bg-subtle text-ink', amber: 'bg-warn-bg text-warn-fg' }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${c}`}>{children}</span>;
};

export const Alert = ({ children }: { children: ReactNode }) =>
  <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad-fg/25 bg-bad-bg text-bad-fg p-3 font-semibold"><Icon name="alert" size={18} className="mt-0.5" /><span>{children}</span></p>;
export const btn = 'btn';

/* ───────── Loading, empty and error states ───────── */
export const Spinner = () => (
  <div role="status" className="py-10 grid justify-items-center gap-3 text-muted">
    <div className="grid w-full max-w-md gap-3" aria-hidden="true"><div className="skeleton h-5 w-2/5" /><div className="skeleton h-16 w-full" /><div className="skeleton h-16 w-full" /></div>
    <span>Loading…</span>
  </div>
);
export const Skeleton = ({ className = '' }: { className?: string }) => <div aria-hidden="true" className={`skeleton ${className}`} />;
export const SkeletonStats = ({ count = 4 }: { count?: number }) => (
  <div role="status" aria-label="Loading overview" className={`grid grid-cols-2 gap-3 ${count > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
    {Array.from({ length: count }, (_, i) => <Card key={i}><Skeleton className="h-4 w-2/3" /><Skeleton className="h-8 w-1/2 mt-3" /><Skeleton className="h-3 w-3/4 mt-3" /></Card>)}
  </div>
);
export const EmptyState = ({ icon = 'inbox', title, children, action }: { icon?: IconName; title?: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="grid justify-items-center gap-2 py-8 text-center">
    <span className="grid size-12 place-items-center rounded-full bg-tint text-heading"><Icon name={icon} size={22} /></span>
    {title && <p className="font-semibold text-heading">{title}</p>}
    {children && <p className="text-muted max-w-sm">{children}</p>}
    {action}
  </div>
);
export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="grid gap-3"><Alert>{message}</Alert>{onRetry && <div><button className="btn btn-ghost" onClick={onRetry}>Try again</button></div>}</div>
);

/* ───────── Page structure ───────── */
export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0"><h1>{title}</h1>{subtitle && <p className="text-muted mt-1">{subtitle}</p>}</div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
export const Breadcrumbs = ({ items }: { items: { label: string; to?: string }[] }) => (
  <nav aria-label="Breadcrumb"><ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
    {items.map((c, i) => <Fragment key={i}>{i > 0 && <li aria-hidden="true"><Icon name="chevron-right" size={14} /></li>}
      <li className="min-w-0 truncate">{c.to && i < items.length - 1 ? <Link to={c.to} className="inline-flex min-h-11 items-center hover:text-heading hover:underline">{c.label}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined} className={i === items.length - 1 ? 'font-semibold text-heading' : ''}>{c.label}</span>}</li></Fragment>)}
  </ol></nav>
);
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { key: T; label: string }[]; value: T; onChange: (k: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-subtle p-1">
      {tabs.map((t) => <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={`min-h-11 shrink-0 rounded-lg px-4 text-sm font-semibold transition-colors ${value === t.key ? 'bg-surface text-heading shadow-card' : 'text-muted hover:text-heading'}`}>{t.label}</button>)}
    </div>
  );
}

/* ───────── Shared data hooks (unchanged) ───────── */
export function useTeam() {
  const [team, setTeam] = useState<{ id: string; fullName: string }[]>([]);
  useEffect(() => { api('/admin/team').then((r) => setTeam(r.team)).catch(() => undefined); }, []);
  return team;
}
export function useClients() {
  const [clients, setClients] = useState<{ id: number; name: string; company: string | null }[]>([]);
  useEffect(() => { api('/admin/clients?pageSize=100').then((r) => setClients(r.clients)).catch(() => undefined); }, []);
  return clients;
}
export const clientLabel = (c: { name: string; company: string | null }) => (c.company ? `${c.name} (${c.company})` : c.name);
export function useDepartments() {
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => { api('/admin/department-options').then((r) => setDepartments(r.departments)).catch(() => undefined); }, []);
  return departments;
}

/* ───────── Sign-in / reset screen layout ───────── */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] bg-canvas">
      <aside aria-hidden="true" className="hidden lg:flex flex-col justify-between p-12 text-white" style={{ background: 'linear-gradient(155deg,#251044 0%,#3A1B6B 60%,#251044 100%)' }}>
        <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-white/10 text-[#F2B84B] font-display text-xl font-bold ring-1 ring-white/15">JD</span><span className="font-display text-xl font-bold">JD Web Studios</span></div>
        <div><p className="font-display text-4xl font-bold leading-tight">JD Central</p><p className="mt-3 max-w-sm text-white/75 text-lg">The operating system for the JD Web Studios team.</p><div className="mt-8 h-1 w-16 rounded-full bg-[#F2B84B]" /></div>
        <p className="text-sm text-white/55">Internal use only</p>
      </aside>
      <main className="relative grid place-items-center p-4 sm:p-8">
        <div className="absolute right-3 top-3"><ThemeMenu /></div>
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-6 flex items-center gap-3"><span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-[#251044] text-[#F2B84B] font-display text-lg font-bold">JD</span><span className="font-display font-bold text-heading">JD Web Studios</span></div>
          <div className="card p-6 sm:p-7 grid gap-4">
            <div><h1 className="text-2xl">{title}</h1><p className="text-sm text-muted mt-1">{subtitle}</p></div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
