import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ActionSheet } from '@/components/ActionSheet';
import { usePalette } from '@/theme/useTheme';

import type { MediaSource } from '../media';
import type { Problem, ProblemMedia } from '../types';
import type { UploadState } from '../useUploads';
import { SecondaryButton } from './ui';

// A problem found at a step: what's wrong, and photos or videos of it.
export function ProblemForm({
  problem,
  uploads,
  canAdd,
  onDescription,
  onPick,
  onRemoveMedia,
  onRetry,
  onRemove,
}: {
  problem: Problem;
  uploads: Record<string, UploadState>;
  canAdd: boolean;
  onDescription: (description: string) => void;
  onPick: (source: MediaSource) => Promise<void>;
  onRemoveMedia: (key: string) => void;
  onRetry: (media: ProblemMedia) => void;
  onRemove: () => void;
}) {
  const c = usePalette();
  const [choosing, setChoosing] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const pick = async (source: MediaSource) => {
    setPreparing(true);
    await onPick(source);
    setPreparing(false);
  };
  const none = problem.media.length === 0;

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.danger }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]}>What’s the problem?</Text>
        <Pressable onPress={onRemove} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.link, { color: c.danger }]}>Remove</Text>
        </Pressable>
      </View>
      <TextInput
        value={problem.description}
        onChangeText={onDescription}
        placeholder="Describe it in a few words"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="What’s the problem?"
        multiline
        // Done closes the keyboard, which covers the button to add a photo.
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        autoFocus={!problem.description}
        maxLength={1000}
        style={[styles.input, { color: c.text, backgroundColor: c.background, borderColor: c.border }]}
      />
      {none ? (
        <Text style={[styles.hint, { color: c.text }]}>
          Please add a photo or video. It makes the problem much quicker to understand and fix.
        </Text>
      ) : (
        <View style={styles.media}>
          {problem.media.map((m) => (
            <Thumb
              key={m.key}
              media={m}
              state={uploads[m.key]}
              onRemove={() => onRemoveMedia(m.key)}
              onRetry={() => onRetry(m)}
            />
          ))}
        </View>
      )}
      {preparing ? (
        <ActivityIndicator color={c.accent} accessibilityLabel="Getting it ready" />
      ) : canAdd ? (
        <SecondaryButton
          title={none ? 'Add a photo or video' : 'Add another'}
          icon="camera"
          onPress={() => setChoosing(true)}
        />
      ) : null}
      <ActionSheet
        c={c}
        content={
          choosing
            ? {
                title: 'Add a photo or video',
                actions: [
                  { label: 'Take a photo', icon: 'camera', onPress: () => void pick('photo') },
                  { label: 'Film a video', icon: 'videocam', onPress: () => void pick('video') },
                  { label: 'Choose from your library', icon: 'images', onPress: () => void pick('library') },
                ],
              }
            : null
        }
        onClose={() => setChoosing(false)}
      />
    </View>
  );
}

function Thumb({
  media,
  state,
  onRemove,
  onRetry,
}: {
  media: ProblemMedia;
  state: UploadState | undefined;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const failed = !media.assetId && state !== undefined && 'error' in state;
  const progress = !media.assetId && state && 'progress' in state ? state.progress : null;
  const kind = media.isVideo ? 'Video' : 'Photo';
  return (
    <View>
      <Pressable
        onPress={onRetry}
        disabled={!failed}
        accessibilityRole={failed ? 'button' : 'image'}
        accessibilityLabel={failed ? `${kind} didn’t upload. Try again` : kind}
        style={styles.thumb}
      >
        {media.isVideo ? (
          <Ionicons name="videocam" size={32} color="#FFFFFF" />
        ) : (
          <Image source={media.uri} style={StyleSheet.absoluteFill} contentFit="cover" />
        )}
        {failed || progress !== null ? (
          <View style={styles.over}>
            {failed ? <Ionicons name="refresh" size={22} color="#FFFFFF" /> : null}
            <Text style={styles.overText}>
              {failed ? 'Try again' : progress === 1 ? 'Checking…' : `${Math.round((progress ?? 0) * 100)}%`}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${kind.toLowerCase()}`}
        hitSlop={10}
        style={styles.remove}
      >
        <Ionicons name="close-circle" size={26} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1.5, padding: 14, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontSize: 18, fontWeight: '600', flex: 1 },
  link: { fontSize: 16, fontWeight: '600' },
  input: { minHeight: 84, borderRadius: 12, borderWidth: 1, padding: 12, fontSize: 17, textAlignVertical: 'top' },
  hint: { fontSize: 15 },
  media: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#3A3A40',
    alignItems: 'center',
    justifyContent: 'center',
  },
  over: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  overText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  remove: { position: 'absolute', top: 2, right: 2 },
});
