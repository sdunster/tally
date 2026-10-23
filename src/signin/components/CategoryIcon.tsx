import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { useColorScheme, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { usePalette } from '@/theme/useTheme';

import { CATEGORY_ICONS } from '../icons';

// The navy the icons are drawn in; it disappears on a dark background, so dark mode
// swaps it for the text colour. The orange accent stays.
const NAVY = '#1f3d79';

type Props = { name: string | null; size?: number };

// A category's icon, or a plain tag if SESLogin sends a name Tally doesn't have.
export function CategoryIcon({ name, size = 32 }: Props) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  const markup = name ? CATEGORY_ICONS[name] : undefined;
  const xml = useMemo(() => (markup && dark ? markup.replaceAll(NAVY, c.text) : markup), [markup, dark, c.text]);

  if (!xml) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="pricetag-outline" size={size * 0.75} color={c.textMuted} />
      </View>
    );
  }
  return <SvgXml xml={xml} width={size} height={size} />;
}
