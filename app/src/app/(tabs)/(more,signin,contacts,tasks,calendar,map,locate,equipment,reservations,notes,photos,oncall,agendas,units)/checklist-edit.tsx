import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useChecklists } from '@/checklists/ChecklistsContext';
import {
  addItems,
  draftItems,
  itemTexts,
  MAX_DESCRIPTION,
  MAX_ITEM,
  MAX_ITEMS,
  MAX_NAME,
  moveItem,
  type DraftItem,
} from '@/checklists/items';
import type { Checklist } from '@/checklists/types';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function ItemRow({
  item,
  index,
  count,
  onChange,
  onMove,
  onRemove,
  c,
}: {
  item: DraftItem;
  index: number;
  count: number;
  onChange: (text: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  c: Palette;
}) {
  const first = index === 0;
  const last = index === count - 1;
  const label = item.text.trim() || `item ${index + 1}`;
  return (
    <View style={[styles.itemRow, { borderColor: c.border }]}>
      <TextInput
        value={item.text}
        onChangeText={(t) => onChange(t.replace(/[\r\n]+/g, ' '))}
        maxLength={MAX_ITEM}
        returnKeyType="done"
        accessibilityLabel={`Item ${index + 1}`}
        style={[styles.itemInput, { color: c.text }]}
      />
      <Pressable
        onPress={() => onMove(-1)}
        disabled={first}
        accessibilityRole="button"
        accessibilityLabel={`Move ${label} up`}
        hitSlop={6}
      >
        <Ionicons name="chevron-up" size={22} color={first ? c.border : c.textMuted} />
      </Pressable>
      <Pressable
        onPress={() => onMove(1)}
        disabled={last}
        accessibilityRole="button"
        accessibilityLabel={`Move ${label} down`}
        hitSlop={6}
      >
        <Ionicons name="chevron-down" size={22} color={last ? c.border : c.textMuted} />
      </Pressable>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={6}>
        <Ionicons name="close-circle" size={22} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

// Create or edit a checklist: its name, description and the items to check, in order.
export default function EditChecklist() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, changed } = useChecklists();
  const [existing, setExisting] = useState<Checklist | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<DraftItem[]>([]);
  // What is being typed into the row that adds an item.
  const [adding, setAdding] = useState('');

  useEffect(() => {
    if (!id) return;
    api
      .checklist(id)
      .then((checklist) => {
        if (!checklist) throw new Error('This checklist has been deleted.');
        setExisting(checklist);
        setName(checklist.name);
        setDescription(checklist.description ?? '');
        setItems(draftItems(checklist.items));
      })
      .catch((e) => {
        showError('Couldn’t open the checklist', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id]);

  // Something typed but not yet added still counts, so Save doesn't lose it.
  const toSave = itemTexts(addItems(items, adding));
  const full = items.length >= MAX_ITEMS;
  const canSave = name.trim().length > 0 && toSave.length > 0 && !saving && !loading;

  const add = (text: string) => {
    setItems((current) => addItems(current, text));
    setAdding('');
  };

  // Pasting several lines adds them all at once; typing stays in the field until Return.
  const typeAdding = (text: string) => {
    if (/[\r\n]/.test(text)) add(text);
    else setAdding(text);
  };

  const save = async () => {
    if (!canSave || !location) return;
    setSaving(true);
    const input = { name: name.trim(), description: description.trim() || null, items: toSave };
    try {
      if (existing) await api.updateChecklist(existing.id, existing.version, input);
      else await api.createChecklist(location.id, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT the message says someone else saved first; the edits stay on
      // screen so they can be redone after refreshing.
      showError('Couldn’t save the checklist', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.name}”?`,
      'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteChecklist(existing.id);
          changed();
          // Past the checklist's own screen too, which has nothing left to show.
          router.dismissTo('/checklists');
        } catch (e) {
          showError('Couldn’t delete the checklist', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit checklist' : 'New checklist',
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

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {screen}
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
          placeholder="Checklist, e.g. Vehicle pre-start"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_NAME}
          autoFocus={!id}
          accessibilityLabel="Checklist name"
          style={[styles.nameInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="When to use it (optional)"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>ITEMS</Text>
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {items.map((item, index) => (
            <ItemRow
              key={item.key}
              item={item}
              index={index}
              count={items.length}
              onChange={(text) => setItems((all) => all.map((i) => (i.key === item.key ? { ...i, text } : i)))}
              onMove={(by) => setItems((all) => moveItem(all, index, by))}
              onRemove={() => setItems((all) => all.filter((i) => i.key !== item.key))}
              c={c}
            />
          ))}
          {full ? null : (
            <View style={styles.addRow}>
              <Ionicons name="add-circle" size={22} color={adding.trim() ? c.accent : c.textMuted} />
              <TextInput
                value={adding}
                onChangeText={typeAdding}
                onSubmitEditing={() => add(adding)}
                // Stay in the field after Return, ready for the next item.
                submitBehavior="submit"
                placeholder={items.length === 0 ? 'First item, e.g. Tyres inflated' : 'Add an item'}
                placeholderTextColor={c.textMuted}
                maxLength={MAX_ITEM}
                returnKeyType="next"
                accessibilityLabel="New item"
                style={[styles.itemInput, { color: c.text }]}
              />
            </View>
          )}
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          {full
            ? `A checklist can have at most ${MAX_ITEMS} items.`
            : 'One thing to check per item, in the order to check them. Paste a list to add every line at once.'}
        </Text>
      </View>

      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete checklist</Text>
        </Pressable>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  nameInput: {
    fontSize: 17,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  descriptionInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  itemInput: { flex: 1, fontSize: 16, paddingVertical: 12 },
  hint: { fontSize: 13, marginHorizontal: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
