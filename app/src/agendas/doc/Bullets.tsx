import { Ionicons } from '@expo/vector-icons';
import { useEffect, useEffectEvent, useRef, type Ref } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { NoteContent } from '@/notes/NoteContent';
import type { Palette } from '@/theme/colors';

import { linkCount, linkState, nameFor, shownRows, type LinkRow } from '../links';
import { presenterName } from '../logic';
import type { AgendaItem } from '../types';
import { DocRow } from './DocRow';
import { Pills } from './Pills';
import type { PhotoUpload } from './useMeetingDoc';
import type { Draft } from './rows';
import type { MeetingSession } from './session';
import type { RowDrag } from './useRowDrag';
import { useTopicText } from './useTopicText';
import { WriteField, type Editor } from './WriteField';

// What a bullet being written needs of the document.
export type Writing = {
  editor: Ref<Editor> | null;
  // Going on to the next item: this field stays until that one has the keyboard, so that
  // it isn't put away and back, and what is typed in between goes there.
  leaving: boolean;
  onLate: (typed: string) => void;
  onFocus: () => void;
  onReturn: () => void;
  onEmptyBackspace: () => void;
  onBlur: () => void;
};

// The field of a bullet being written, or just left for the next one.
function Field({
  text,
  onText,
  placeholder,
  writing: { leaving, onLate, ...writing },
  c,
}: {
  text: string;
  onText: (text: string) => void;
  placeholder: string;
  writing: Writing;
  c: Palette;
}) {
  const late = useRef('');
  const typed = (next: string) => {
    if (!leaving) {
      late.current = '';
      onText(next);
      return;
    }
    if (!next.startsWith(text)) return;
    // The field may or may not have been put back to its text since the last of these.
    const extra = next.slice(text.length);
    onLate(extra.startsWith(late.current) ? extra.slice(late.current.length) : extra);
    late.current = extra;
  };
  return <WriteField text={text} onText={typed} placeholder={placeholder} c={c} {...writing} />;
}

