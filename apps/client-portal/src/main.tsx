import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthProvider, useAuth } from './auth';
import { Spinner } from './ui';
import { Invite, Login, ResetPassword } from './pages/Auth';
import { Connection, LeadDetail, Leads, LeadsReport } from './pages/Leads';
import { Documents, Home, InvoiceDetail, Invoices, More, NewTicket, Plans, ProjectDetail, Projects, Proposals, Profile, Support, TicketDetail } from './pages/Pages';

function Shell() {
  const { me, loading, logout } = useAuth();
  if (loading) return <Spinner />; if (!me) return <Navigate to="/login" replace />;
  const tabs = [['/', 'Home'], ['/leads', 'Leads'], ['/projects', 'Projects'], ['/invoices', 'Invoices'], ['/more', 'More']] as const;
  const cls = ({ isActive }: { isActive: boolean }) => `flex-1 min-w-0 min-h-12 px-1 text-sm sm:text-base grid place-items-center rounded-md font-semibold text-center ${isActive ? 'bg-plum text-white' : 'text-plum hover:bg-plum-100'}`;
  const dcls = ({ isActive }: { isActive: boolean }) => `px-3 min-h-11 grid place-items-center rounded-md font-semibold ${isActive ? 'bg-plum text-white' : 'text-plum hover:bg-plum-100'}`;
  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="bg-white border-b border-plum-100 sticky top-0 z-30"><div className="mx-auto max-w-4xl px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="leading-tight"><p className="font-display font-bold text-plum text-lg">JD Web Studios</p><p className="text-xs text-ink/75">Client portal</p></div>
        <nav aria-label="Main" className="hidden md:flex flex-wrap gap-1">{[...tabs.slice(0, 4), ['/support', 'Support'], ['/proposals', 'Proposals'], ['/plans', 'Plans'], ['/documents', 'Documents'], ['/profile', 'Profile']].map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={dcls}>{l}</NavLink>)}</nav>
        <button className="btn btn-ghost text-plum" onClick={logout}>Sign out</button></div></header>
      <main className="mx-auto max-w-4xl px-4 py-6"><Outlet /></main>
      <nav aria-label="Main mobile" className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-plum-100 flex gap-1 p-1.5" style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }}>
        {tabs.map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={cls}>{l}</NavLink>)}</nav>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AuthProvider><Routes>
    <Route path="/login" element={<Login />} /><Route path="/invite" element={<Invite />} /><Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<Shell />}>
      <Route index element={<Home />} /><Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<ProjectDetail />} />
      <Route path="invoices" element={<Invoices />} /><Route path="invoices/:id" element={<InvoiceDetail />} />
      <Route path="proposals" element={<Proposals />} /><Route path="plans" element={<Plans />} /><Route path="documents" element={<Documents />} />
      <Route path="leads" element={<Leads />} /><Route path="leads/connection" element={<Connection />} /><Route path="leads/report" element={<LeadsReport />} /><Route path="leads/:id" element={<LeadDetail />} /><Route path="support" element={<Support />} /><Route path="support/new" element={<NewTicket />} /><Route path="support/:id" element={<TicketDetail />} />
      <Route path="more" element={<More />} /><Route path="profile" element={<Profile />} /><Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes></AuthProvider></BrowserRouter></StrictMode>,
);
