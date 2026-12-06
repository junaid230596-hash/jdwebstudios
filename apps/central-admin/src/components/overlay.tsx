import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

/** Closes on outside click and Escape; returns focus to the trigger. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, close, ref]);
}

/** Dropdown menu: trigger + popover. Arrow keys move between items. */
export function Menu({ trigger, children, align = 'right', label }: { trigger: (p: { open: boolean; props: Record<string, unknown> }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; label: string }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null); const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);
  useEffect(() => { if (open) ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus(); }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []); if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  };
  return (
    <div className="relative" ref={ref} onKeyDown={onKey}>
      {trigger({ open, props: { 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': id, onClick: () => setOpen((o) => !o) } })}
      {open && <div id={id} role="menu" aria-label={label} className={`anim-pop absolute z-50 mt-2 min-w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-line bg-surface p-1.5 shadow-pop ${align === 'right' ? 'right-0' : 'left-0'}`}>{children(close)}</div>}
    </div>
  );
}

const focusable = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
/** Accessible modal: focus trap, Escape, scroll lock, returns focus. Bottom-sheet on phones, centred dialog from sm up. */
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const tid = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null; const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>(focusable)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const f = Array.from(ref.current.querySelectorAll<HTMLElement>(focusable)); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="anim-fade fixed inset-0 z-[70] grid items-end sm:place-items-center bg-black/55 p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={tid} className="anim-pop w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-line bg-surface shadow-pop" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 id={tid} className="text-lg font-bold">{title}</h2><button className="icon-btn -mr-2" onClick={onClose} aria-label="Close dialog"><Icon name="x" /></button></div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, busy, onConfirm, onCancel }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return <Modal open={open} onClose={onCancel} title={title} footer={<><button className="btn btn-ghost" onClick={onCancel}>Cancel</button><button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button></>}><div className="text-ink">{message}</div></Modal>;
}

type Tone = 'ok' | 'bad' | 'info';
interface Toast { id: number; text: string; tone: Tone }
const ToastCtx = createContext<(text: string, tone?: Tone) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Tone = 'ok') => {
    const id = Date.now() + Math.random(); setItems((a) => [...a.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((a) => a.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>{children}
      <div aria-live="polite" className="no-print fixed z-[80] inset-x-3 bottom-24 md:bottom-6 md:inset-x-auto md:right-6 grid gap-2 md:w-80 pointer-events-none">
        {items.map((t) => <div key={t.id} className={`anim-toast pointer-events-auto flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-pop ${t.tone === 'bad' ? 'bg-bad-bg text-bad-fg border-bad-fg/30' : t.tone === 'ok' ? 'bg-ok-bg text-ok-fg border-ok-fg/30' : 'bg-surface text-ink border-line'}`}><Icon name={t.tone === 'bad' ? 'alert' : 'check'} size={18} className="mt-0.5" />{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ───────── Promise-based confirmation (replaces native confirm()) ───────── */
interface AskState { message: string; danger: boolean; resolve: (ok: boolean) => void }
let askHandler: ((message: string) => Promise<boolean>) | null = null;
/** `if (await ask('Delete this?')) …` Falls back to the browser prompt if no ConfirmHost is mounted. */
export const ask = (message: string): Promise<boolean> => askHandler ? askHandler(message) : Promise.resolve(window.confirm(message));
const isDanger = (m: string) => /\b(delete|remove|revoke|block|stop|erase|permanently)\b/i.test(m);
export function ConfirmHost() {
  const [s, setS] = useState<AskState | null>(null);
  useEffect(() => {
    askHandler = (message) => new Promise<boolean>((resolve) => setS((cur) => { cur?.resolve(false); return { message, danger: isDanger(message), resolve }; }));
    return () => { askHandler = null; };
  }, []);
  const done = (ok: boolean) => { s?.resolve(ok); setS(null); };
  return <ConfirmDialog open={!!s} title={s?.danger ? 'Are you sure?' : 'Please confirm'} message={s?.message ?? ''} confirmLabel="Confirm" danger={s?.danger} onConfirm={() => done(true)} onCancel={() => done(false)} />;
}
