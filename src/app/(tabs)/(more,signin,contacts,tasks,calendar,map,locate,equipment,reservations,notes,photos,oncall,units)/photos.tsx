import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ADD_OPTIONS, AddPhotoMenu } from '@/photos/components/AddPhotoMenu';
import { PhotoStream } from '@/photos/components/PhotoStream';
import { pickAndAdd } from '@/photos/pickAndAdd';
import { remainingMessage } from '@/photos/pending';
import { usePhotosContext } from '@/photos/PhotosContext';
import { showError } from '@/tasks/confirm';
import { SopNoteBanner } from '@/sopnotes';
import { usePalette } from '@/theme/useTheme';
import { PhotoPermissionError, pickPhotos, type PhotoSource } from '@/uploads';

const EMPTY = 'No photos yet. Add one with +.\n\nPhotos are kept for 30 days, and everyone at the unit can see them.';

export default function Photos() {
  const c = usePalette();
  const {
    location,
    locations,
    error: contextError,
    reload,
    photos,
    streamError,
    hasMore,
    loadingMore,
    refreshing,
    refresh,
    loadMore,
    remainingToday,
    uploads,
    addPhotos,
    retryUpload,
    dismissUpload,
  } = usePhotosContext();
  const [menu, setMenu] = useState(false);

  const allowed = remainingToday ?? 0;
  const canAdd = !!location && remainingToday !== null && allowed > 0;
  const notice = remainingMessage(remainingToday);

  const choose = async (source: PhotoSource) => {
    await pickAndAdd(source, {
      allowed,
      pick: pickPhotos,
      add: addPhotos,
      onRejected: (messages) => showError('Some files weren’t added', new Error(messages.join('\n'))),
      onError: (e) => {
        if (e instanceof PhotoPermissionError && !e.canAskAgain) {
          Alert.alert('Camera is off', e.message, [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]);
        } else {
          showError('Couldn’t add photos', e);
        }
      },
    });
  };

  // On iOS the + is a native menu that grows out of the button; elsewhere it opens the sheet.
  const header = (
    <>
      <Stack.Screen
        options={{
          title: 'Photos',
          headerRight:
            Platform.OS === 'ios'
              ? undefined
              : () =>
                  location ? (
                    <Pressable
                      onPress={() => setMenu(true)}
                      disabled={!canAdd}
                      accessibilityRole="button"
                      accessibilityLabel="Add photos"
                      accessibilityState={{ disabled: !canAdd }}
                      hitSlop={8}
                    >
                      <Ionicons name="add" size={28} color={canAdd ? c.accent : c.textMuted} />
                    </Pressable>
                  ) : null,
        }}
      />
      {Platform.OS === 'ios' && location ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="plus" accessibilityLabel="Add photos" disabled={!canAdd} tintColor={c.accent}>
            {ADD_OPTIONS.map((option) => (
              <Stack.Toolbar.MenuAction key={option.source} icon={option.sf} onPress={() => choose(option.source)}>
                {option.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
    </>
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  // The stream is the screen's first view, so iOS finds it and collapses the large title
  // into the header as it scrolls; a wrapping view would hide it.
  return (
    <>
      <PhotoStream
        photos={photos}
        uploads={uploads}
        c={c}
        loading={photos === null && !streamError}
        empty={streamError ?? EMPTY}
        loadingMore={loadingMore}
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={hasMore ? loadMore : undefined}
        onOpen={(photo) => router.push({ pathname: '/photo', params: { id: photo.id } })}
        onRetry={retryUpload}
        onDismiss={dismissUpload}
        header={
          <View style={styles.header}>
            {header}
            <Pressable
              onPress={() => router.push('/photos-select')}
              accessibilityRole="button"
              accessibilityLabel={`Showing photos at ${location.name}. Change`}
              style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name="people" size={18} color={c.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
                  {location.name}
                </Text>
                <Text style={[styles.pickerSub, { color: c.textMuted }]} numberOfLines={1}>
                  Kept for 30 days
                </Text>
              </View>
              <Ionicons name="chevron-down" size={18} color={c.textMuted} />
            </Pressable>
            <SopNoteBanner locationId={location.id} place="PHOTOS" />
            {notice ? (
              <Text style={[styles.notice, { color: allowed > 0 ? c.textMuted : c.danger }]} accessibilityRole="alert">
                {notice}
              </Text>
            ) : null}
            {streamError && photos && photos.length > 0 ? (
              <Text style={[styles.notice, { color: c.danger }]}>{streamError}</Text>
            ) : null}
          </View>
        }
      />
      <AddPhotoMenu visible={menu} onChoose={choose} onClose={() => setMenu(false)} c={c} />
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: 10, padding: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { fontSize: 16, fontWeight: '600' },
  pickerSub: { fontSize: 13 },
  notice: { fontSize: 14, textAlign: 'center' },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
