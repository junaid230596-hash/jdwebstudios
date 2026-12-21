import type { IconName } from './components/icons';

export interface NavItem { to: string; label: string; icon: IconName; show: boolean }
export interface NavGroup { key: string; label: string; items: NavItem[] }

/** Every destination from the original top bar and More page is listed here, with its original permission check. Groups with no visible items are dropped. */
export function buildNav(can: (p: string) => boolean): NavGroup[] {
  const groups: NavGroup[] = [
    { key: 'workspace', label: 'Workspace', items: [
      { to: '/', label: 'Overview', icon: 'home', show: true },
      { to: '/tasks', label: 'Tasks', icon: 'tasks', show: can('projects.read') },
    ] },
    { key: 'growth', label: 'Growth & Sales', items: [
      { to: '/leads', label: 'Leads', icon: 'target', show: can('leads.read') },
      { to: '/pipeline', label: 'Pipeline', icon: 'kanban', show: can('leads.read') },
      { to: '/lead-manager', label: 'Lead Manager', icon: 'inbox', show: can('leadmanager.read') },
      { to: '/proposals', label: 'Proposals', icon: 'file', show: can('proposals.read') },
      { to: '/marketing', label: 'Marketing', icon: 'megaphone', show: can('marketing.read') },
    ] },
    { key: 'delivery', label: 'Client Delivery', items: [
      { to: '/clients', label: 'Clients', icon: 'users', show: can('clients.read') },
      { to: '/projects', label: 'Projects', icon: 'briefcase', show: can('projects.read') },
      { to: '/documents', label: 'Documents', icon: 'folder', show: can('documents.read') },
      { to: '/support', label: 'Support', icon: 'support', show: can('support.read') },
    ] },
    { key: 'operations', label: 'Operations', items: [
      { to: '/departments', label: 'Departments', icon: 'building', show: true },
      { to: '/products', label: 'Products', icon: 'package', show: can('products.manage') },
      { to: '/recruitment', label: 'Recruitment', icon: 'user-plus', show: can('recruitment.read') },
      { to: '/existing-pages', label: 'Existing pages', icon: 'globe', show: can('content.manage') },
      { to: '/site-items', label: 'Services & portfolio', icon: 'globe', show: can('content.manage') },
      { to: '/media', label: 'Images', icon: 'globe', show: can('content.manage') },
      { to: '/blog', label: 'Blog', icon: 'globe', show: can('content.manage') },
      { to: '/web-analytics', label: 'Website analytics', icon: 'globe', show: can('content.manage') && can('leads.read') },
      { to: '/homepage', label: 'Home page', icon: 'globe', show: can('content.manage') },
      { to: '/seo', label: 'Search settings', icon: 'globe', show: can('content.manage') },
      { to: '/website', label: 'Website', icon: 'globe', show: can('content.manage') },
      { to: '/ai-access', label: 'AI access', icon: 'user', show: can('workforce.manage') },
      { to: '/people', label: 'People', icon: 'user', show: can('workforce.manage') },
      { to: '/attendance', label: 'Attendance', icon: 'calendar-check', show: can('attendance.self') || can('attendance.manage') },
    ] },
    { key: 'finance', label: 'Finance', items: [
      { to: '/invoices', label: 'Invoices', icon: 'receipt', show: can('finance.read') },
      { to: '/expenses', label: 'Expenses', icon: 'wallet', show: can('finance.read') },
      { to: '/recurring', label: 'Recurring services', icon: 'repeat', show: can('finance.read') },
      { to: '/reports', label: 'Reports', icon: 'chart', show: can('reports.read') || can('finance.read') },
    ] },
    { key: 'group', label: 'JD Group', items: [
      { to: '/group', label: 'JD Group', icon: 'globe', show: can('group_reports.read') },
      { to: '/governance', label: 'Governance', icon: 'landmark', show: can('group_reports.read') },
    ] },
    { key: 'admin', label: 'Administration', items: [
      { to: '/team', label: 'Team', icon: 'user', show: can('users.manage') },
      { to: '/ai-providers', label: 'AI providers', icon: 'sparkles', show: can('ai_providers.manage') },
      { to: '/activity', label: 'Activity log', icon: 'activity', show: can('audit.read') },
      { to: '/settings', label: 'Settings', icon: 'sliders', show: can('settings.manage') },
    ] },
  ];
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => i.show) })).filter((g) => g.items.length > 0);
}

/** Labels for breadcrumbs. Includes pages that are reachable but not in the sidebar (More). */
export function crumbsFor(pathname: string, groups: NavGroup[]) {
  const labels = new Map<string, string>([['/more', 'More'], ['/lead-manager', 'Lead Manager']]);
  groups.forEach((g) => g.items.forEach((i) => labels.set(i.to, i.label)));
  const seg = pathname.split('/').filter(Boolean);
  if (seg.length === 0) return [{ label: 'Overview' }];
  const root = `/${seg[0]}`;
  const out: { label: string; to?: string }[] = [{ label: 'Overview', to: '/' }, { label: labels.get(root) ?? seg[0].replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), to: root }];
  const nice: Record<string, string> = { new: 'New', edit: 'Edit', reports: 'Reports', report: 'Report', connection: 'Connection' };
  seg.slice(1).forEach((s) => out.push({ label: nice[s] ?? 'Details' }));
  return out;
}
