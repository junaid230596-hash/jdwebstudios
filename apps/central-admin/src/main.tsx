import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthProvider, useAuth } from './auth';
import { Spinner } from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import LeadDetail from './pages/LeadDetail';
import Pipeline from './pages/Pipeline';
import { ClientDetail, Clients } from './pages/Clients';
import { ProjectDetail, Projects } from './pages/Projects';
import { InvoiceDetail, InvoiceEditor, Invoices } from './pages/Invoices';
import { Expenses, More, Proposals, Reports } from './pages/Money';
import { Support, SupportDetail } from './pages/PortalAdmin';
import Team from './pages/Team';
import Group from './pages/Group';
import Governance from './pages/Governance';
import { LeadManagerHome, LeadManagerReports, WorkspaceDetail } from './pages/LeadManager';
import ActivityLog from './pages/ActivityLog';
import Settings from './pages/Settings';
import Documents from './pages/Documents';
import Marketing from './pages/Marketing';
import Recruitment from './pages/Recruitment';
import Attendance from './pages/Attendance';
import Tasks from './pages/Tasks';
import AiProviders from './pages/AiProviders';
import ResetPassword from './pages/Reset';
import { DepartmentDetail, Departments, ProductDetail, Products, Recurring } from './pages/Departments';

function Shell() {
  const { me, loading, logout, can } = useAuth();
  if (loading) return <Spinner />;
  if (!me) return <Navigate to="/login" replace />;
  const all = [['/', 'Overview', true], ['/leads', 'Leads', can('leads.read')], ['/pipeline', 'Pipeline', can('leads.read')], ['/lead-manager', 'Lead Manager', can('leadmanager.read')], ['/activity', 'Activity log', can('audit.read')], ['/clients', 'Clients', can('clients.read')], ['/projects', 'Projects', can('projects.read')],
    ['/proposals', 'Proposals', can('proposals.read')], ['/invoices', 'Invoices', can('finance.read')], ['/expenses', 'Expenses', can('finance.read')], ['/reports', 'Reports', can('reports.read') || can('finance.read')], ['/departments', 'Departments', true], ['/products', 'Products', can('products.manage')], ['/support', 'Support', can('support.read')], ['/team', 'Team', can('users.manage')], ['/group', 'JD Group', can('group_reports.read')], ['/governance', 'Governance', can('group_reports.read')], ['/tasks', 'Tasks', can('projects.read')], ['/ai-providers', 'AI providers', can('ai_providers.manage')], ['/recruitment', 'Recruitment', can('recruitment.read')], ['/attendance', 'Attendance', can('attendance.self') || can('attendance.manage')], ['/marketing', 'Marketing', can('marketing.read')], ['/documents', 'Documents', can('documents.read')], ['/settings', 'Settings', can('settings.manage')]] as const;
  const visible = all.filter((t) => t[2]);
  const mobile = [...visible.filter((t) => ['/', '/leads', '/clients', '/projects', '/invoices'].includes(t[0])).slice(0, 4), ['/more', 'More', true] as const];
  const cls = ({ isActive }: { isActive: boolean }) => `flex-1 min-w-0 md:flex-none min-h-12 px-1 text-sm sm:text-base grid place-items-center rounded-md font-semibold text-center ${isActive ? 'bg-plum text-white' : 'text-plum hover:bg-plum-100'}`;
  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="bg-white border-b border-plum-100 sticky top-0 z-30">
        <div className="mx-auto max-w-6xl px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="leading-tight"><p className="font-display font-bold text-plum text-lg">JD Central</p><p className="text-xs text-ink/75">by JD Web Studios</p></div>
          <nav aria-label="Main" className="hidden md:flex flex-wrap gap-1 order-last w-full lg:order-none lg:w-auto">{visible.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={cls}>{label}</NavLink>)}</nav>
          <button className="btn btn-ghost text-plum" onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6"><Outlet /></main>
      <nav aria-label="Main mobile" className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-plum-100 flex gap-1 p-1.5" style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }}>
        {mobile.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={cls}>{label}</NavLink>)}
      </nav>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><AuthProvider><Routes>
    <Route path="/login" element={<Login />} /><Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<Shell />}>
      <Route index element={<Dashboard />} />
      <Route path="leads" element={<Leads />} /><Route path="leads/:id" element={<LeadDetail />} />
      <Route path="pipeline" element={<Pipeline />} /><Route path="activity" element={<ActivityLog />} /><Route path="lead-manager" element={<LeadManagerHome />} /><Route path="lead-manager/reports" element={<LeadManagerReports />} /><Route path="lead-manager/:id" element={<WorkspaceDetail />} />
      <Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<ProjectDetail />} />
      <Route path="invoices" element={<Invoices />} /><Route path="invoices/new" element={<InvoiceEditor />} /><Route path="invoices/:id" element={<InvoiceDetail />} /><Route path="invoices/:id/edit" element={<InvoiceEditor />} />
      <Route path="expenses" element={<Expenses />} /><Route path="proposals" element={<Proposals />} /><Route path="reports" element={<Reports />} /><Route path="more" element={<More />} />
      <Route path="departments" element={<Departments />} /><Route path="departments/:id" element={<DepartmentDetail />} />
      <Route path="team" element={<Team />} /><Route path="group" element={<Group />} /><Route path="governance" element={<Governance />} /><Route path="settings" element={<Settings />} /><Route path="documents" element={<Documents />} /><Route path="marketing" element={<Marketing />} /><Route path="recruitment" element={<Recruitment />} /><Route path="tasks" element={<Tasks />} /><Route path="ai-providers" element={<AiProviders />} /><Route path="attendance" element={<Attendance />} /><Route path="support" element={<Support />} /><Route path="support/:id" element={<SupportDetail />} />
      <Route path="products" element={<Products />} /><Route path="products/:id" element={<ProductDetail />} /><Route path="recurring" element={<Recurring />} />
      <Route path="clients" element={<Clients />} /><Route path="clients/:id" element={<ClientDetail />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes></AuthProvider></BrowserRouter></StrictMode>,
);
