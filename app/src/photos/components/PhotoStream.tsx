import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { type Href, Link } from 'expo-router';
import { useMemo, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import type { Palette } from '@/theme/colors';

import { thumbSource } from '../images';
import { buildItems, columnsFor, exactCellSize, GRID_GAP, type StreamItem } from '../layout';
import type { PendingUpload } from '../pending';
import { formatWhen, groupByDay } from '../time';
import type { Photo } from '../types';
import { fitRect } from '../zoom';
import { PendingUploads } from './PendingUploads';

function Thumb({
  photo,
  size,
  onOpen,
  selected,
  zoomHref,
  page,
  c,
}: {
  photo: Photo;
  size: number;
  onOpen: (photo: Photo) => void;
  zoomHref?: (photo: Photo) => Href;
  page: { width: number; height: number };
  // Undefined outside selection mode.
  selected?: boolean;
  c: Palette;
}) {
  const source = thumbSource(photo);
  const { width, height } = photo.asset;
  const thumb = (
    <Pressable
      onPress={zoomHref ? undefined : () => onOpen(photo)}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Photo from ${formatWhen(photo.sortTime)}`}
      accessibilityState={selected === undefined ? undefined : { selected }}
      // Link's asChild can only merge a plain style: a function loses its size, and with it the photo.
      style={
        zoomHref
          ? { width: size, height: size, backgroundColor: c.surfaceAlt }
          : ({ pressed }) => [{ width: size, height: size, backgroundColor: c.surfaceAlt, opacity: pressed ? 0.7 : 1 }]
      }
    >
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={photo.id} />
      ) : null}
      {selected ? <View style={[StyleSheet.absoluteFill, styles.dim]} /> : null}
      {selected === undefined ? null : (
        <View style={styles.check}>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={24}
            color={selected ? c.accent : '#FFFFFF'}
          />
        </View>
      )}
    </Pressable>
  );
  if (!zoomHref) return thumb;
  return (
    <Link href={zoomHref(photo)} asChild>
      <Link.AppleZoom alignmentRect={fitRect(page, width && height ? width / height : null)}>{thumb}</Link.AppleZoom>
    </Link>
  );
}

// The unit's photos as a grid under a heading for each day, newest first.
export function PhotoStream({
  photos,
  uploads,
  header,
  empty,
  loading,
  loadingMore,
  refreshing,
  onRefresh,
  onEndReached,
  onOpen,
  onRetry,
  onDismiss,
  selected,
  zoomHref,
  bottomPadding = 0,
  c,
  now,
}: {
  photos: Photo[] | null;
  uploads: PendingUpload[];
  header?: ReactElement;
  // Shown when there are no photos (and none loading).
  empty: string;
  // Nothing has loaded yet: a spinner instead of `empty`.
  loading?: boolean;
  loadingMore?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onEndReached?: () => void;
  onOpen: (photo: Photo) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  // The selected photos' ids in selection mode, where a tap on a photo still calls onOpen.
  selected?: ReadonlySet<string> | null;
  // Where a thumbnail leads when it should zoom open with the system's transition, in place
  // of onOpen.
  zoomHref?: (photo: Photo) => Href;
  // Extra room at the end for something laid over the list.
  bottomPadding?: number;
  c: Palette;
  now?: Date;
}) {
  const { width, height } = useWindowDimensions();
  const columns = columnsFor(width);
  const size = exactCellSize(width, columns);
  const items = useMemo(() => buildItems(groupByDay(photos ?? [], now), columns), [photos, columns, now]);

  const renderItem = ({ item }: { item: StreamItem }) =>
    item.type === 'heading' ? (
      <Text style={[styles.day, { color: c.text }]} accessibilityRole="header">
        {item.title}
      </Text>
    ) : (
      <View style={styles.row}>
        {item.photos.map((photo) => (
          <Thumb
            key={photo.id}
            photo={photo}
            size={size}
            onOpen={onOpen}
            selected={selected ? selected.has(photo.id) : undefined}
            zoomHref={zoomHref}
            page={{ width, height }}
            c={c}
          />
        ))}
      </View>
    );

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.list, { paddingBottom: styles.list.paddingBottom + bottomPadding }]}
      data={items}
      extraData={selected}
      keyExtractor={(item) => item.key}
      renderItem={renderItem}
      refreshControl={<RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} />}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      ListHeaderComponent={
        <View>
          {header}
          <PendingUploads
            uploads={uploads}
            width={width}
            columns={columns}
            onRetry={onRetry}
            onDismiss={onDismiss}
            c={c}
          />
        </View>
      }
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : uploads.length > 0 ? undefined : (
          <Text style={[styles.empty, { color: c.textMuted }]}>{empty}</Text>
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator color={c.accent} style={{ margin: 16 }} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 32 },
  day: { fontSize: 15, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  row: { flexDirection: 'row', gap: GRID_GAP, marginBottom: GRID_GAP },
  dim: { backgroundColor: 'rgba(0,0,0,0.25)' },
  check: { position: 'absolute', right: 4, bottom: 4 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 24, lineHeight: 21 },
});
