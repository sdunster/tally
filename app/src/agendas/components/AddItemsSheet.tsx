import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { StatusBadge } from '@/equipment/StatusBadge';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import { useNotesContext } from '@/notes/NotesContext';
import { useOnCall } from '@/oncall/OnCallContext';
import { assetThumbSource } from '@/photos/images';
import { cellSize, columnsFor, GRID_GAP } from '@/photos/layout';
import { usePhotosContext } from '@/photos/PhotosContext';
import type { Photo } from '@/photos/types';
import { useTasksContext } from '@/tasks/TasksContext';
import type { Palette } from '@/theme/colors';

import {
  buildRows,
  isSelected,
  kindIsFull,
  sectionHint,
  selectedCount,
  toggleRow,
  type SheetRow,
  type SheetSection,
} from '../addItems';
import { photoRow, rowKey, type LinkKind, type LinkRow } from '../links';
import { documentOptions, equipmentOptions, noteOptions, roleOptions, taskOptions, type PickOption } from '../pickers';

const PHOTO_PAGE = 30;

const EMPTY: SheetSection[] = [
  { kind: 'task', status: 'loading', options: [], photos: [], hasMore: false },
  { kind: 'equipment', status: 'loading', options: [], photos: [], hasMore: false },
  { kind: 'role', status: 'loading', options: [], photos: [], hasMore: false },
  { kind: 'photo', status: 'loading', options: [], photos: [], hasMore: false },
  { kind: 'note', status: 'loading', options: [], photos: [], hasMore: false },
  { kind: 'document', status: 'loading', options: [], photos: [], hasMore: false },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  // The unit whose items are listed: the meeting's.
  locationId: string;
  // "add": each press of Add makes a new topic from the selection, and the sheet stays open
  // with the items just added marked. "link": the selection goes to a topic being edited and
  // the sheet closes.
  mode: 'add' | 'link';
  // How many more of a kind the topic may take (10 less what it has).
  remaining: (kind: LinkKind) => number;
  // IDs of a kind that can't be chosen: already linked to the topic being edited ("link").
  linked?: (kind: LinkKind) => string[];
  // `rowKey`s of items already on one of the meeting's topics, marked "On agenda" ("add").
  onAgenda?: Set<string>;
  // Gets the chosen items; true if they were used (the selection is then cleared), false to
  // keep them for another try.
  onSubmit: (rows: LinkRow[]) => Promise<boolean> | boolean;
  c: Palette;
};

// "Add items" / "Link items": the unit's tasks, equipment, on-call roles, photos and notes in
// one searchable list with circle ticks, to pick any mix of them for a topic. Mounted only
// while open, so each opening starts afresh and the apps it reads from aren't woken before.
export function AddItemsSheet(props: Props) {
  return props.visible ? <Sheet {...props} /> : null;
}

