import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PhotoAttachments, useAttachedPhotos } from '@/attachments';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedDocuments, useLinkedDocuments } from '@/linkeddocuments';
import { LinkedNotes, useLinkedNotes } from '@/linkednotes';
import { DEFAULT_CAMERA, formatPosition, type LatLng } from '@/map/geo';
import { MapCanvas } from '@/map/MapCanvas';
import { useMapContext } from '@/map/MapContext';
import { MAP_PIN_TYPES, pinTypeInfo, type MapPin, type MapPinType } from '@/map/types';
import { useUserLocation } from '@/map/userLocation';
import { formatEdited } from '@/notes/useNotes';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

const MAX_TITLE = 200;
const MAX_ADDRESS = 500;
const MAX_NOTE = 20000;
// Close enough in to put a pin on the right building.
const PLACING_ZOOM = 16;

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function startingPosition(latitude?: string, longitude?: string): LatLng {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return latitude && longitude && Number.isFinite(lat) && Number.isFinite(lng)
    ? { latitude: lat, longitude: lng }
    : DEFAULT_CAMERA;
}

// Add a pin (`latitude` / `longitude` say where it starts) or edit one (`id`).
export default function EditMapPin() {
  const c = usePalette();
  const params = useLocalSearchParams<{ id?: string; latitude?: string; longitude?: string }>();
  const id = params.id;
  const { api, location, layers, layer: selectedLayer, changed } = useMapContext();
  const showsUserLocation = useUserLocation();
  const [existing, setExisting] = useState<MapPin | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [position, setPosition] = useState<LatLng>(() => startingPosition(params.latitude, params.longitude));
  const [type, setType] = useState<MapPinType | null>(null);
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [layerId, setLayerId] = useState<string | null>(id ? null : (selectedLayer?.id ?? null));
  const photos = useAttachedPhotos(existing?.locationId ?? (id ? null : (location?.id ?? null)));
  const { reset: resetPhotos } = photos;
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;
  const linkedDocuments = useLinkedDocuments();
  const { reset: resetDocuments } = linkedDocuments;

  useEffect(() => {
    if (!id) return;
    api
      .mapPin(id)
      .then((pin) => {
        if (!pin) throw new Error('This pin has been deleted.');
        setExisting(pin);
        setPosition({ latitude: pin.latitude, longitude: pin.longitude });
        setType(pin.type);
        setTitle(pin.title);
        setAddress(pin.address);
        setNote(pin.note);
        setLayerId(pin.layer?.id ?? null);
        resetPhotos(pin.photos);
        resetNotes(pin.noteIds, pin.notes);
        resetDocuments(pin.documentIds, pin.documents);
      })
      .catch((e) => {
        showError('Couldn’t open the pin', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id, resetPhotos, resetNotes, resetDocuments]);

  const canSave = title.trim().length > 0 && !saving && !loading && !photos.blocking;

  const save = async () => {
    if (!canSave || !location) return;
    setSaving(true);
    const input = {
      ...position,
      type,
      title: title.trim(),
      address: address.trim(),
      note,
      layerId,
      // Unchanged, an edit leaves the photos alone.
      ...(photos.changed ? { photoAssetIds: photos.assetIds } : {}),
      // Likewise the linked notes.
      ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
      ...(linkedDocuments.changed ? { documentIds: linkedDocuments.documentIds } : {}),
    };
    try {
      if (existing) await api.updateMapPin(existing.id, existing.version, input);
      else await api.createMapPin(location.id, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT the message says someone else saved first; the edits stay on
      // screen so they can be copied before refreshing.
      showError('Couldn’t save the pin', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.title}”?`,
      'It will be removed from the map for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteMapPin(existing.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t delete the pin', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit pin' : 'New pin',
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
      <Section title="LOCATION" c={c}>
        <MapCanvas
          style={styles.map}
          initialCamera={{ ...position, zoom: PLACING_ZOOM }}
          markers={[
            {
              id: 'pin',
              title: title.trim() || 'New pin',
              color: c.accent,
              icon: pinTypeInfo(type)?.icon,
              ...position,
            },
          ]}
          onMapPress={setPosition}
          showsUserLocation={showsUserLocation}
        />
        <Text style={[styles.hint, styles.position, { color: c.textMuted }]}>
          Tap the map to move the pin. {formatPosition(position)}
        </Text>
      </Section>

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
          value={address}
          onChangeText={setAddress}
          placeholder="Address (optional)"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_ADDRESS}
          multiline
          accessibilityLabel="Address"
          style={[styles.addressInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Notes about this place…"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_NOTE}
          accessibilityLabel="Notes"
          style={[styles.noteInput, { color: c.text }]}
        />
      </Section>

      <Section title="PHOTOS" c={c}>
        <PhotoAttachments photos={photos} locationId={existing?.locationId ?? location?.id ?? null} c={c} />
      </Section>

      <Section title="NOTES" c={c}>
        <LinkedNotes
          linked={linkedNotes}
          locationId={existing?.locationId ?? location?.id ?? null}
          title={title}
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
          {[{ value: null as MapPinType | null, label: 'Plain', icon: 'location' as const }, ...MAP_PIN_TYPES].map(
            (t) => {
              const selected = t.value === type;
              const color = selected ? c.accentText : c.text;
              return (
                <Pressable
                  key={t.value ?? 'none'}
                  onPress={() => setType(t.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.chip, styles.typeChip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
                >
                  <Ionicons name={t.icon} size={16} color={color} />
                  <Text style={{ color, fontWeight: '500' }}>{t.label}</Text>
                </Pressable>
              );
            },
          )}
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>The type sets the pin’s icon on the map.</Text>
      </Section>

      <Section title="LAYER" c={c}>
        <View style={styles.chips}>
          {[{ id: null as string | null, name: 'None' }, ...layers].map((l) => {
            const selected = l.id === layerId;
            return (
              <Pressable
                key={l.id ?? 'none'}
                onPress={() => setLayerId(l.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.chip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
              >
                <Text style={{ color: selected ? c.accentText : c.text, fontWeight: '500' }}>{l.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Every pin shows on the map for {location?.name ?? 'the unit'}. A layer is an extra way to group them.
        </Text>
      </Section>

      {existing ? <HistoryLink entityType="map_pin" inSheet id={existing.id} title={existing.title} c={c} /> : null}
      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete pin</Text>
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
  map: { height: 220 },
  position: { paddingTop: 10 },
  titleInput: {
    fontSize: 17,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  addressInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  noteInput: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: 160, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
  footer: { textAlign: 'center', fontSize: 13, lineHeight: 18 },
});
