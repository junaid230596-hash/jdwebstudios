import { Topbar } from './components/Topbar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { Breadcrumbs, Spinner } from './ui';
import { Icon } from './components/icons';
import { ConfirmHost, Menu, ToastProvider, useDismiss } from './components/overlay';
import { ThemeMenu } from './components/ThemeMenu';
import { useIsDesktop } from './components/useMediaQuery';
import { buildNav, crumbsFor } from './nav';

const SB_KEY = 'jd.sidebar'; const GROUPS_KEY = 'jd.navgroups';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#251044] text-[#F2B84B] font-display text-lg font-bold ring-1 ring-white/10">JD</span>
      {!collapsed && <div className="leading-tight min-w-0"><p className="font-display font-bold text-heading text-base truncate">JD Central</p><p className="text-xs text-muted truncate">by JD Web Studios</p></div>}
    </div>
  );
}

function SideNav({ collapsed, onNavigate, label }: { collapsed: boolean; onNavigate?: () => void; label: string }) {
  const { can } = useAuth(); const { pathname } = useLocation();
  const groups = useMemo(() => buildNav(can), [can]);
  const [tip, setTip] = useState<{ label: string; y: number } | null>(null);
  const showTip = (label: string) => (e: React.SyntheticEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label, y: r.top + r.height / 2 }); };
  const [closed, setClosed] = useState<string[]>(() => { try { return JSON.parse(store.get(GROUPS_KEY) ?? '[]'); } catch { return []; } });
  const toggle = (k: string) => setClosed((c) => { const n = c.includes(k) ? c.filter((x) => x !== k) : [...c, k]; store.set(GROUPS_KEY, JSON.stringify(n)); return n; });
  const isIn = (to: string) => to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
  return (
    <nav aria-label={label} className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 grid content-start gap-3">
      {groups.map((g) => {
        const hasActive = g.items.some((i) => isIn(i.to));
        const open = collapsed || !closed.includes(g.key) || hasActive;
        const single = g.items.length === 1 && g.key === 'group';
        return (
          <div key={g.key} className={collapsed ? 'border-t border-line pt-3 first:border-0 first:pt-0' : ''}>
            {!collapsed && !single && (
              <button type="button" className="flex w-full min-h-11 items-center justify-between rounded-md nav-group-label hover:text-heading" aria-expanded={open} onClick={() => toggle(g.key)}>
                <span>{g.label}</span><Icon name="chevron-down" size={14} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
              </button>)}
            {open && <ul className="grid gap-0.5">
              {g.items.map((i) => (
                <li key={i.to}>
                  <NavLink to={i.to} end={i.to === '/'} onClick={onNavigate} className={`nav-link ${collapsed ? 'justify-center !px-0' : ''}`}
                    onMouseEnter={collapsed ? showTip(i.label) : undefined} onFocus={collapsed ? showTip(i.label) : undefined} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}>
                    <Icon name={i.icon} size={20} />
                    <span className={collapsed ? 'sr-only' : 'truncate'}>{i.label}</span>
                  </NavLink>
                </li>))}
            </ul>}
          </div>);
      })}
      {collapsed && tip && <span role="tooltip" className="tip-fixed" style={{ top: tip.y }}>{tip.label}</span>}
    </nav>
  );
}

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'U';
function UserMenu() {
  const { me, logout } = useAuth(); if (!me) return null;
  return (
    <Menu label="Account" trigger={({ props }) => <button type="button" className="flex min-h-11 items-center gap-2 rounded-xl px-1.5 hover:bg-tint" aria-label={`Account menu for ${me.user.fullName}`} {...props}>
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-plum text-white text-sm font-bold">{initials(me.user.fullName)}</span>
      <span className="hidden lg:block text-left leading-tight max-w-40"><span className="block text-sm font-semibold text-heading truncate">{me.user.fullName}</span></span>
      <Icon name="chevron-down" size={16} className="hidden lg:block text-muted" /></button>}>
      {(close) => <>
        <div className="px-3 py-2 border-b border-line mb-1"><p className="font-semibold text-heading truncate">{me.user.fullName}</p><p className="text-sm text-muted truncate">{me.user.email}</p>{me.roles.length > 0 && <p className="text-xs text-muted mt-1 truncate">{me.roles.map((r) => r.replace(/_/g, ' ')).join(' · ')}</p>}</div>
        <a role="menuitem" className="menu-item" href="/security"><Icon name="user" size={18} />Two-factor sign-in</a>
        <button type="button" role="menuitem" className="menu-item" onClick={() => { close(); void logout(); }}><Icon name="log-out" size={18} />Sign out</button>
      </>}
    </Menu>
  );
}