function Sheet({ onClose, locationId, mode, remaining, linked, onAgenda, onSubmit, c }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tasks = useTasksContext().api;
  const roles = useOnCall().api;
  const equipment = useEquipmentContext().api;
  const notes = useNotesContext().api;
  const documents = useDocumentsContext().api;
  const photosApi = usePhotosContext().api;

  const [sections, setSections] = useState<SheetSection[]>(EMPTY);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LinkRow[]>([]);
  // Items added from this sheet, marked "On agenda" before the meeting reloads.
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const patch = useCallback((kind: LinkKind, change: Partial<SheetSection>) => {
    setSections((prev) => prev.map((s) => (s.kind === kind ? { ...s, ...change } : s)));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = <T,>(kind: LinkKind, noun: string, load: () => Promise<T>, done: (value: T) => Partial<SheetSection>) =>
      load().then(
        (value) => !cancelled && patch(kind, { status: 'ready', ...done(value) }),
        (e: unknown) =>
          !cancelled &&
          patch(kind, {
            status: 'error',
            error: e instanceof Error ? e.message : `Couldn’t load the unit’s ${noun}.`,
          }),
      );
    run(
      'task',
      'tasks',
      () => Promise.all([tasks.tasks(locationId, 'DUE', null), tasks.tasks(locationId, 'SCHEDULED', null)]),
      ([due, scheduled]) => ({ options: taskOptions([...due, ...scheduled]) }),
    );
    run(
      'equipment',
      'equipment',
      () => equipment.list(locationId),
      (list) => ({ options: equipmentOptions(list) }),
    );
    run(
      'role',
      'on-call roles',
      () => roles.roles(locationId),
      (list) => ({ options: roleOptions(list) }),
    );
    // No folder: every note at the unit.
    run(
      'note',
      'notes',
      () => notes.notes(locationId, null),
      (list) => ({ options: noteOptions(list) }),
    );
    run(
      'document',
      'documents',
      () => documents.documents(locationId, null),
      (list) => ({ options: documentOptions(list) }),
    );
    run(
      'photo',
      'photos',
      () => photosApi.stream(locationId, PHOTO_PAGE, null),
      (page) => {
        setCursor(page.endCursor);
        return { photos: page.nodes, hasMore: page.hasNextPage };
      },
    );
    return () => {
      cancelled = true;
    };
  }, [tasks, roles, equipment, notes, documents, photosApi, locationId, patch]);

  const morePhotos = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await photosApi.stream(locationId, PHOTO_PAGE, cursor);
      setCursor(page.endCursor);
      setSections((prev) =>
        prev.map((s) =>
          s.kind === 'photo' ? { ...s, photos: [...s.photos, ...page.nodes], hasMore: page.hasNextPage } : s,
        ),
      );
    } catch {
      // Pressing it again tries again.
    } finally {
      setLoadingMore(false);
    }
  };

  const columns = columnsFor(width);
  const size = cellSize(width, columns);
  const rows = useMemo(() => buildRows(sections, query, columns), [sections, query, columns]);

  const isLinked = (kind: LinkKind, id: string) => (linked?.(kind) ?? []).includes(id);
  const isOnAgenda = (kind: LinkKind, id: string) => !!onAgenda?.has(rowKey(kind, id)) || added.has(rowKey(kind, id));

  const toggle = (row: LinkRow) => setSelected((prev) => toggleRow(prev, row, remaining));

  const submit = async () => {
    if (selected.length === 0 || busy) return;
    setBusy(true);
    try {
      const used = await onSubmit(selected);
      if (!used) return;
      if (mode === 'link') {
        onClose();
        return;
      }
      setAdded((prev) => new Set([...prev, ...selected.map((r) => rowKey(r.kind, r.id))]));
      setSelected([]);
    } finally {
      setBusy(false);
    }
  };

  const noun = mode === 'add' ? 'Add' : 'Link';
  const title = mode === 'add' ? 'Add items' : 'Link items';

  const renderRow = ({ item }: { item: SheetRow }) => {
    switch (item.type) {
      case 'header': {
        const hint = sectionHint(item.kind, selectedCount(selected, item.kind), remaining(item.kind));
        return (
          <View style={[styles.sectionHeader, { backgroundColor: c.background }]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]} accessibilityRole="header">
              {item.title.toUpperCase()}
              {item.count !== null ? ` (${item.count})` : ''}
            </Text>
            {hint ? (
              <Text
                style={{ color: kindIsFull(selected, item.kind, remaining) ? c.danger : c.textMuted, fontSize: 12 }}
              >
                {hint}
              </Text>
            ) : null}
          </View>
        );
      }
      case 'status':
        return item.loading ? (
          <ActivityIndicator color={c.accent} style={styles.loading} />
        ) : (
          <Text style={[styles.empty, { color: item.error ? c.danger : c.textMuted }]}>{item.text}</Text>
        );
      case 'more':
        return (
          <Pressable
            onPress={morePhotos}
            disabled={loadingMore}
            accessibilityRole="button"
            style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}
          >
            {loadingMore ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Show more photos</Text>
            )}
          </Pressable>
        );
      case 'option':
        return (
          <OptionRow
            option={item.option}
            picked={isSelected(selected, item.kind, item.option.id)}
            linked={isLinked(item.kind, item.option.id)}
            onAgenda={isOnAgenda(item.kind, item.option.id)}
            full={kindIsFull(selected, item.kind, remaining)}
            onPress={() => toggle(item.option.row)}
            c={c}
          />
        );
      case 'photos':
        return (
          <View style={styles.photoRow}>
            {item.photos.map((photo) => (
              <PhotoCell
                key={photo.id}
                photo={photo}
                size={size}
                picked={isSelected(selected, 'photo', photo.asset.id)}
                linked={isLinked('photo', photo.asset.id)}
                onAgenda={isOnAgenda('photo', photo.asset.id)}
                full={kindIsFull(selected, 'photo', remaining)}
                onPress={() => toggle(photoRow(photo.asset))}
                c={c}
              />
            ))}
          </View>
        );
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.surface }]}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>{mode === 'add' ? 'Done' : 'Cancel'}</Text>
          </Pressable>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Pressable
            onPress={submit}
            disabled={selected.length === 0 || busy}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.action}
          >
            {busy ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: selected.length > 0 ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>
                {selected.length > 0 ? `${noun} (${selected.length})` : noun}
              </Text>
            )}
          </Pressable>
        </View>
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderRow}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          // The list counts its ListHeaderComponent as index 0.
          stickyHeaderIndices={rows.flatMap((r, i) => (r.type === 'header' ? [i + 1] : []))}
          ListHeaderComponent={
            <>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search tasks, equipment, roles, notes and documents"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel="Search items"
                style={[styles.search, { color: c.text, backgroundColor: c.surfaceAlt }]}
              />
              <Text style={[styles.hint, { color: c.textMuted }]}>
                {mode === 'add'
                  ? 'Tick any mix of items and tap Add: they become one topic on the agenda, named after them, with you as presenter. Adding doesn’t change the items.'
                  : 'Linking doesn’t change the items.'}
              </Text>
            </>
          }
          ListEmptyComponent={
            <Text style={[styles.empty, { color: c.textMuted }]}>Nothing matches “{query.trim()}”.</Text>
          }
          contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
        />
      </View>
    </Modal>
  );
}

