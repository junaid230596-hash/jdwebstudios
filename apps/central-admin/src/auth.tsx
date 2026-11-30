import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

interface Me { user: { id: string; email: string; fullName: string; userType: string }; roles: string[]; permissions: string[] }
interface Ctx { me: Me | null; loading: boolean; can: (p: string) => boolean; refresh: () => Promise<void>; logout: () => Promise<void> }
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const m = await api<Me>('/auth/me'); setMe(m.user.userType === 'internal' ? m : null); } catch { setMe(null); }
    setLoading(false);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = async () => { try { await api('/auth/logout', { method: 'POST', body: {} }); } finally { setMe(null); } };
  const can = (p: string) => !!me?.permissions.includes(p);
  return <AuthCtx.Provider value={{ me, loading, can, refresh, logout }}>{children}</AuthCtx.Provider>;
}
