import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';

export type MiniApp = {
  id: string;
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  // Where the app lives. Apps without one aren't built yet and show a "Soon" badge.
  href?: Href;
};

// The tools Tally will grow into. Apps with an href work; the rest are placeholders.
export const apps: MiniApp[] = [
  { id: 'quals', name: 'Qualifications', icon: 'ribbon', color: '#E0A100' },
  { id: 'chat', name: 'Unit Chat', icon: 'chatbubbles', color: '#F47B20' },
  { id: 'calendar', name: 'Calendar', icon: 'calendar', color: '#2B6CD4', href: '/calendar' },
  { id: 'notices', name: 'Notices', icon: 'megaphone', color: '#D9480F' },
  { id: 'map', name: 'Unit Map', icon: 'map', color: '#2E9E4F', href: '/map' },
  { id: 'locate', name: 'Locate', icon: 'navigate', color: '#7048E8', href: '/locate' },
  { id: 'equipment', name: 'Equipment', icon: 'construct', color: '#6B6B73', href: '/equipment' },
  {
    id: 'reservations',
    name: 'Reservations',
    icon: 'calendar-number',
    color: '#0B7285',
    href: '/reservations',
  },
  { id: 'ropes', name: 'Rope Log', icon: 'git-commit', color: '#8E44AD' },
  { id: 'vehicles', name: 'Vehicles', icon: 'car', color: '#1C7ED6' },
  { id: 'borrow', name: 'Borrowing', icon: 'swap-horizontal', color: '#0CA678' },
  { id: 'notes', name: 'Notes', icon: 'document-text', color: '#F59F00', href: '/notes' },
  { id: 'oncall', name: 'On Call', icon: 'call', color: '#E8590C', href: '/oncall' },
  { id: 'training', name: 'Training', icon: 'school', color: '#5C7CFA' },
  { id: 'availability', name: 'Availability', icon: 'time', color: '#15AABF' },
  { id: 'reports', name: 'Reports', icon: 'bar-chart', color: '#AE3EC9' },
  { id: 'settings', name: 'Settings', icon: 'settings', color: '#495057', href: '/profile' },
];