function OptionRow({
  option,
  picked,
  linked,
  onAgenda,
  full,
  onPress,
  c,
}: {
  option: PickOption;
  picked: boolean;
  linked: boolean;
  onAgenda: boolean;
  full: boolean;
  onPress: () => void;
  c: Palette;
}) {
  const blocked = linked || (full && !picked);
  const parts = [linked ? 'already linked' : null, onAgenda ? 'on the agenda' : null].filter(Boolean);
  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: linked || picked, disabled: blocked }}
      accessibilityLabel={parts.length ? `${option.title}, ${parts.join(', ')}` : option.title}
      style={({ pressed }) => [
        styles.row,
        { borderColor: c.border, opacity: blocked ? 0.5 : 1, backgroundColor: pressed ? c.surfaceAlt : c.surface },
      ]}
    >
      <View style={styles.rowText}>
        <Text style={{ color: c.text, fontSize: 16 }} numberOfLines={1}>
          {option.title}
        </Text>
        {option.status ? (
          <StatusBadge status={option.status} c={c} />
        ) : option.detail ? (
          <Text style={{ color: c.textMuted, fontSize: 13 }} numberOfLines={1}>
            {option.detail}
          </Text>
        ) : null}
      </View>
      {linked ? <Text style={{ color: c.textMuted, fontSize: 13 }}>Linked</Text> : null}
      {onAgenda && !linked ? (
        <View style={[styles.onAgenda, { backgroundColor: c.orange }]}>
          <Text style={[styles.onAgendaText, { color: c.surface }]}>On agenda</Text>
        </View>
      ) : null}
      <Ionicons
        name={linked || picked ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={linked ? c.textMuted : picked ? c.accent : c.border}
      />
    </Pressable>
  );
}

function PhotoCell({
  photo,
  size,
  picked,
  linked,
  onAgenda,
  full,
  onPress,
  c,
}: {
  photo: Photo;
  size: number;
  picked: boolean;
  linked: boolean;
  onAgenda: boolean;
  full: boolean;
  onPress: () => void;
  c: Palette;
}) {
  const source = assetThumbSource(photo.asset);
  const blocked = linked || (full && !picked);
  const parts = [linked ? 'already linked' : null, onAgenda ? 'on the agenda' : null].filter(Boolean);
  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: linked || picked, disabled: blocked }}
      accessibilityLabel={parts.length ? `Photo, ${parts.join(', ')}` : 'Photo'}
      style={{ width: size, height: size, backgroundColor: c.surfaceAlt, opacity: blocked ? 0.5 : 1 }}
    >
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      {onAgenda && !linked ? (
        <View style={[styles.badge, { backgroundColor: c.orange }]}>
          <Text style={[styles.badgeText, { color: c.surface }]}>On agenda</Text>
        </View>
      ) : null}
      <View
        style={[
          styles.tick,
          {
            backgroundColor: linked ? c.textMuted : picked ? c.accent : 'rgba(0,0,0,0.25)',
          },
        ]}
      >
        {linked || picked ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '600' },
  action: { minWidth: 70, alignItems: 'flex-end' },
  search: {
    fontSize: 16,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  hint: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 10 },
  sectionHeader: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, gap: 2 },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  empty: { textAlign: 'center', fontSize: 15, marginVertical: 16, paddingHorizontal: 24 },
  loading: { marginVertical: 16 },
  more: { alignItems: 'center', paddingVertical: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  onAgenda: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  onAgendaText: { fontSize: 12, fontWeight: '600' },
  photoRow: { flexDirection: 'row', gap: GRID_GAP, marginBottom: GRID_GAP },
  tick: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  badge: { position: 'absolute', left: 4, bottom: 4, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  badgeText: { fontSize: 11, fontWeight: '600' },
});
