import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { Alert, Badge, Card, Spinner, Stat } from '../ui';
import { useAuth } from '../auth';

type Overview = {
  organization: { name: string; description: string };
  units: Array<{ id: number; key: string; name: string; unit_type: string; website_url: string | null; status: string; department_count: number; position_count: number }>;
  departments: Array<{ id: number; key: string; name: string; department_scope: string; description: string; position_count: number }>;
  positions: Array<{ id: number; key: string; title: string; position_type: string; responsibilities: string; is_founder_reserved: boolean; department_name: string; department_scope: string }>;
  workforce: Array<{ worker_type: string; status: string; count: number }>;
  aiAssignments: Array<{ status: string; count: number }>;
  goals: Array<{ status: string; count: number }>;
  approvals: Array<{ status: string; count: number }>;
  note: string;
};

const sum = (items: Array<{ count: number }>) => items.reduce((n, x) => n + x.count, 0);
const scopeLabel = (s: string) => s === 'group' ? 'Headquarters' : s === 'agency' ? 'Agency' : 'Blinxot';

export default function Group() {
  const { can } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [workers, setWorkers] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [assignmentWorker, setAssignmentWorker] = useState('');
  const [assignmentName, setAssignmentName] = useState('');
  const [assignmentUnit, setAssignmentUnit] = useState('');
  const [workerName, setWorkerName] = useState('');
  const [provider, setProvider] = useState('ChatGPT');
  const [modelName, setModelName] = useState('');
  const [positionId, setPositionId] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const load = () => { api<Overview>('/admin/group/overview').then(setData).catch((e) => setError(e.message)); if (can('workforce.read')) { api('/admin/group/workforce').then((r) => setWorkers(r.workforce)).catch(() => undefined); api('/admin/group/assignments').then((r) => setAssignments(r.assignments)).catch(() => undefined); } };
  useEffect(() => { load(); }, []);
  async function addAIWorker(e: FormEvent) {
    e.preventDefault(); setSaveError(''); setSaving(true);
    try { await api('/admin/group/workforce', { method: 'POST', body: { displayName: workerName, workerType: 'ai', provider, modelName: modelName || null, positionId: positionId ? Number(positionId) : null } });
      setWorkerName(''); setModelName(''); setPositionId(''); load();
    } catch (err) { setSaveError(err instanceof Error ? err.message : 'Could not create the AI profile.'); } finally { setSaving(false); }
  }
  async function addAssignment(e: FormEvent) { e.preventDefault(); setSaveError(''); setSaving(true); try { await api('/admin/group/assignments', { method: 'POST', body: { workforceProfileId: Number(assignmentWorker), assignmentName, businessUnitId: assignmentUnit ? Number(assignmentUnit) : null, allowedActions: ['research','draft_content','analyze_data','prepare_reports'], restrictedActions: ['spend_money','send_external_messages','publish_content','deploy_production','access_secrets'] } }); setAssignmentName(''); setAssignmentWorker(''); setAssignmentUnit(''); api('/admin/group/assignments').then((r) => setAssignments(r.assignments)).catch(() => undefined); load(); } catch (err) { setSaveError(err instanceof Error ? err.message : 'Could not create assignment.'); } finally { setSaving(false); } }
  async function changeAssignment(id: number, status: string) { try { await api(`/admin/group/assignments/${id}/status`, { method: 'PATCH', body: { status } }); const r = await api('/admin/group/assignments'); setAssignments(r.assignments); } catch (err) { setSaveError(err instanceof Error ? err.message : 'Could not update assignment.'); } }
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;
  const planned = sum(data.workforce.filter((x) => x.status === 'planned'));
  const active = sum(data.workforce.filter((x) => x.status === 'active'));
  return <div className="grid gap-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-sm font-semibold text-ink/70">Central headquarters</p><h1 className="text-3xl font-bold text-plum">JD Group</h1><p className="mt-1 max-w-2xl text-ink/75">{data.organization.description}</p></div>
      <Badge tone="green">Organization structure loaded</Badge>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Business units" value={data.units.length} />
      <Stat label="Departments" value={data.departments.length} />
      <Stat label="Defined positions" value={data.positions.length} />
      <Stat label="Active workforce profiles" value={active} note={`${planned} planned profiles`} />
    </div>
    <section className="grid gap-3">
      <h2 className="text-xl font-bold text-plum">Business divisions</h2>
      <div className="grid gap-3 lg:grid-cols-2">{data.units.map((unit) => <Card key={unit.key}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold text-plum">{unit.name}</h3><Badge tone={unit.status === 'active' ? 'green' : 'grey'}>{unit.status}</Badge></div>
        <p className="mt-1 text-sm text-ink/70">{unit.unit_type === 'agency' ? 'Client services and digital delivery' : 'Independent SaaS product division'}</p>
        <div className="mt-4 grid grid-cols-2 gap-3"><Stat label="Departments" value={unit.department_count} /><Stat label="Positions" value={unit.position_count} /></div>
        {unit.website_url && <a className="mt-3 inline-block text-sm font-semibold text-plum underline" href={unit.website_url} target="_blank" rel="noreferrer">Visit website</a>}
      </Card>)}</div>
    </section>
    <section className="grid gap-3">
      <h2 className="text-xl font-bold text-plum">Departments and positions</h2>
      <div className="grid gap-3">{data.departments.map((dept) => <Card key={dept.key}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-plum">{dept.name}</h3><p className="text-sm text-ink/70">{dept.description}</p></div><Badge tone="grey">{scopeLabel(dept.department_scope)}</Badge></div>
        <p className="mt-3 text-sm font-semibold">{dept.position_count} defined positions</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">{data.positions.filter((p) => p.department_scope === dept.department_scope && p.department_name === dept.name).map((p) => <li key={p.key} className="rounded-lg border border-plum-100 p-3"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{p.title}</span>{p.is_founder_reserved && <Badge tone="plum">Founder</Badge>}</div><p className="mt-1 text-xs text-ink/70">{p.responsibilities}</p></li>)}</ul>
      </Card>)}</div>
    </section>
    <section className="grid gap-3">
      <h2 className="text-xl font-bold text-plum">AI workforce registry</h2>
      {can('workforce.manage') && <Card><h3 className="font-bold text-plum">Register an AI worker role</h3><p className="mt-1 text-sm text-ink/70">This creates a planned profile only. It does not launch an autonomous agent or grant system access.</p>
        <form onSubmit={addAIWorker} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Worker display name<input className="min-h-11 rounded-lg border border-plum-100 px-3 font-normal" value={workerName} onChange={(e) => setWorkerName(e.target.value)} minLength={2} maxLength={120} required placeholder="e.g. Agency SEO Analyst" /></label>
          <label className="grid gap-1 text-sm font-semibold">Position<select className="min-h-11 rounded-lg border border-plum-100 px-3 font-normal" value={positionId} onChange={(e) => setPositionId(e.target.value)}><option value="">Choose a position (optional)</option>{data.positions.map((p) => <option key={p.id} value={p.id}>{p.title} — {p.department_name}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">AI provider<select className="min-h-11 rounded-lg border border-plum-100 px-3 font-normal" value={provider} onChange={(e) => setProvider(e.target.value)}><option>ChatGPT</option><option>Claude</option><option>Other</option></select></label>
          <label className="grid gap-1 text-sm font-semibold">Model name (optional)<input className="min-h-11 rounded-lg border border-plum-100 px-3 font-normal" value={modelName} onChange={(e) => setModelName(e.target.value)} maxLength={120} placeholder="Exact model, if selected" /></label>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><button className="btn btn-primary" disabled={saving || workerName.trim().length < 2}>{saving ? 'Saving…' : 'Create planned AI profile'}</button>{saveError && <span role="alert" className="text-sm text-[#b3261e]">{saveError}</span>}</div>
        </form></Card>}
      <div className="grid gap-3 sm:grid-cols-2">{workers.map((w) => <Card key={w.id}><div className="flex items-center justify-between gap-2"><h3 className="font-bold text-plum">{w.display_name}</h3><Badge tone={w.status === 'active' ? 'green' : 'grey'}>{w.status}</Badge></div><p className="mt-1 text-sm">{w.position_title || 'Position not assigned'} · {w.department_name || 'No department'}</p><p className="mt-1 text-xs text-ink/70">{w.worker_type === 'ai' ? `${w.provider || 'AI provider'}${w.model_name ? ` · ${w.model_name}` : ''}` : 'Human workforce profile'}</p></Card>)}</div>
      {can('workforce.manage') && <Card><h3 className="font-bold text-plum">Assign an AI worker</h3><p className="mt-1 text-sm text-ink/70">Assignments start as planned records. Activating one does not launch an external agent.</p><form onSubmit={addAssignment} className="mt-3 grid gap-3 sm:grid-cols-3"><label className="grid gap-1 text-sm font-semibold">AI profile<select className="field" required value={assignmentWorker} onChange={e=>setAssignmentWorker(e.target.value)}><option value="">Choose AI profile</option>{workers.filter(w=>w.worker_type==='ai'&&w.status!=='inactive').map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label><label className="grid gap-1 text-sm font-semibold">Assignment name<input className="field" required minLength={2} maxLength={150} value={assignmentName} onChange={e=>setAssignmentName(e.target.value)} placeholder="e.g. Weekly SEO research"/></label><label className="grid gap-1 text-sm font-semibold">Business division<select className="field" value={assignmentUnit} onChange={e=>setAssignmentUnit(e.target.value)}><option value="">Shared / unassigned</option>{data.units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><button className="btn btn-primary sm:col-span-3" disabled={saving||!assignmentWorker||assignmentName.trim().length<2}>Create planned assignment</button></form>{saveError&&<p role="alert" className="mt-2 text-sm text-[#b3261e]">{saveError}</p>}</Card>}
      <div className="grid gap-3 sm:grid-cols-2">{assignments.map(a=><Card key={a.id}><div className="flex justify-between gap-2"><h3 className="font-bold text-plum">{a.assignment_name}</h3><Badge tone={a.status==='active'?'green':'grey'}>{a.status}</Badge></div><p className="mt-1 text-sm">{a.worker_name} · {a.provider||'AI'} · {a.business_unit_name||'Shared'}</p><p className="mt-2 text-xs text-ink/70">Allowed: {(a.allowed_actions||[]).join(', ')||'None specified'}<br/>Restricted: {(a.restricted_actions||[]).join(', ')}</p>{can('workforce.manage')&&<div className="mt-3 flex flex-wrap gap-2">{(a.status==='active'?['paused','retired']:a.status==='retired'?[]:['active','retired']).map((st:string)=><button key={st} className="btn btn-ghost" onClick={()=>changeAssignment(a.id,st)}>{st}</button>)}</div>}</Card>)}</div>
      <h2 className="text-xl font-bold text-plum">Workforce and governance</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><p className="text-sm font-semibold">AI assignments</p><p className="mt-1 text-2xl font-bold text-plum">{sum(data.aiAssignments)}</p><p className="text-xs text-ink/70">Planned and active assignment records</p></Card>
        <Card><p className="text-sm font-semibold">Strategic goals</p><p className="mt-1 text-2xl font-bold text-plum">{sum(data.goals)}</p><p className="text-xs text-ink/70">Recorded company objectives</p></Card>
        <Card><p className="text-sm font-semibold">Approval requests</p><p className="mt-1 text-2xl font-bold text-plum">{sum(data.approvals)}</p><p className="text-xs text-ink/70">Requests awaiting or past decision</p></Card>
        <Card><p className="text-sm font-semibold">Workforce profiles</p><p className="mt-1 text-2xl font-bold text-plum">{sum(data.workforce)}</p><p className="text-xs text-ink/70">Human and AI profile records</p></Card>
      </div>
    </section>
    <p className="text-sm text-ink/70">{data.note} The organization chart is a role catalogue, not a record of hired staff.</p>
  </div>;
}
