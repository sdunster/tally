import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useNotesContext } from '@/notes/NotesContext';
import type { Note } from '@/notes/types';
import { formatEdited } from '@/notes/useNotes';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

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

export default function EditNote() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, folders, folder: selectedFolder, changed } = useNotesContext();
  const [existing, setExisting] = useState<Note | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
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

  const canSave = title.trim().length > 0 && !saving && !loading;

  const save = async () => {
    if (!canSave || !location) return;
    setSaving(true);
    const input = { title: title.trim(), content, folderId };
    try {
      if (existing) await api.updateNote(existing.id, existing.version, input);
      else await api.createNote(location.id, input);
      changed();
      router.back();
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
          router.dismissTo('/notes');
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
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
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
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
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
          value={content}
          onChangeText={setContent}
          placeholder="Write your note…"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_CONTENT}
          accessibilityLabel="Note"
          style={[styles.contentInput, { color: c.text }]}
        />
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
          Every note shows under All notes for {location?.name ?? 'the unit'}. A folder is an extra way to group them.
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
  );
}

const styles = StyleSheet.create({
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
