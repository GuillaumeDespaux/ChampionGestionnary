import { useEffect, useState } from 'react';

import { chronoNow } from './clock';

/** L'heure du chrono, mise à jour toutes les `every` ms. */
export function useNow(every = 1000): number {
  const [now, setNow] = useState(chronoNow);
  useEffect(() => {
    const t = setInterval(() => setNow(chronoNow()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