// Whose an item is, under its text. Tapping it changes that.
function Owner({ name, onPress, c }: { name: string; onPress: (() => void) | null; c: Palette }) {
  return (
    <Pressable
      onPress={onPress ?? undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${name}’s item`}
      accessibilityHint={onPress ? 'Changes whose item it is' : undefined}
      hitSlop={6}
      style={({ pressed }) => [styles.owner, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Ionicons name="person-outline" size={13} color={c.textMuted} />
      <Text style={[styles.ownerName, { color: c.textMuted }]} numberOfLines={1}>
        {name}
      </Text>
    </Pressable>
  );
}

// Something went wrong with an item's text, and what can be done about it.
function Notice({ text, actions, c }: { text: string; actions: { label: string; onPress: () => void }[]; c: Palette }) {
  return (
    <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]} accessibilityLiveRegion="polite">
      <View style={styles.noticeText}>
        <Ionicons name="cloud-offline-outline" size={18} color={c.danger} />
        <Text style={{ color: c.text, fontSize: 14, flex: 1 }}>{text}</Text>
      </View>
      <View style={styles.noticeActions}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Photos on their way to an item, or that didn't get there.
function Uploading({
  upload,
  onRetry,
  onDrop,
  c,
}: {
  upload: PhotoUpload;
  onRetry: () => void;
  onDrop: () => void;
  c: Palette;
}) {
  const count = upload.left.length;
  const what = count === 1 ? 'photo' : `${count} photos`;
  if (upload.error !== null) {
    return (
      <Notice
        text={`Couldn’t add ${count === 1 ? 'a photo' : what}. ${upload.error}`}
        actions={[
          { label: 'Try again', onPress: onRetry },
          { label: 'Discard', onPress: onDrop },
        ]}
        c={c}
      />
    );
  }
  return (
    <View style={styles.progress} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={c.textMuted} />
      <Text style={[styles.ownerName, { color: c.textMuted }]}>Uploading {what}…</Text>
    </View>
  );
}

// An item of the agenda: its text, whose it is and what is on it. Tapping the text writes in
// it where it is.
export function ItemBullet({
  item,
  session,
  editable,
  active,
  highlighted,
  writing,
  drag,
  onWrite,
  onOwner,
  onPill,
  onAction,
  onEmpty,
  onUnsaved,
  upload,
  onRetryUpload,
  onDropUpload,
  c,
}: {
  item: AgendaItem;
  session: MeetingSession;
  editable: boolean;
  active: boolean;
  highlighted: boolean;
  writing: Writing;
  drag: RowDrag;
  onWrite: () => void;
  onOwner: () => void;
  onPill: (row: LinkRow) => void;
  onAction: (action: 'up' | 'down' | 'menu') => void;
  // Left with nothing in it.
  onEmpty: () => void;
  // Whether it has text that couldn't be saved.
  onUnsaved: (unsaved: boolean) => void;
  upload: PhotoUpload | null;
  onRetryUpload: () => void;
  onDropUpload: () => void;
  c: Palette;
}) {
  const links = linkCount(item);
  const { text, edit, save, conflict, useTheirs, keepMine, failed } = useTopicText(
    session,
    item,
    (t) => t.trim() !== '' || links > 0,
  );
  const rows = shownRows(linkState(item));

  const leave = useEffectEvent(() => {
    if (!text.trim() && links === 0 && !upload) onEmpty();
    else void save();
  });
  useEffect(() => {
    if (!active) return;
    return () => leave();
  }, [active]);

  const unsaved = conflict || failed !== null;
  const report = useEffectEvent(onUnsaved);
  useEffect(() => {
    if (!unsaved) return;
    report(true);
    return () => report(false);
  }, [unsaved]);

  const name = rows.length > 0 ? nameFor(rows) : 'Nothing here yet';
  const presenter = presenterName(item);
  // Nobody is only said while writing in it, to be changed.
  const owner =
    presenter || active ? <Owner name={presenter ?? 'Nobody'} onPress={editable ? onOwner : null} c={c} /> : null;
  return (
    <DocRow
      id={item.id}
      movable={editable && !active}
      drag={drag}
      onAction={onAction}
      highlighted={highlighted}
      c={c}
      under={
        <>
          {owner}
          {conflict ? (
            <Notice
              text="Someone else changed this item’s text while you were writing. Yours is still here."
              actions={[
                { label: 'Use theirs', onPress: useTheirs },
                { label: 'Keep mine', onPress: keepMine },
              ]}
              c={c}
            />
          ) : failed ? (
            <Notice
              text={`Your changes to this item aren’t saved yet. ${failed}`}
              actions={[{ label: 'Try again', onPress: () => void save() }]}
              c={c}
            />
          ) : null}
          <Pills rows={rows} onPress={onPill} c={c} />
          {upload ? <Uploading upload={upload} onRetry={onRetryUpload} onDrop={onDropUpload} c={c} /> : null}
        </>
      }
    >
      {active || writing.leaving ? (
        <Field text={text} onText={edit} placeholder={name} writing={writing} c={c} />
      ) : (
        <Pressable
          onPress={onWrite}
          disabled={!editable}
          accessibilityHint={editable ? 'Writes in it' : undefined}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          {text.trim() ? (
            <NoteContent content={text} selectable={!editable} />
          ) : (
            <Text style={[styles.untitled, { color: c.textMuted }]}>{name}</Text>
          )}
        </Pressable>
      )}
    </DocRow>
  );
}

// An item being written for the first time, on its way to the API, or that didn't get there.
export function DraftBullet({
  draft,
  owner,
  active,
  writing,
  drag,
  onText,
  onWrite,
  onOwner,
  onRetry,
  onDiscard,
  upload,
  onRetryUpload,
  c,
}: {
  draft: Draft;
  // The name of whose it will be, or null for nobody.
  owner: string | null;
  active: boolean;
  writing: Writing;
  drag: RowDrag;
  onText: (text: string) => void;
  onWrite: () => void;
  onOwner: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  upload: PhotoUpload | null;
  onRetryUpload: () => void;
  c: Palette;
}) {
  const { text, status, error, rows } = draft;
  return (
    <DocRow
      id={draft.key}
      movable={false}
      drag={drag}
      c={c}
      under={
        <>
          {upload ? (
            <Uploading upload={upload} onRetry={onRetryUpload} onDrop={onDiscard} c={c} />
          ) : status === 'adding' ? (
            <View style={styles.progress}>
              <ActivityIndicator size="small" color={c.textMuted} />
              <Text style={[styles.ownerName, { color: c.textMuted }]}>Adding…</Text>
            </View>
          ) : owner || active ? (
            <Owner name={owner ?? 'Nobody'} onPress={onOwner} c={c} />
          ) : null}
          {status === 'failed' ? (
            <Notice
              text={`This item isn’t added yet. ${error ?? ''}`.trim()}
              actions={[
                { label: 'Try again', onPress: onRetry },
                { label: 'Discard', onPress: onDiscard },
              ]}
              c={c}
            />
          ) : null}
        </>
      }
    >
      {active || writing.leaving ? (
        <Field text={text} onText={onText} placeholder="What’s it about?" writing={writing} c={c} />
      ) : (
        <Pressable onPress={onWrite} disabled={status === 'adding' || rows.length > 0}>
          {text.trim() ? (
            <NoteContent content={text} selectable={false} />
          ) : (
            <Text style={[styles.untitled, { color: c.textMuted }]}>
              {rows.length > 0 ? nameFor(rows) : 'New item'}
            </Text>
          )}
        </Pressable>
      )}
    </DocRow>
  );
}

const styles = StyleSheet.create({
  untitled: { fontSize: 16, lineHeight: 22 },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: -4 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ownerName: { fontSize: 14 },
  notice: { gap: 10, padding: 12, borderRadius: 10 },
  noticeText: { flexDirection: 'row', gap: 8 },
  noticeActions: { flexDirection: 'row', gap: 24, marginLeft: 26 },
});
