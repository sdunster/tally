import { applyFormat, continueList, type FormatAction, type Selection } from '@tally/core/markdown';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { FormatToolbar, TOOLBAR_HEIGHT } from '@/notes/FormatToolbar';
import { useNotesContext } from '@/notes/NotesContext';
import type { Note, NoteFolder } from '@/notes/types';
import { formatEdited } from '@/notes/useNotes';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

type TextInputInstance = ComponentRef<typeof TextInput>;

const MAX_TITLE = 200;
const MAX_CONTENT = 20000;

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// How many screens at the top of the stack show this note (its editor, and its own screen
// if it was opened from there), so deleting it goes back to wherever it was opened from:
// the Notes list, or an item it was linked from without losing that item's unsaved edits.
function noteScreensOnTop(routes: readonly { name: string }[]): number {
  let count = 0;
  for (let i = routes.length - 1; i >= 0 && (routes[i].name === 'note' || routes[i].name === 'note-item'); i--) count++;
  return Math.max(count, 1);
}

export default function EditNote() {
  const c = usePalette();
  const navigation = useNavigation();
  // `sop` is the unit whose SOP settings opened the note (see UnitSop).
  const { id, sop } = useLocalSearchParams<{ id?: string; sop?: string }>();
  const { api, location, locations, folders: unitFolders, folder: selectedFolder, changed } = useNotesContext();
  const [existing, setExisting] = useState<Note | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  // The content's selection, as last reported. The `selection` prop is only set for a moment
  // after an edit made here (see `apply`), because a permanently controlled selection is
  // buggy on React Native.
  const [contentFocused, setContentFocused] = useState(false);
  const [forcedSelection, setForcedSelection] = useState<Selection | undefined>();
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const contentInput = useRef<TextInputInstance>(null);
  // A note opened from a task or pin can be at another unit than the one Notes shows: its
  // folders, and where it saves, are that unit's.
  const [otherUnitFolders, setOtherUnitFolders] = useState<NoteFolder[]>([]);
  const locationId = existing?.locationId ?? location?.id;
  const otherUnit = !!existing && !!location && existing.locationId !== location.id;
  const folders = otherUnit ? otherUnitFolders : unitFolders;
  const unitName = (otherUnit ? locations?.find((l) => l.id === existing.locationId) : location)?.name;
  const [folderId, setFolderId] = useState<string | null>(id ? null : (selectedFolder?.id ?? null));

  useEffect(() => {
    if (!id) return;
    api
      .note(id)
      .then((note) => {
        if (!note) throw new Error('This note has been deleted.');
        setExisting(note);
        setTitle(note.title);
        setContent(note.content);
        setFolderId(note.folder?.id ?? null);
      })
      .catch((e) => {
        showError('Couldn’t open the note', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id]);

  useEffect(() => {
    if (!otherUnit || !existing) return;
    let cancelled = false;
    api
      .noteFolders(existing.locationId)
      .catch(() => [])
      .then((l) => !cancelled && setOtherUnitFolders(l));
    return () => {
      cancelled = true;
    };
  }, [api, otherUnit, existing]);

  useEffect(() => {
    if (!forcedSelection) return;
    const timer = setTimeout(() => setForcedSelection(undefined), 50);
    return () => clearTimeout(timer);
  }, [forcedSelection]);

  const apply = (edit: { text: string; selection: Selection }) => {
    // Markup counts toward the limit; an edit that would go over is left out.
    if (edit.text.length > MAX_CONTENT) return false;
    setContent(edit.text);
    selection.current = edit.selection;
    setForcedSelection(edit.selection);
    return true;
  };

  // Return at the end of a list item starts the next one. It's seen as a newline added
  // to the text, since key events are unreliable on Android.
  const changeContent = (next: string) => {
    const edit = continueList(content, next, selection.current);
    if (!edit || !apply(edit)) setContent(next);
  };

  const format = (action: FormatAction) => {
    apply(applyFormat(action, content, selection.current));
    // On the web, the toolbar is under the input and pressing it takes the focus.
    if (Platform.OS === 'web') contentInput.current?.focus();
  };

  const canSave = title.trim().length > 0 && !saving && !loading;

  // Opening the note from Profile's SOP settings closed Profile, so going back would land on
  // whatever the tab showed; instead, close the note's screens and reopen those settings.
  // `saved` closes the note's own screen too, as there's nothing more to do there.
  const leave = (saved: boolean) => {
    const routes = navigation.getState()?.routes ?? [];
    const fromItem = routes.length > 1 && routes[routes.length - 2].name === 'note-item';
    if (!sop || (fromItem && !saved)) {
      router.back();
      return;
    }
    router.dismiss(noteScreensOnTop(routes));
    router.navigate({ pathname: '/profile/unit-sop', params: { locationId: sop } }, { withAnchor: true });
  };

  const save = async () => {
    if (!canSave || !locationId) return;
    setSaving(true);
    const input = { title: title.trim(), content, folderId };
    try {
      if (existing) await api.updateNote(existing.id, existing.version, input);
      else await api.createNote(locationId, input);
      changed();
      leave(true);
    } catch (e) {
      // On a CONFLICT the message says someone else saved first; the edits stay on
      // screen so they can be copied before refreshing.
      showError('Couldn’t save the note', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.title}”?`,
      'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteNote(existing.id);
          changed();
          // Past the note's own screen too, which has nothing left to show.
          router.dismiss(noteScreensOnTop(navigation.getState()?.routes ?? []));
        } catch (e) {
          showError('Couldn’t delete the note', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit note' : 'New note',
        headerLeft: () => (
          <Pressable onPress={() => leave(false)} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" hitSlop={8}>
            {saving ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>Save</Text>
            )}
          </Pressable>
        ),
      }}
    />
  );

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  const byline = existing
    ? [
        existing.createdBy ? `Added by ${existing.createdBy}` : null,
        existing.updatedAt > existing.createdAt
          ? `${formatEdited(existing.updatedAt)}${existing.updatedBy ? ` by ${existing.updatedBy}` : ''}`
          : null,
      ].filter(Boolean)
    : [];

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.container}
        bottomOffset={24 + TOOLBAR_HEIGHT}
      >
        {screen}
        <Section c={c}>
          <TextInput
            value={title}
            onChangeText={(t) => setTitle(t.replace(/[\r\n]+/g, ' '))}
            placeholder="Title"
            placeholderTextColor={c.textMuted}
            maxLength={MAX_TITLE}
            autoFocus={!id}
            returnKeyType="next"
            submitBehavior="blurAndSubmit"
            accessibilityLabel="Title"
            style={[styles.titleInput, { color: c.text, borderColor: c.border }]}
          />
          <TextInput
            ref={contentInput}
            value={content}
            onChangeText={changeContent}
            selection={forcedSelection}
            onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
            onFocus={() => setContentFocused(true)}
            onBlur={() => setContentFocused(false)}
            placeholder="Write your note…"
            placeholderTextColor={c.textMuted}
            multiline
            maxLength={MAX_CONTENT}
            accessibilityLabel="Note"
            style={[styles.contentInput, { color: c.text }]}
          />
          {Platform.OS === 'web' ? <FormatToolbar onAction={format} c={c} /> : null}
        </Section>

        <Section title="FOLDER" c={c}>
          <View style={styles.chips}>
            {[{ id: null as string | null, name: 'None' }, ...folders].map((f) => {
              const selected = f.id === folderId;
              return (
                <Pressable
                  key={f.id ?? 'none'}
                  onPress={() => setFolderId(f.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.chip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
                >
                  <Text style={{ color: selected ? c.accentText : c.text, fontWeight: '500' }}>{f.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Every note shows under All notes for {unitName ?? 'the unit'}. A folder is an extra way to group them.
          </Text>
        </Section>

        {existing ? (
          <Pressable
            onPress={remove}
            accessibilityRole="button"
            style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete note</Text>
          </Pressable>
        ) : null}
        {byline.length > 0 ? <Text style={[styles.footer, { color: c.textMuted }]}>{byline.join('\n')}</Text> : null}
      </KeyboardAwareScrollView>
      {Platform.OS !== 'web' && contentFocused ? (
        <KeyboardStickyView>
          <FormatToolbar onAction={format} c={c} />
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  titleInput: {
    fontSize: 17,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  contentInput: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: 240, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
  footer: { textAlign: 'center', fontSize: 13, lineHeight: 18 },
});
