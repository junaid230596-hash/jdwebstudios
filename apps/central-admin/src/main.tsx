import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { AuthProvider } from './auth';
import { Shell } from './Shell';
import { ThemeProvider } from './components/theme';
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
import Security from './pages/Security';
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
import People from './pages/People';
import AiAccess from './pages/AiAccess';
import Website from './pages/Website';
import Seo from './pages/Seo';
import Homepage from './pages/Homepage';
import WebAnalytics from './pages/WebAnalytics';
import Blog from './pages/Blog';
import Media from './pages/Media';
import SiteItems from './pages/SiteItems';
import ExistingPages from './pages/ExistingPages';
import AiProviders from './pages/AiProviders';
import ResetPassword from './pages/Reset';
import { DepartmentDetail, Departments, ProductDetail, Products, Recurring } from './pages/Departments';

createRoot(document.getElementById('root')!).render(
  <StrictMode><ThemeProvider><BrowserRouter><AuthProvider><Routes>
    <Route path="/login" element={<Login />} /><Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<Shell />}>
      <Route index element={<Dashboard />} />
      <Route path="security" element={<Security />} />
      <Route path="leads" element={<Leads />} /><Route path="leads/:id" element={<LeadDetail />} />
      <Route path="pipeline" element={<Pipeline />} /><Route path="activity" element={<ActivityLog />} /><Route path="lead-manager" element={<LeadManagerHome />} /><Route path="lead-manager/reports" element={<LeadManagerReports />} /><Route path="lead-manager/:id" element={<WorkspaceDetail />} />
      <Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<ProjectDetail />} />
      <Route path="invoices" element={<Invoices />} /><Route path="invoices/new" element={<InvoiceEditor />} /><Route path="invoices/:id" element={<InvoiceDetail />} /><Route path="invoices/:id/edit" element={<InvoiceEditor />} />
      <Route path="people" element={<People />} /><Route path="ai-access" element={<AiAccess />} /><Route path="website" element={<Website />} /><Route path="seo" element={<Seo />} /><Route path="homepage" element={<Homepage />} /><Route path="web-analytics" element={<WebAnalytics />} /><Route path="blog" element={<Blog />} /><Route path="media" element={<Media />} /><Route path="site-items" element={<SiteItems />} /><Route path="existing-pages" element={<ExistingPages />} /><Route path="expenses" element={<Expenses />} /><Route path="proposals" element={<Proposals />} /><Route path="reports" element={<Reports />} /><Route path="more" element={<More />} />
      <Route path="departments" element={<Departments />} /><Route path="departments/:id" element={<DepartmentDetail />} />
      <Route path="team" element={<Team />} /><Route path="group" element={<Group />} /><Route path="governance" element={<Governance />} /><Route path="settings" element={<Settings />} /><Route path="documents" element={<Documents />} /><Route path="marketing" element={<Marketing />} /><Route path="recruitment" element={<Recruitment />} /><Route path="tasks" element={<Tasks />} /><Route path="ai-providers" element={<AiProviders />} /><Route path="attendance" element={<Attendance />} /><Route path="support" element={<Support />} /><Route path="support/:id" element={<SupportDetail />} />
      <Route path="products" element={<Products />} /><Route path="products/:id" element={<ProductDetail />} /><Route path="recurring" element={<Recurring />} />
      <Route path="clients" element={<Clients />} /><Route path="clients/:id" element={<ClientDetail />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes></AuthProvider></BrowserRouter></ThemeProvider></StrictMode>,
);
