// Where the API lives. Empty in development (the dev server proxies /api). In production set VITE_API_URL at build time, e.g. https://api.jdwebstudios.com
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
export const apiUrl = (path: string) => `${API_BASE}/api${path}`;
export class ApiError extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string> = {}, public data: any = {}) { super(message); }
}
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: opts.method ?? 'GET', credentials: 'include',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status, data.fields ?? {}, data);
  return data as T;
}
export const inr = (n: number | null | undefined) => n == null ? '' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const fmtDate = (d: string | null) => d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
export const fmtDateTime = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const SERVICES = ['Business website', 'Landing page', 'E-commerce website', 'Website redesign', 'Website maintenance', 'AI chatbot or automation', 'SEO and marketing', 'Custom web application', 'Other'];
export const money = (n: number | null | undefined) => n == null ? '' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
export const monthStartIST = () => `${todayIST().slice(0, 8)}01`;
export const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Downloads a file from the API with the signed-in cookie, then saves it. Throws ApiError with the server's message if refused. */
export async function downloadFile(path: string, fallbackName: string) {
  const res = await fetch(apiUrl(path), { credentials: 'include' });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new ApiError(d.error ?? 'Could not download the file.', res.status, {}, d); }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
