import { useEffect, useState } from 'react';
import { api } from './api';

/** Business units (JD Web Studios agency, Blinxot ...) for dropdowns and report filters. Empty until loaded. */
export function useBusinessUnits() {
  const [units, setUnits] = useState<{ id: number; key: string; name: string }[]>([]);
  useEffect(() => { api('/admin/business-units').then((d) => setUnits(d.businessUnits)).catch(() => undefined); }, []);
  return units;
}