export function Shell() {
  const { me, loading, logout, can } = useAuth(); const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => { const s = store.get(SB_KEY); return s ? s === 'collapsed' : typeof window !== 'undefined' && window.innerWidth < 1024; });
  const desktop = useIsDesktop(); const [drawer, setDrawer] = useState(false); const drawerRef = useRef<HTMLDivElement>(null);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  useDismiss(drawer, closeDrawer, drawerRef);
  useEffect(() => { setDrawer(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { if (desktop) setDrawer(false); }, [desktop]);
  useEffect(() => { document.body.style.overflow = drawer ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [drawer]);
  useEffect(() => { if (drawer) drawerRef.current?.querySelector<HTMLElement>('a,button')?.focus(); }, [drawer]);
  const groups = useMemo(() => buildNav(can), [can]);
  if (loading) return <Spinner />;
  if (!me) return <Navigate to="/login" replace />;
  const flat = groups.flatMap((g) => g.items);
  const mobileTabs = ['/', '/leads', '/clients', '/projects', '/invoices'].map((t) => flat.find((i) => i.to === t)).filter((i): i is NonNullable<typeof i> => !!i).slice(0, 4);
  const crumbs = crumbsFor(pathname, groups);
  const toggleSidebar = () => setCollapsed((c) => { store.set(SB_KEY, c ? 'expanded' : 'collapsed'); return !c; });
  const signOut = () => { void logout(); };
  return (
    <ToastProvider>
      <ConfirmHost />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-lg focus:bg-amber focus:px-4 focus:py-2 focus:font-semibold focus:text-[#251044]">Skip to content</a>
      <div className="flex min-h-dvh">
        {desktop && <aside className="app-sidebar no-print flex sticky top-0 h-dvh shrink-0 flex-col border-r border-line bg-surface" data-collapsed={collapsed}>
          <div className={`flex h-16 items-center border-b border-line ${collapsed ? 'justify-center' : 'px-4'}`}><Logo collapsed={collapsed} /></div>
          <div className="pt-4 flex-1 min-h-0 flex flex-col"><SideNav collapsed={collapsed} label="Main" /></div>
          <div className="border-t border-line p-3">
            <button type="button" onClick={signOut} className={`nav-link w-full has-tip ${collapsed ? 'justify-center !px-0' : ''}`}>
              <Icon name="log-out" size={20} /><span className={collapsed ? 'sr-only' : ''}>Sign out</span>{collapsed && <span className="tip" aria-hidden="true">Sign out</span>}
            </button>
          </div>
        </aside>}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-surface/90 px-3 sm:px-5 backdrop-blur" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            {desktop ? <button type="button" className="icon-btn" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-pressed={collapsed}><Icon name="panel" /></button>
              : <button type="button" className="icon-btn" onClick={() => setDrawer(true)} aria-label="Open navigation menu" aria-expanded={drawer}><Icon name="menu" /></button>}
            <div className="min-w-0 flex-1 px-1">
              <div className="hidden sm:block"><Breadcrumbs items={crumbs} /></div>
              <p className="sm:hidden font-display font-bold text-heading truncate">{crumbs[crumbs.length - 1].label}</p>
            </div>
            <Topbar /><ThemeMenu /><UserMenu />
          </header>
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-5 pb-24 sm:px-6 sm:py-7 md:pb-8 focus:outline-none">
            <Outlet />
          </main>
        </div>
      </div>

      {drawer && !desktop && (
        <div className="no-print fixed inset-0 z-[60] anim-fade bg-black/55" role="presentation">
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Navigation menu" className="anim-drawer flex h-full w-[min(86vw,320px)] flex-col bg-surface shadow-pop" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            <div className="flex h-16 items-center justify-between border-b border-line px-4"><Logo /><button className="icon-btn -mr-2" onClick={closeDrawer} aria-label="Close navigation menu"><Icon name="x" /></button></div>
            <div className="pt-4 flex-1 min-h-0 flex flex-col"><SideNav collapsed={false} onNavigate={closeDrawer} label="Main menu" /></div>
            <div className="border-t border-line p-3" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
              <p className="px-3 pb-2 text-sm text-muted truncate">{me.user.fullName}</p>
              <button type="button" onClick={signOut} className="nav-link w-full"><Icon name="log-out" size={20} />Sign out</button>
            </div>
          </div>
        </div>)}

      {!desktop && <nav aria-label="Main mobile" className="no-print fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-line bg-surface/95 p-1.5 backdrop-blur" style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }}>
        {mobileTabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => `flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold ${isActive ? 'bg-plum text-white' : 'text-muted hover:bg-tint hover:text-heading'}`}>
            <Icon name={t.icon} size={20} /><span className="truncate max-w-full">{t.label}</span>
          </NavLink>))}
        <button type="button" onClick={() => setDrawer(true)} aria-label="More" className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold text-muted hover:bg-tint hover:text-heading"><Icon name="grid" size={20} /><span>More</span></button>
      </nav>}
    </ToastProvider>
  );
}
