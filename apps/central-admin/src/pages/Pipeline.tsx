import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Alert, Card, Spinner } from '../ui';
import { LeadRow } from './Leads';

export default function Pipeline() {
  const { can } = useAuth();
  const [dash, setDash] = useState<any>(null); const [stage, setStage] = useState('new_lead'); const [leads, setLeads] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const loadDash = useCallback(() => api('/admin/dashboard').then(setDash).catch((e) => setErr(e.message)), []);
  const loadLeads = useCallback(() => api(`/admin/leads?stage=${stage}&pageSize=100`).then((r) => setLeads(r.leads)).catch((e) => setErr(e.message)), [stage]);
  useEffect(() => { loadDash(); }, [loadDash]);
  useEffect(() => { setLeads(null); loadLeads(); }, [loadLeads]);
  async function move(id: number, to: string) {
    try { await api(`/admin/leads/${id}/stage`, { method: 'POST', body: { stage: to } }); await Promise.all([loadDash(), loadLeads()]); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not move lead.'); }
  }
  if (!dash) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <div className="grid gap-4">
      <h1 className="text-3xl font-bold text-plum">Pipeline</h1>
      {err && <Alert>{err}</Alert>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pipeline stages">
        {dash.stages.map((s: any) => (
          <button key={s.key} role="tab" aria-selected={stage === s.key} onClick={() => setStage(s.key)}
            className={`min-h-11 rounded-lg px-3 font-semibold border ${stage === s.key ? 'bg-plum text-white border-plum' : 'bg-white border-plum-100'}`}>{s.name} ({s.count})</button>))}
      </div>
      <Card>{!leads ? <Spinner /> : leads.length === 0 ? <p>No leads in this stage.</p> :
        <ul className="divide-y divide-plum-100">{leads.map((l) => (
          <div key={l.id}><LeadRow l={l} />
            {can('leads.write') && <div className="pb-3"><label htmlFor={`mv${l.id}`} className="sr-only">Move {l.name} to stage</label>
              <select id={`mv${l.id}`} className="field" value={stage} onChange={(e) => move(l.id, e.target.value)}>{dash.stages.map((s: any) => <option key={s.key} value={s.key}>Move to: {s.name}</option>)}</select></div>}
          </div>))}</ul>}</Card>
    </div>
  );
}
