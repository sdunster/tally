import { useEffect, useState } from 'react';

import { useMembersApi } from '@/members/hooks';
import { useUnits } from '@/units/UnitsContext';

// Everyone in the user's own units, by name, to suggest as passengers. Empty until loaded;
// any name can be typed without them.
export function useUnitMemberNames(): string[] {
  const api = useMembersApi();
  const { memberships } = useUnits();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!memberships) return;
    let cancelled = false;
    Promise.allSettled(memberships.map((unit) => api.pickable(unit.id))).then((results) => {
      if (cancelled) return;
      const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.members.map((m) => m.name) : []));
      setNames([...new Set(all)].sort((a, b) => a.localeCompare(b)));
    });
    return () => {
      cancelled = true;
    };
  }, [api, memberships]);
  return names;
}
