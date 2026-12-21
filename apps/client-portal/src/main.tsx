import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthProvider, useAuth } from './auth';
import { Spinner } from './ui';
import { ThemeProvider } from './components/theme';
import { ThemeMenu } from './components/ThemeMenu';
import { Icon, type IconName } from './components/icons';
import { Invite, Login, ResetPassword } from './pages/Auth';
import { Connection, LeadDetail, Leads, LeadsReport } from './pages/Leads';
import { Documents, Help, Home, InvoiceDetail, Invoices, More, NewTicket, Plans, ProjectDetail, Projects, Proposals, Profile, Support, Testimonial, TicketDetail } from './pages/Pages';

const ICONS: Record<string, IconName> = { '/': 'home', '/leads': 'target', '/projects': 'briefcase', '/invoices': 'receipt', '/more': 'grid' };

function Shell() {
  const { me, loading, logout } = useAuth();
  if (loading) return <Spinner />; if (!me) return <Navigate to="/login" replace />;
  const tabs = [['/', 'Home'], ['/leads', 'Leads'], ['/projects', 'Projects'], ['/invoices', 'Invoices'], ['/more', 'More']] as const;
  const cls = ({ isActive }: { isActive: boolean }) => `flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold ${isActive ? 'bg-plum text-white' : 'text-muted hover:bg-tint hover:text-heading'}`;
  const dcls = ({ isActive }: { isActive: boolean }) => `px-3 min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${isActive ? 'bg-plum text-white' : 'text-ink hover:bg-tint'}`;
  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-lg focus:bg-amber focus:px-4 focus:py-2 focus:font-semibold focus:text-[#251044]">Skip to content</a>
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur" style={{ paddingTop: 'env(safe-area-inset-top)' }}><div className="mx-auto max-w-5xl px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-3 min-w-0"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#251044] text-[#F2B84B] font-display text-lg font-bold">JD</span><div className="leading-tight min-w-0"><p className="font-display font-bold text-heading text-base truncate">JD Web Studios</p><p className="text-xs text-muted">Client portal</p></div></div>
        <nav aria-label="Main" className="hidden md:flex flex-wrap gap-1">{[...tabs.slice(0, 4), ['/support', 'Support'], ['/proposals', 'Proposals'], ['/plans', 'Plans'], ['/documents', 'Documents'], ['/profile', 'Profile']].map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={dcls}>{l}</NavLink>)}</nav>
        <div className="flex items-center gap-1"><ThemeMenu /><button className="btn btn-ghost btn-sm" onClick={logout}>Sign out</button></div></div></header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-6 sm:py-8 focus:outline-none"><Outlet /></main>
      <nav aria-label="Main mobile" className="no-print md:hidden fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-line bg-surface/95 p-1.5 backdrop-blur" style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }}>
        {tabs.map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={cls}><Icon name={ICONS[to]} size={20} /><span className="truncate max-w-full">{l}</span></NavLink>)}</nav>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><ThemeProvider><BrowserRouter><AuthProvider><Routes>
    <Route path="/login" element={<Login />} /><Route path="/invite" element={<Invite />} /><Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<Shell />}>
      <Route index element={<Home />} /><Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<ProjectDetail />} />
      <Route path="invoices" element={<Invoices />} /><Route path="invoices/:id" element={<InvoiceDetail />} />
      <Route path="proposals" element={<Proposals />} /><Route path="plans" element={<Plans />} /><Route path="documents" element={<Documents />} />
      <Route path="leads" element={<Leads />} /><Route path="leads/connection" element={<Connection />} /><Route path="leads/report" element={<LeadsReport />} /><Route path="leads/:id" element={<LeadDetail />} /><Route path="support" element={<Support />} /><Route path="support/new" element={<NewTicket />} /><Route path="support/:id" element={<TicketDetail />} />
      <Route path="help" element={<Help />} /><Route path="testimonial" element={<Testimonial />} /><Route path="more" element={<More />} /><Route path="profile" element={<Profile />} /><Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes></AuthProvider></BrowserRouter></ThemeProvider></StrictMode>,
);
