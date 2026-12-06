import { useEffect, useState } from 'react';

/** True while the media query matches. Used to render exactly one of two layouts (not both, hidden by CSS), so the DOM never holds duplicate links for assistive tech. */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && window.matchMedia(query).matches;
  const [match, setMatch] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query); const on = () => setMatch(mq.matches);
    on(); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}
export const useIsDesktop = () => useMediaQuery('(min-width: 768px)');
