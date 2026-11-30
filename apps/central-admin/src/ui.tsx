import type { ReactNode } from 'react';

export const Field = ({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) => (
  <div><label htmlFor={id} className="font-semibold block">{label}</label>{children}
    {error && <p id={`${id}-err`} className="text-sm text-[#b3261e] mt-1">{error}</p>}</div>
);
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <div className={`min-w-0 rounded-xl border border-plum-100 bg-white p-4 sm:p-5 ${className}`}>{children}</div>;
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => (
  <Card className="min-w-0"><p className="text-sm text-ink/75 break-words">{label}</p><p className="font-display text-2xl sm:text-3xl font-bold text-plum mt-1 break-words">{value}</p>{note && <p className="text-sm mt-1 text-ink/75 break-words">{note}</p>}</Card>
);
export const Badge = ({ children, tone = 'plum' }: { children: ReactNode; tone?: 'plum' | 'green' | 'red' | 'grey' }) => {
  const c = { plum: 'bg-plum-100 text-plum', green: 'bg-[#dff3e4] text-[#14532d]', red: 'bg-[#fde3e1] text-[#8a1c14]', grey: 'bg-mist text-ink' }[tone];
  return <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold ${c}`}>{children}</span>;
};
export const Alert = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-lg bg-[#fde3e1] text-[#8a1c14] p-3 font-semibold">{children}</p>;
export const btn = 'btn';
export const Spinner = () => <p role="status" className="py-8 text-center text-ink/75">Loading…</p>;
import { useEffect, useState } from 'react';
import { api } from './api';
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
