import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import type { Palette } from '@/theme/colors';

export type FeedKind =
  | 'qualification'
  | 'notice'
  | 'event'
  | 'vehicle'
  | 'equipment'
  | 'oncall'
  | 'chat'
  | 'todo'
  | 'service';

export type FeedItem = {
  id: string;
  kind: FeedKind;
  title: string;
  body: string;
  minutesAgo: number;
  tag?: string;
};

export const feedKindStyle: Record<
  FeedKind,
  { icon: ComponentProps<typeof Ionicons>['name']; color: keyof Palette; label: string }
> = {
  qualification: { icon: 'ribbon', color: 'warning', label: 'Qualifications' },
  notice: { icon: 'megaphone', color: 'accent', label: 'Unit notice' },
  event: { icon: 'calendar', color: 'info', label: 'Event' },
  vehicle: { icon: 'car', color: 'info', label: 'Vehicles' },
  equipment: { icon: 'construct', color: 'danger', label: 'Equipment' },
  oncall: { icon: 'call', color: 'success', label: 'On call' },
  chat: { icon: 'chatbubbles', color: 'accent', label: 'Unit chat' },
  todo: { icon: 'checkbox', color: 'success', label: 'Todo' },
  service: { icon: 'globe', color: 'info', label: 'NSW SES' },
};

export const UNIT_NAME = 'Hornsby Unit';

export const feed: FeedItem[] = [
  {
    id: 'f1',
    kind: 'service',
    title: 'Severe Thunderstorm Warning: Sydney Metro',
    body: 'BoM has issued a warning for damaging winds and large hail this afternoon. Please make sure your availability is up to date.',
    minutesAgo: 12,
    tag: 'Warning',
  },
  {
    id: 'f2',
    kind: 'qualification',
    title: 'Chainsaw Operations recert due in 21 days',
    body: 'Your Chainsaw Ops (Cross-cut) qualification expires 12 Nov. Book into the recurrency session on 2 Nov.',
    minutesAgo: 45,
    tag: 'Action needed',
  },
  {
    id: 'f3',
    kind: 'oncall',
    title: 'Duty Officer this week: Priya Shah',
    body: 'Priya is Duty Officer until Mon 27 Oct 0800. Sam Whitfield is Duty Incident Controller.',
    minutesAgo: 90,
  },
  {
    id: 'f4',
    kind: 'notice',
    title: 'For discussion at muster: new storm trailer layout',
    body: 'Jordan has posted a proposed layout for the storm trailer. Have a look before Thursday and bring feedback.',
    minutesAgo: 180,
    tag: 'Muster',
  },
  {
    id: 'f5',
    kind: 'event',
    title: 'Training night: Thu 23 Oct, 1930',
    body: 'Vertical rescue refresher at the unit HQ. 14 members attending. RSVP in Events.',
    minutesAgo: 240,
  },
  {
    id: 'f6',
    kind: 'equipment',
    title: 'Rope R-014 retired',
    body: 'Marked for retirement after a sheath inspection found glazing. A replacement has been ordered.',
    minutesAgo: 60 * 6,
  },
  {
    id: 'f7',
    kind: 'vehicle',
    title: 'HOR-21 booked for Saturday',
    body: 'Chris Nguyen has booked HOR-21 for the community engagement day at Westfield, 0800 to 1500.',
    minutesAgo: 60 * 8,
  },
  {
    id: 'f8',
    kind: 'chat',
    title: 'Mel mentioned you in Unit Chat',
    body: '"@you can you bring the spare radio batteries Thursday?"',
    minutesAgo: 60 * 10,
  },
  {
    id: 'f9',
    kind: 'todo',
    title: 'Monthly generator check is due',
    body: 'Generator G-2 is due for its monthly run test. Tap to claim it on the unit todo list.',
    minutesAgo: 60 * 20,
    tag: 'Recurring',
  },
  {
    id: 'f10',
    kind: 'qualification',
    title: 'First Aid (HLTAID011) recorded',
    body: 'Congratulations! Your First Aid qualification has been recorded and is valid until Oct 2029.',
    minutesAgo: 60 * 26,
  },
  {
    id: 'f11',
    kind: 'equipment',
    title: 'Issue reported: Light tower 2 flickering',
    body: 'Reported by Taylor Brooks. Tagged out of service until inspected.',
    minutesAgo: 60 * 30,
  },
  {
    id: 'f12',
    kind: 'service',
    title: 'State news: volunteer recognition awards open',
    body: 'Nominations for the 2026 NSW SES volunteer awards are open until 30 Nov.',
    minutesAgo: 60 * 50,
  },
];

export function formatAgo(minutes: number): string {
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}
