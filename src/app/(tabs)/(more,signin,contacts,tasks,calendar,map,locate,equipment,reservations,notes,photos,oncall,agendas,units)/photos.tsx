import { Ionicons } from '@expo/vector-icons';
import { type Href, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ADD_OPTIONS, type AddOption, AddPhotoMenu, CLIPBOARD_OPTION } from '@/photos/components/AddPhotoMenu';
import { PhotoStream } from '@/photos/components/PhotoStream';
import { SELECTION_BAR_HEIGHT, type SelectionAction, SelectionBar } from '@/photos/components/SelectionBar';
import { pickAndAdd } from '@/photos/pickAndAdd';
import { remainingMessage } from '@/photos/pending';
import { confirmAndHidePhotos } from '@/photos/hidePhotos';
import { usePhotosContext } from '@/photos/PhotosContext';
import { useClipboardHasImage } from '@/photos/useClipboardHasImage';
import {
  type BatchCallbacks,
  canSharePhotos,
  confirmAndSavePhotos,
  confirmAndSavePhotosToFiles,
  confirmAndSharePhotos,
} from '@/photos/savePhoto';
import type { Photo } from '@/photos/types';
import { showError } from '@/tasks/confirm';
import { SopNoteBanner } from '@/sopnotes';
import { useTabBar } from '@/tabs/TabBarContext';
import { usePalette } from '@/theme/useTheme';
import { PhotoPermissionError, pickPhotos, type PhotoSource } from '@/uploads';
import type { Asset } from '@/uploads/types';

const EMPTY =
  'No photos yet. Add one from the … menu.\n\nPhotos are kept for 30 days, and everyone at the unit can see them.';

const ADD_LABELS: Record<PhotoSource, string> = {
  camera: 'Add from camera',
  library: 'Add from photo library',
  files: 'Add from files',
  clipboard: 'Add from clipboard',
};

type MenuChoice = PhotoSource | 'select';

