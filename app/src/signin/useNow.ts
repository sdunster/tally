import { useEffect, useState } from 'react';

import { nowSeconds } from './time';

// The current time in Unix seconds, re-rendered every second while `active`.
export function useNow(active = true): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return nowSeconds();
}
