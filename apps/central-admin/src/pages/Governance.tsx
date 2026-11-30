import { useEffect, useState, type FormEvent } from 'react';
import { api, inr, fmtDateTime } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Spinner } from '../ui';

type Goal = { id:number; title:string; description:string|null; target_value:string|null; current_value:string|null; unit_label:string|null; due_on:string|null; status:string; business_unit_name:string|null; department_name:string|null; owner_name:string|null };
type Approval = { id:number; request_type:string; title:string; details:string; amount_paise:number|null; status:string; decision_note:string|null; created_at:string; requested_by_name:string|null; business_unit_name:string|null };

export default function Governance() {
  const { can } = useAuth();
  const [goals,setGoals] = useState<Goal[]>([]);
  const [approvals,setApprovals] = useState<Approval[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [goalTitle,setGoalTitle] = useState('');
  const [goalDescription,setGoalDescription] = useState('');
  const [dueOn,setDueOn] = useState('');
  const [approvalType,setApprovalType] = useState('strategy');
  const [approvalTitle,setApprovalTitle] = useState('');
  const [approvalDetails,setApprovalDetails] = useState('');
  const [busy,setBusy] = useState(false);
  const refresh = async () => { setLoading(true); setError(''); try { const [g,a] = await Promise.all([api<{goals:Goal[]}>('/admin/group/goals'),api<{approvals:Approval[]}>('/admin/group/approvals')]); setGoals(g.goals); setApprovals(a.approvals); } catch(e) { setError(e instanceof Error ? e.message : 'Could not load governance data.'); } finally { setLoading(false); } };
  useEffect(()=>{ refresh(); },[]);
  async function createGoal(e:FormEvent) { e.preventDefault(); setBusy(true); setMessage(''); try { await api('/admin/group/goals',{method:'POST',body:{title:goalTitle,description:goalDescription||null,dueOn:dueOn||null}}); setGoalTitle('');setGoalDescription('');setDueOn('');setMessage('Strategic goal created.');await refresh(); } catch(e) { setError(e instanceof Error?e.message:'Could not create goal.'); } finally {setBusy(false);} }
  async function createApproval(e:FormEvent) { e.preventDefault(); setBusy(true); setMessage(''); try { await api('/admin/group/approvals',{method:'POST',body:{requestType:approvalType,title:approvalTitle,details:approvalDetails}});setApprovalTitle('');setApprovalDetails('');setMessage('Approval request recorded.');await refresh(); } catch(e) {setError(e instanceof Error?e.message:'Could not create request.');} finally {setBusy(false);} }
  async function decide(id:number,decision:'approved'|'rejected') { const note=window.prompt('Decision note (optional):') ?? ''; try { await api(`/admin/group/approvals/${id}/decision`,{method:'PATCH',body:{decision,note:note||null}});setMessage(`Request ${decision}. The decision is recorded; the underlying action is not automatically executed.`);await refresh(); } catch(e) {setError(e instanceof Error?e.message:'Could not record decision.');} }
  if(loading) return <Spinner/>;
  return <div className="grid gap-5">
    <div><p className="text-sm font-semibold text-ink/70">Headquarters controls</p><h1 className="text-3xl font-bold text-plum">Governance & Strategy</h1><p className="mt-1 text-sm text-ink/70">Track company goals and record approvals. Decisions do not automatically trigger spending, publication, deployment or external communication.</p></div>
    {error && <Alert>{error}</Alert>}{message && <div role="status" className="rounded-lg bg-[#e8f5ee] p-3 text-sm">{message}</div>}
    <section className="grid gap-3 lg:grid-cols-2">
      <Card><h2 className="text-xl font-bold text-plum">Strategic goals</h2><p className="mt-1 text-sm text-ink/70">Create measurable company or division objectives.</p>
        {can('goals.manage') && <form className="mt-4 grid gap-3" onSubmit={createGoal}><label className="grid gap-1 text-sm font-semibold">Goal title<input className="field" value={goalTitle} onChange={e=>setGoalTitle(e.target.value)} required minLength={3} maxLength={180}/></label><label className="grid gap-1 text-sm font-semibold">Description<textarea className="field min-h-20" value={goalDescription} onChange={e=>setGoalDescription(e.target.value)} maxLength={4000}/></label><label className="grid gap-1 text-sm font-semibold">Due date<input className="field" type="date" value={dueOn} onChange={e=>setDueOn(e.target.value)}/></label><button className="btn btn-primary" disabled={busy}>Create goal</button></form>}
      </Card>
      <Card><h2 className="text-xl font-bold text-plum">Request an approval</h2><p className="mt-1 text-sm text-ink/70">Record a decision request for controlled actions.</p>
        {can('approvals.manage') && <form className="mt-4 grid gap-3" onSubmit={createApproval}><label className="grid gap-1 text-sm font-semibold">Request category<select className="field" value={approvalType} onChange={e=>setApprovalType(e.target.value)}>{['spend','external_communication','publication','production_deploy','data_access','contract','strategy','other'].map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label><label className="grid gap-1 text-sm font-semibold">Title<input className="field" value={approvalTitle} onChange={e=>setApprovalTitle(e.target.value)} required minLength={3} maxLength={180}/></label><label className="grid gap-1 text-sm font-semibold">Details<textarea className="field min-h-20" value={approvalDetails} onChange={e=>setApprovalDetails(e.target.value)} required minLength={5} maxLength={5000}/></label><button className="btn btn-primary" disabled={busy}>Submit approval request</button></form>}
      </Card>
    </section>
    <section className="grid gap-3"><h2 className="text-xl font-bold text-plum">Company goals ({goals.length})</h2>{goals.length===0?<Card><p className="text-sm text-ink/70">No goals recorded yet.</p></Card>:goals.map(g=><Card key={g.id}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-plum">{g.title}</h3><Badge tone={g.status==='completed'?'green':g.status==='at_risk'?'red':'grey'}>{g.status}</Badge></div>{g.description&&<p className="mt-2 text-sm">{g.description}</p>}<p className="mt-2 text-xs text-ink/70">{[g.business_unit_name,g.department_name,g.owner_name,g.due_on?`Due ${g.due_on}`:null].filter(Boolean).join(' · ')||'Group-wide goal'}</p>{g.target_value!==null&&<p className="mt-2 text-sm">Progress: {g.current_value??'0'} / {g.target_value} {g.unit_label??''}</p>}{can('goals.manage')&&g.status!=='completed'&&g.status!=='cancelled'&&<div className="mt-3 flex flex-wrap gap-2">{(['active','at_risk','completed','cancelled'] as const).map(status=><button key={status} className="btn btn-ghost" onClick={async()=>{try{await api(`/admin/group/goals/${g.id}`,{method:'PATCH',body:{status}});await refresh();}catch(e){setError(e instanceof Error?e.message:'Update failed.');}}}>{status.replace('_',' ')}</button>)}</div>}</Card>)}</section>
    <section className="grid gap-3"><h2 className="text-xl font-bold text-plum">Approval register ({approvals.length})</h2>{approvals.length===0?<Card><p className="text-sm text-ink/70">No approval requests recorded.</p></Card>:approvals.map(a=><Card key={a.id}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold text-plum">{a.title}</h3><Badge tone={a.status==='approved'?'green':a.status==='rejected'?'red':'grey'}>{a.status}</Badge></div><p className="mt-1 text-xs text-ink/70">{a.request_type.replaceAll('_',' ')} · {a.business_unit_name??'Group'} · {a.requested_by_name??'Unknown requester'} · {fmtDateTime(a.created_at)}</p><p className="mt-2 text-sm whitespace-pre-wrap">{a.details}</p>{a.amount_paise!==null&&<p className="mt-2 text-sm font-semibold">Amount: {inr(a.amount_paise/100)}</p>}{a.decision_note&&<p className="mt-2 text-sm">Decision note: {a.decision_note}</p>}{can('approvals.manage')&&a.status==='pending'&&<div className="mt-3 flex gap-2"><button className="btn btn-primary" onClick={()=>decide(a.id,'approved')}>Approve</button><button className="btn btn-ghost" onClick={()=>decide(a.id,'rejected')}>Reject</button></div>}</Card>)}</section>
  </div>;
}
