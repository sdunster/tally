import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PhotoAttachments, useAttachedPhotos } from '@/attachments';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedDocuments, useLinkedDocuments } from '@/linkeddocuments';
import { LinkedNotes, useLinkedNotes } from '@/linkednotes';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { statusColor } from '@/equipment/StatusBadge';
import {
  EQUIPMENT_STATUSES,
  EQUIPMENT_TYPES,
  NEEDS_FIXING,
  statusHint,
  typeInfo,
  type Equipment,
  type EquipmentStatus,
  type EquipmentType,
} from '@/equipment/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_NAME = 200;
const MAX_DESCRIPTION = 5000;
const MAX_COMMENT = 1000;

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// Add a piece of equipment, or edit one's type, name, description, photos and linked notes. Its status is
// changed from its own screen, so every change is logged with a reason.
export default function EditEquipment() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, changed } = useEquipmentContext();
  const [existing, setExisting] = useState<Equipment | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [type, setType] = useState<EquipmentType | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<EquipmentStatus>('IN_SERVICE');
  const [comment, setComment] = useState('');
  const photos = useAttachedPhotos(existing?.locationId ?? (id ? null : (location?.id ?? null)));
  const { reset: resetPhotos } = photos;
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;
  const linkedDocuments = useLinkedDocuments();
  const { reset: resetDocuments } = linkedDocuments;

  useEffect(() => {
    if (!id) return;
    api
      .get(id)
      .then((found) => {
        if (!found) throw new Error('This equipment has been deleted.');
        setExisting(found);
        // A type this build doesn't know yet has to be picked again to save.
        setType(EQUIPMENT_TYPES.find((t) => t.value === found.type)?.value ?? null);
        setName(found.name);
        setDescription(found.description);
        resetPhotos(found.photos);
        resetNotes(found.noteIds, found.notes);
        resetDocuments(found.documentIds, found.documents);
      })
      .catch((e) => {
        showError('Couldn’t open the equipment', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id, resetPhotos, resetNotes, resetDocuments]);

  const canSave = !!type && name.trim().length > 0 && !saving && !loading && !photos.blocking;

  const save = async () => {
    if (!canSave || !type || !location) return;
    setSaving(true);
    const input = {
      type,
      name: name.trim(),
      description: description.trim(),
      // Unchanged, an edit leaves the photos alone.
      ...(photos.changed ? { photoAssetIds: photos.assetIds } : {}),
      // Likewise the linked notes.
      ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
      ...(linkedDocuments.changed ? { documentIds: linkedDocuments.documentIds } : {}),
    };
    try {
      if (existing) {
        await api.update(existing.id, existing.version, input);
        changed();
        router.back();
        return;
      }
      const created = await api.create(location.id, input, status, comment.trim());
      changed();
      // Added already needing a fix: offer to add a task for it, in place of this screen.
      if (NEEDS_FIXING.includes(status)) {
        router.replace({ pathname: '/equipment-task', params: { id: created.id } });
      } else {
        router.back();
      }
    } catch (e) {
      // On a CONFLICT someone else saved first; the edits stay on screen.
      showError('Couldn’t save the equipment', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.name}”?`,
      'It will be removed for everyone at the unit, along with its log.',
      'Delete',
      async () => {
        try {
          await api.remove(existing.id);
          changed();
          router.dismissTo('/equipment');
        } catch (e) {
          showError('Couldn’t delete the equipment', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit equipment' : 'New equipment',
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
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}
      <Section c={c}>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
          placeholder="Name, e.g. KMA56"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_NAME}
          autoFocus={!id}
          returnKeyType="next"
          submitBehavior="blurAndSubmit"
          accessibilityLabel="Name"
          style={[styles.nameInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Description"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>

      <Section title="PHOTOS" c={c}>
        <PhotoAttachments photos={photos} locationId={existing?.locationId ?? location?.id ?? null} c={c} />
      </Section>

      <Section title="NOTES" c={c}>
        <LinkedNotes
          linked={linkedNotes}
          locationId={existing?.locationId ?? location?.id ?? null}
          title={name}
          documentCount={linkedDocuments.documentIds.length}
          c={c}
        />
      </Section>

      <Section title="DOCUMENTS (BETA)" c={c}>
        <LinkedDocuments
          linked={linkedDocuments}
          locationId={existing?.locationId ?? location?.id ?? null}
          noteCount={linkedNotes.noteIds.length}
          c={c}
        />
      </Section>

      <Section title="TYPE" c={c}>
        <View style={styles.chips}>
          {EQUIPMENT_TYPES.map((t) => {
            const selected = t.value === type;
            return (
              <Pressable
                key={t.value}
                onPress={() => setType(t.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.chip, styles.typeChip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
              >
                <Ionicons name={t.icon} size={15} color={selected ? c.accentText : c.textMuted} />
                <Text style={{ color: selected ? c.accentText : c.text, fontWeight: '500' }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {existing && !type ? (
          <Text style={[styles.hint, { color: c.textMuted }]}>
            It’s a {typeInfo(existing.type).label.toLowerCase()}, which this version of Tally doesn’t know. Pick a type
            to save, or update Tally.
          </Text>
        ) : null}
      </Section>

      {existing ? null : (
        <>
          <Section title="STATUS" c={c}>
            <View style={styles.chips}>
              {EQUIPMENT_STATUSES.map((s) => {
                const selected = s.value === status;
                const color = statusColor(s.value, c);
                return (
                  <Pressable
                    key={s.value}
                    onPress={() => setStatus(s.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[
                      styles.chip,
                      styles.statusChip,
                      { borderColor: color, backgroundColor: selected ? color : 'transparent' },
                    ]}
                  >
                    <Text style={{ color: selected ? '#FFFFFF' : color, fontWeight: '600' }}>{s.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.hint, { color: c.textMuted }]}>{statusHint(status)}</Text>
          </Section>
          <Section title="COMMENT (OPTIONAL)" c={c}>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Shown as the first entry in its log"
              placeholderTextColor={c.textMuted}
              multiline
              maxLength={MAX_COMMENT}
              accessibilityLabel="Comment"
              style={[styles.commentInput, { color: c.text }]}
            />
          </Section>
        </>
      )}

      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete equipment</Text>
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
    minHeight: 120,
    textAlignVertical: 'top',
  },
  commentInput: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusChip: { borderWidth: 1.5 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
