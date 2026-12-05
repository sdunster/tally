import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PhotoGallery } from '@/attachments';
import type { Palette } from '@/theme/colors';

import { linkState, shownRows, type LinkRow } from '../links';
import type { AgendaItem } from '../types';

type IconName = ComponentProps<typeof Ionicons>['name'];

const ICON: Record<LinkRow['kind'], IconName> = {
  task: 'checkbox-outline',
  photo: 'image-outline',
  equipment: 'construct-outline',
  role: 'call-outline',
  note: 'document-text-outline',
  document: 'folder-open-outline',
};

const KIND_LABEL: Record<LinkRow['kind'], string> = {
  task: 'Task',
  photo: 'Photo',
  equipment: 'Equipment',
  role: 'On-call role',
  note: 'Note',
  document: 'Document',
};

// Opens a linked item on its own screen: the task, the piece of equipment, the on-call
// role's page (where its people are changed) or the note. Photos open in the photo viewer
// from their gallery instead (see PhotoGallery).
export function openLink(row: Pick<LinkRow, 'kind' | 'id'>) {
  switch (row.kind) {
    case 'task':
      router.push({ pathname: '/task', params: { id: row.id } });
      break;
    case 'equipment':
      router.push({ pathname: '/equipment-item', params: { id: row.id } });
      break;
    case 'role':
      router.push({ pathname: '/oncall-item', params: { id: row.id } });
      break;
    case 'note':
      router.push({ pathname: '/note-item', params: { id: row.id } });
      break;
    case 'document':
      router.push({ pathname: '/document-item', params: { id: row.id } });
      break;
    case 'photo':
      break;
  }
}

// One linked item: its icon, title and detail line, opening the item on tap. With `onRemove`
// (the topic editor) a × unlinks it.
export function LinkRowView({
  row,
  first,
  onRemove,
  c,
}: {
  row: LinkRow;
  first: boolean;
  onRemove?: () => void;
  c: Palette;
}) {
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <Pressable
        onPress={() => openLink(row)}
        accessibilityRole="button"
        accessibilityLabel={`${KIND_LABEL[row.kind]}: ${row.title}${row.detail ? `, ${row.detail}` : ''}`}
        accessibilityHint="Opens it"
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name={ICON[row.kind]} size={20} color={c.textMuted} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
            {row.title}
          </Text>
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={1}>
            {[KIND_LABEL[row.kind], row.detail].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {onRemove ? null : <Ionicons name="chevron-forward" size={16} color={c.textMuted} />}
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Unlink ${row.title}`} hitSlop={8}>
          <Ionicons name="close-circle" size={22} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

// The read-only LINKED section of a topic: its tasks, equipment, on-call roles and notes,
// each opening its own screen, and its photos as a row that opens the photo viewer. Not
// shown when nothing is linked; items deleted since they were linked are left out.
export function LinkedItems({
  item,
  c,
  exclude = [],
}: {
  item: AgendaItem;
  c: Palette;
  // Kinds shown elsewhere (the running meeting shows on-call roles with their Change button).
  exclude?: LinkRow['kind'][];
}) {
  const rows = shownRows(linkState(item)).filter((r) => !exclude.includes(r.kind));
  const others = rows.filter((r) => r.kind !== 'photo');
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]} accessibilityRole="header">
        LINKED
      </Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {others.map((row, i) => (
          <LinkRowView key={`${row.kind}:${row.id}`} row={row} first={i === 0} c={c} />
        ))}
        {item.photos.length > 0 && !exclude.includes('photo') ? (
          <View style={others.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            <PhotoGallery assets={item.photos} c={c} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { flex: 1, gap: 1 },
  title: { fontSize: 16 },
  detail: { fontSize: 13 },
});
