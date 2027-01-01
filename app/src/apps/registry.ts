import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { HIDE_UNBUILT_APPS } from '@/flags';
import type { InstanceFeature } from '@/instance/features';

export type MiniApp = {
  id: string;
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  // The app's first screen, in the shared route group under src/app/(tabs)/.
  screen?: string;
  // Apps that live outside the tabs, such as Settings, open here instead.
  href?: Href;
  // Apps that can sit in the tab bar. That group's folder name must list `(<id>)` for each.
  tab?: { sf: SFSymbol | { default: SFSymbol; selected: SFSymbol }; md: AndroidSymbol };
  // Shown only when the user's instance turns this on.
  feature?: InstanceFeature;
  // Marked "Beta" in More: new, and may change.
  beta?: boolean;
  // Hidden once Notes has moved into Documents (the server's `notesRetired`).
  retiredWithNotes?: boolean;
};

// The tools Tally will grow into. Apps with a screen or href work; the rest are placeholders.
export const apps: MiniApp[] = [
  {
    id: 'signin',
    name: 'Sign in',
    icon: 'time',
    color: '#2F9E44',
    screen: 'signin',
    tab: { sf: { default: 'clock', selected: 'clock.fill' }, md: 'schedule' },
    feature: 'SIGN_IN',
  },
  {
    id: 'contacts',
    name: 'Contacts',
    icon: 'people',
    color: '#1971C2',
    screen: 'contacts',
    tab: { sf: { default: 'person.2', selected: 'person.2.fill' }, md: 'contacts' },
  },
  {
    id: 'tasks',
    name: 'Tasks',
    icon: 'checkbox',
    color: '#C2255C',
    screen: 'tasks',
    tab: { sf: { default: 'checklist', selected: 'checklist.checked' }, md: 'checklist' },
  },
  // Opens from More only: it isn't in the tab route group's name.
  { id: 'checklists', name: 'Checklists', icon: 'checkmark-done', color: '#66A80F', screen: 'checklists' },
  // Belongs to the instance, not a unit. Opens from More, or from the QR code on a vehicle.
  {
    id: 'readiness',
    name: 'Readiness',
    icon: 'shield-checkmark',
    color: '#C92A2A',
    screen: 'readiness',
    feature: 'READINESS',
    beta: true,
  },
  { id: 'search', name: 'Search', icon: 'search', color: '#1098AD', screen: 'search' },
  { id: 'quals', name: 'Qualifications', icon: 'ribbon', color: '#E0A100' },
  { id: 'chat', name: 'Unit Chat', icon: 'chatbubbles', color: '#F47B20' },
  {
    id: 'calendar',
    name: 'Calendar',
    icon: 'calendar',
    color: '#2B6CD4',
    screen: 'calendar',
    tab: { sf: 'calendar', md: 'calendar_month' },
  },
  { id: 'notices', name: 'Notices', icon: 'megaphone', color: '#D9480F' },
  {
    id: 'map',
    name: 'Map',
    icon: 'map',
    color: '#2E9E4F',
    screen: 'map',
    tab: { sf: { default: 'map', selected: 'map.fill' }, md: 'map' },
  },
  {
    id: 'locate',
    name: 'Locate',
    icon: 'navigate',
    color: '#7048E8',
    screen: 'locate',
    tab: { sf: { default: 'location', selected: 'location.fill' }, md: 'near_me' },
  },
  {
    id: 'equipment',
    name: 'Equipment',
    icon: 'construct',
    color: '#6B6B73',
    screen: 'equipment',
    tab: { sf: { default: 'wrench.and.screwdriver', selected: 'wrench.and.screwdriver.fill' }, md: 'construction' },
  },
  {
    id: 'reservations',
    name: 'Reservations',
    icon: 'calendar-number',
    color: '#0B7285',
    screen: 'reservations',
    tab: { sf: 'calendar.badge.clock', md: 'event_available' },
  },
  {
    id: 'notes',
    name: 'Notes',
    icon: 'document-text',
    color: '#F59F00',
    screen: 'notes',
    tab: { sf: { default: 'doc.text', selected: 'doc.text.fill' }, md: 'description' },
    retiredWithNotes: true,
  },
  // Notes' successor, in beta beside it. Opens from More only, like Checklists, until it
  // takes Notes' place in the tab route group.
  { id: 'documents', name: 'Documents', icon: 'folder-open', color: '#E8590C', screen: 'documents', beta: true },
  {
    id: 'photos',
    name: 'Photos',
    icon: 'images',
    color: '#0CA678',
    screen: 'photos',
    tab: { sf: { default: 'photo', selected: 'photo.fill' }, md: 'photo_library' },
  },
  {
    id: 'oncall',
    name: 'On Call',
    icon: 'call',
    color: '#E8590C',
    screen: 'oncall',
    tab: { sf: { default: 'phone', selected: 'phone.fill' }, md: 'call' },
  },
  {
    id: 'agendas',
    name: 'Agendas',
    icon: 'clipboard',
    color: '#F47B20',
    screen: 'agendas',
    tab: { sf: { default: 'list.clipboard', selected: 'list.clipboard.fill' }, md: 'assignment' },
  },
  { id: 'wifi', name: 'WiFi', icon: 'wifi', color: '#3B5BDB', screen: 'wifi', feature: 'WIFI' },
  {
    id: 'units',
    name: 'Units',
    icon: 'business',
    color: '#862E9C',
    screen: 'units',
    tab: { sf: { default: 'building.2', selected: 'building.2.fill' }, md: 'apartment' },
    // Its unit list comes from the same sync as the member directory.
    feature: 'CONTACT_SYNC',
  },
  // On the phone only: no unit, no API. Opens from More only, like Checklists.
  { id: 'hike', name: 'Hike tracker', icon: 'walk', color: '#2B8A3E', screen: 'hike' },
  { id: 'availability', name: 'Availability', icon: 'time', color: '#15AABF' },
  { id: 'settings', name: 'Settings', icon: 'settings', color: '#495057', href: '/profile' },
];

// The apps in More's grid.
export const moreApps = HIDE_UNBUILT_APPS ? apps.filter((app) => app.screen || app.href) : apps;

export const tabApps = apps.filter((app) => app.screen && app.tab);

// Leaves out apps the user's instance doesn't turn on, and Notes once it's retired.
export function enabledApps(
  list: MiniApp[],
  has: (feature: InstanceFeature) => boolean,
  notesRetired = false,
): MiniApp[] {
  return list.filter((app) => (!app.feature || has(app.feature)) && !(notesRetired && app.retiredWithNotes));
}

export function findApp(id: string): MiniApp | undefined {
  return apps.find((app) => app.id === id);
}
