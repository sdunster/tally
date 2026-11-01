export type Palette = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  accent: string;
  accentText: string;
  danger: string;
  success: string;
  warning: string;
  // Between warning and danger: something is wrong, but not enough to stop work.
  caution: string;
  info: string;
  // An orange and a green dark enough in light mode for small text and the badges'
  // cut-out letters, which the SES orange accent and `success` aren't.
  orange: string;
  green: string;
};

// SES orange is used as the accent in both schemes; everything else adapts.
const SES_ORANGE = '#F47B20';

export const light: Palette = {
  background: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceAlt: '#E9E9EF',
  text: '#111114',
  textMuted: '#6B6B73',
  border: '#D9D9DF',
  accent: SES_ORANGE,
  accentText: '#FFFFFF',
  danger: '#D93025',
  success: '#2E9E4F',
  warning: '#C98A00',
  caution: '#E8590C',
  info: '#2B6CD4',
  orange: '#B85400',
  green: '#22803D',
};

export const dark: Palette = {
  background: '#101114',
  surface: '#1C1D21',
  surfaceAlt: '#2A2B30',
  text: '#F4F4F6',
  textMuted: '#9A9AA3',
  border: '#33343A',
  accent: SES_ORANGE,
  accentText: '#FFFFFF',
  danger: '#FF6B5E',
  success: '#4CC46F',
  warning: '#F0B429',
  caution: '#FF8A4C',
  info: '#6EA0FF',
  orange: '#FF8A4C',
  green: '#4CC46F',
};