const photoHref = (photo: Photo): Href => ({ pathname: '/photo', params: { id: photo.id } });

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
    hidePhoto,
  } = usePhotosContext();
  const { setTabBarHidden } = useTabBar();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [clipboardHasImage, checkClipboard] = useClipboardHasImage();
  // The ids picked in selection mode, or null outside it.
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const selecting = selection !== null && !!location;

  // Photos can leave the stream while they're selected.
  const selectedPhotos = useMemo(
    () => (selection ? (photos ?? []).filter((photo) => selection.has(photo.id)) : []),
    [photos, selection],
  );

  // Back leaves selection mode rather than the screen, and the tab bar comes back if anything
  // else takes over the screen.
  useFocusEffect(
    useCallback(() => {
      if (!selecting) return;
      setTabBarHidden(true);
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!busy) setSelection(null);
        return true;
      });
      return () => {
        setTabBarHidden(false);
        back.remove();
      };
    }, [selecting, busy, setTabBarHidden]),
  );

  const toggle = (photo: Photo) => {
    if (busy) return;
    setSelection((current) => {
      const next = new Set(current);
      if (!next.delete(photo.id)) next.add(photo.id);
      return next;
    });
  };

  const batch = (run: (assets: Asset[], callbacks: BatchCallbacks) => unknown) => () =>
    run(
      selectedPhotos.map((photo) => photo.asset),
      { onBusy: setBusy, onDone: () => setSelection(null) },
    );
  const share = batch(confirmAndSharePhotos);
  const remove = () =>
    confirmAndHidePhotos(
      selectedPhotos.map((photo) => photo.id),
      hidePhoto,
      { onBusy: setBusy, onDone: () => setSelection(null) },
    );
  // iOS's share sheet has its own Save Images and Save to Files, so there the native toolbar
  // only has Share and Delete. Android's sheet only has whatever apps are installed.
  const actions: SelectionAction[] = [
    ...(canSharePhotos()
      ? ([
          { key: 'share', label: 'Share', icon: 'share-outline', run: share },
          { key: 'photos', label: 'Save to Photos', icon: 'download-outline', run: batch(confirmAndSavePhotos) },
          { key: 'files', label: 'Save to Files', icon: 'folder-outline', run: batch(confirmAndSavePhotosToFiles) },
        ] satisfies SelectionAction[])
      : []),
    { key: 'delete', label: 'Delete', icon: 'trash-outline', run: remove, destructive: true },
  ];

  const allowed = remainingToday ?? 0;
  const canAdd = !!location && remainingToday !== null && allowed > 0;
  const notice = remainingMessage(remainingToday);
  const hasPhotos = !!photos && photos.length > 0;

  const addOptions: AddOption<MenuChoice>[] = [...ADD_OPTIONS, ...(clipboardHasImage ? [CLIPBOARD_OPTION] : [])].map(
    (option) => ({
      ...option,
      label: ADD_LABELS[option.source],
      disabled: !canAdd,
    }),
  );
  const selectOption: AddOption<MenuChoice> = {
    source: 'select',
    label: 'Select photos',
    icon: 'checkmark-circle-outline',
    sf: 'checkmark.circle',
    disabled: !hasPhotos,
    dividerBefore: true,
  };

  const choose = async (source: MenuChoice) => {
    if (source === 'select') {
      setSelection(new Set());
      return;
    }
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

  const cancelSelection = () => setSelection(null);

  // On iOS the native toolbar has no room for progress, so it goes in the title.
  const title = !selecting
    ? 'Photos'
    : Platform.OS === 'ios' && busy
      ? busy
      : selectedPhotos.length > 0
        ? `${selectedPhotos.length} selected`
        : 'Select photos';

  // On iOS the … is a native menu that grows out of the button; elsewhere it opens the sheet.
  const header = (
    <>
      <Stack.Screen
        options={{
          title,
          headerBackVisible: !selecting,
          gestureEnabled: !selecting,
          headerRight:
            Platform.OS === 'ios'
              ? undefined
              : () =>
                  selecting ? (
                    <Pressable onPress={cancelSelection} disabled={!!busy} accessibilityRole="button" hitSlop={8}>
                      <Text style={{ color: busy ? c.textMuted : c.accent, fontSize: 16 }}>Cancel</Text>
                    </Pressable>
                  ) : location ? (
                    <Pressable
                      onPress={() => {
                        // Android can refuse clipboard access just as the app comes back to the
                        // front, so the check made then may have missed the image.
                        checkClipboard();
                        setMenu(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Photo options"
                      hitSlop={8}
                    >
                      <Ionicons name="ellipsis-horizontal" size={24} color={c.accent} />
                    </Pressable>
                  ) : null,
        }}
      />
      {Platform.OS === 'ios' && selecting ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button onPress={cancelSelection} disabled={!!busy} tintColor={c.accent}>
            Cancel
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : Platform.OS === 'ios' && location ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="Photo options" tintColor={c.accent}>
            {/* An inline group is set apart from what follows it by a divider. */}
            <Stack.Toolbar.Menu inline>
              {addOptions.map((option) => (
                <Stack.Toolbar.MenuAction
                  key={option.source}
                  icon={option.sf}
                  disabled={option.disabled}
                  onPress={() => choose(option.source)}
                >
                  {option.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.MenuAction
              icon={selectOption.sf}
              disabled={selectOption.disabled}
              onPress={() => choose(selectOption.source)}
            >
              {selectOption.label}
            </Stack.Toolbar.MenuAction>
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
        onOpen={(photo) => (selecting ? toggle(photo) : router.push(photoHref(photo)))}
        onRetry={retryUpload}
        onDismiss={dismissUpload}
        zoomHref={Platform.OS === 'ios' && !selecting ? photoHref : undefined}
        selected={selecting ? selection : null}
        bottomPadding={selecting && Platform.OS !== 'ios' ? SELECTION_BAR_HEIGHT + insets.bottom : 0}
        header={
          <View style={styles.header}>
            {header}
            <Pressable
              onPress={() => router.push('/photos-select')}
              disabled={selecting}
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
      {selecting && Platform.OS === 'ios' ? (
        <Stack.Toolbar>
          <Stack.Toolbar.Button
            icon="trash"
            disabled={selectedPhotos.length === 0 || !!busy}
            onPress={remove}
            tintColor={c.danger}
          >
            Delete
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            icon="square.and.arrow.up"
            disabled={selectedPhotos.length === 0 || !!busy}
            onPress={share}
            tintColor={c.accent}
          >
            Share
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : selecting ? (
        <SelectionBar actions={actions} disabled={selectedPhotos.length === 0} busy={busy} c={c} />
      ) : null}
      <AddPhotoMenu
        visible={menu}
        onChoose={choose}
        onClose={() => setMenu(false)}
        c={c}
        options={[...addOptions, selectOption]}
      />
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
