import type { CalendarColor } from './types';

// How each of SESLogin's calendar colours looks. Mid-tones, so white text and dots read
// on them in both light and dark mode.
export const CALENDAR_COLORS: { value: CalendarColor; label: string; hex: string }[] = [
  { value: 'RED', label: 'Red', hex: '#E03131' },
  { value: 'ORANGE', label: 'Orange', hex: '#E8590C' },
  { value: 'YELLOW', label: 'Yellow', hex: '#E0A100' },
  { value: 'GREEN', label: 'Green', hex: '#2F9E44' },
  { value: 'TEAL', label: 'Teal', hex: '#12B886' },
  { value: 'BLUE', label: 'Blue', hex: '#1C7ED6' },
  { value: 'INDIGO', label: 'Indigo', hex: '#4263EB' },
  { value: 'PURPLE', label: 'Purple', hex: '#9C36B5' },
  { value: 'PINK', label: 'Pink', hex: '#D6336C' },
  { value: 'GREY', label: 'Grey', hex: '#7A7F87' },
];

// Events in no calendar, and the Reservations calendar (the Reservations app's colour).
export const NO_CALENDAR_COLOR = '#F47B20';
export const RESERVATIONS_COLOR = '#0B7285';

export function colorHex(color: CalendarColor | (string & {})): string {
  return CALENDAR_COLORS.find((c) => c.value === color)?.hex ?? NO_CALENDAR_COLOR;
}
