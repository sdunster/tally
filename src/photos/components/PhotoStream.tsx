import { Image } from 'expo-image';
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
import { buildItems, cellSize, columnsFor, GRID_GAP, type StreamItem } from '../layout';
import type { PendingUpload } from '../pending';
import { formatWhen, groupByDay } from '../time';
import type { Photo } from '../types';
import { PendingUploads } from './PendingUploads';

function Thumb({ photo, size, onOpen, c }: { photo: Photo; size: number; onOpen: (photo: Photo) => void; c: Palette }) {
  const source = thumbSource(photo);
  return (
    <Pressable
      onPress={() => onOpen(photo)}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Photo from ${formatWhen(photo.sortTime)}`}
      style={({ pressed }) => [
        { width: size, height: size, backgroundColor: c.surfaceAlt, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={photo.id} />
      ) : null}
    </Pressable>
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
  c: Palette;
  now?: Date;
}) {
  const { width } = useWindowDimensions();
  const columns = columnsFor(width);
  const size = cellSize(width, columns);
  const items = useMemo(() => buildItems(groupByDay(photos ?? [], now), columns), [photos, columns, now]);

  const renderItem = ({ item }: { item: StreamItem }) =>
    item.type === 'heading' ? (
      <Text style={[styles.day, { color: c.text }]} accessibilityRole="header">
        {item.title}
      </Text>
    ) : (
      <View style={styles.row}>
        {item.photos.map((photo) => (
          <Thumb key={photo.id} photo={photo} size={size} onOpen={onOpen} c={c} />
        ))}
      </View>
    );

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      data={items}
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
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 24, lineHeight: 21 },
});
