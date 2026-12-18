import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

type IconName = ComponentProps<typeof Ionicons>['name'];

// An icon for each category the vehicles' lists use, by its name in lower case.
const ICONS: Record<string, IconName> = {
  'airbag lifting kit': 'arrow-up-circle-outline',
  'animal rescue': 'paw-outline',
  'chainsaw operations': 'leaf-outline',
  consumables: 'basket-outline',
  'crew welfare': 'cafe-outline',
  'finger kit': 'hand-left-outline',
  'fire protections': 'flame-outline',
  'flood rescue': 'water-outline',
  'glass management': 'grid-outline',
  'hand tools': 'hammer-outline',
  'heights and depths': 'trending-up-outline',
  'hydraulic kit': 'speedometer-outline',
  'lifting and stabilisation': 'layers-outline',
  'patient / casualty handling': 'medkit-outline',
  power: 'flash-outline',
  'power tools': 'construct-outline',
  'safety/protective equipment': 'shield-checkmark-outline',
};

// A category's icon and how to show it: the lists are in capitals. One that isn't known yet
// gets a plain box.
export function categoryInfo(category: string): { label: string; icon: IconName } {
  const name = category.trim().toLowerCase();
  return { label: name.charAt(0).toUpperCase() + name.slice(1), icon: ICONS[name] ?? 'cube-outline' };
}
