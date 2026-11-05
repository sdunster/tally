import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { assetThumbSource } from '@/photos/images';
import { cellSize, columnsFor, GRID_GAP } from '@/photos/layout';
import { usePhotosContext } from '@/photos/PhotosContext';
import type { Photo } from '@/photos/types';
import type { Palette } from '@/theme/colors';
import type { Asset } from '@/uploads/types';

const PAGE = 60;

// Choose photos from a unit's Photos stream, newest first, up to `max` of them. Ones already
// attached show ticked and can't be chosen again. Mount it to open it, so each opening starts
// afresh.
export function UnitPhotoPicker({
  visible,
  locationId,
  max,
  attachedIds,
  onPick,
  onClose,
  c,
}: {
  visible: boolean;
  locationId: string;
  max: number;
  attachedIds: string[];
  onPick: (assets: Asset[]) => void;
  onClose: () => void;
  c: Palette;
}) {
  const { api } = usePhotosContext();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Asset[]>([]);

  const load = useCallback(
    (after: string | null) =>
      api.stream(locationId, PAGE, after).then((page) => {
        setPhotos((prev) => [...(after ? (prev ?? []) : []), ...page.nodes]);
        setCursor(page.endCursor);
        setHasMore(page.hasNextPage);
      }),
    [api, locationId],
  );

  useEffect(() => {
    if (!visible) return;
    load(null).catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load the unit’s photos.'));
  }, [visible, load]);

  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      await load(cursor);
    } catch {
      // Scrolling to the end again tries again.
    } finally {
      setLoadingMore(false);
    }
  };

  const toggle = (asset: Asset) =>
    setChosen((prev) =>
      prev.some((a) => a.id === asset.id)
        ? prev.filter((a) => a.id !== asset.id)
        : prev.length < max
          ? [...prev, asset]
          : prev,
    );

  const done = () => {
    onPick(chosen);
    onClose();
  };

  const columns = columnsFor(width);
  const size = cellSize(width, columns);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.background, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.surface }]}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: c.text }]}>Unit Photos</Text>
          <Pressable onPress={done} disabled={chosen.length === 0} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: chosen.length > 0 ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>
              {chosen.length > 0 ? `Add (${chosen.length})` : 'Add'}
            </Text>
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          {max > 0 ? `Choose up to ${max}. ` : ''}Attached photos stay after they leave the unit’s Photos.
        </Text>
        {error ? (
          <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
        ) : !photos ? (
          <ActivityIndicator color={c.accent} style={styles.loading} />
        ) : photos.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>This unit has no photos in the last 30 days.</Text>
        ) : (
          <FlatList
            data={photos}
            key={columns}
            numColumns={columns}
            keyExtractor={(p) => p.id}
            columnWrapperStyle={columns > 1 ? { gap: GRID_GAP } : undefined}
            contentContainerStyle={{ gap: GRID_GAP }}
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              loadingMore ? <ActivityIndicator color={c.accent} style={styles.loading} /> : undefined
            }
            renderItem={({ item }) => {
              const attached = attachedIds.includes(item.asset.id);
              const picked = chosen.some((a) => a.id === item.asset.id);
              const source = assetThumbSource(item.asset);
              const full = !picked && chosen.length >= max;
              return (
                <Pressable
                  onPress={() => toggle(item.asset)}
                  disabled={attached || (full && !picked)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: attached || picked, disabled: attached }}
                  accessibilityLabel={attached ? 'Photo, already attached' : 'Photo'}
                  style={{ width: size, height: size, backgroundColor: c.surfaceAlt, opacity: full ? 0.5 : 1 }}
                >
                  {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  {attached || picked ? (
                    <View style={[styles.tick, { backgroundColor: attached ? c.textMuted : c.accent }]}>
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    </View>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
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
  hint: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 10 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 24 },
  loading: { marginVertical: 24 },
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
});
