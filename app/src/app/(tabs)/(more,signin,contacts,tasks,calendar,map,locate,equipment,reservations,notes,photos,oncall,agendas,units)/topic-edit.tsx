import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

import { useAgendas } from '@/agendas/AgendasContext';
import { AddItemsSheet } from '@/agendas/components/AddItemsSheet';
import { LinkRowView } from '@/agendas/components/LinkedItems';
import {
  changedLinks,
  emptyLinkIds,
  linkedIds,
  linkIdsOf,
  linkState,
  remainingFor,
  shownRows,
  withoutRow,
  withRows,
  type LinkState,
} from '@/agendas/links';
import { itemProblem, itemTitle, MAX_ITEM_TEXT } from '@/agendas/logic';
import type { AgendaItem, AgendaItemInput, LinkIds } from '@/agendas/types';
import { PhotoAttachments, useAttachedPhotos } from '@/attachments';
import { useAuth } from '@/auth/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { FormatToolbar, TOOLBAR_HEIGHT } from '@/notes/FormatToolbar';
import { applyFormat, continueList, type FormatAction, type Selection } from '@/notes/markdown';
import { type OnCallPerson } from '@/oncall/types';
import { isMember, memberParty, partyKey } from '@/parties/logic';
import { PartyAvatar } from '@/parties/PartyList';
import { PartyPicker } from '@/parties/PartyPicker';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { GraphQLRequestError } from '@/api/graphql';

const NO_LINKS = { ...emptyLinkIds(), tasks: [], equipment: [], onCallRoles: [], photos: [], notes: [], documents: [] };

type TextInputInstance = ComponentRef<typeof TextInput>;

function Section({
  title,
  footer,
  children,
  c,
}: {
  title?: string;
  footer?: string;
  children: React.ReactNode;
  c: Palette;
}) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
      {footer ? <Text style={[styles.footer, { color: c.textMuted }]}>{footer}</Text> : null}
    </View>
  );
}

// Add a topic to a meeting's agenda (`?meetingId=`), or change or delete one (`?id=`).
export default function TopicEdit() {
  const c = usePalette();
  const { id, meetingId } = useLocalSearchParams<{ id?: string; meetingId?: string }>();
  const { api, changed, location } = useAgendas();
  const { user } = useAuth();
  const [existing, setExisting] = useState<AgendaItem | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState('');
  // The selection as last reported; the `selection` prop is only set for a moment after an
  // edit made here, because a permanently controlled selection is buggy on React Native (as
  // in the note editor).
  const [textFocused, setTextFocused] = useState(false);
  const [forcedSelection, setForcedSelection] = useState<Selection | undefined>();
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const textInput = useRef<TextInputInstance>(null);
  // Null on a new topic means the member adding it; on a change, the presenter as saved.
  const [presenter, setPresenter] = useState<OnCallPerson | null>(null);
  const [picking, setPicking] = useState(false);
  // The unit the topic's meeting is at, whose items it links. A new topic reads it from its meeting.
  const [meetingLocationId, setMeetingLocationId] = useState<string | null>(null);
  const locationId = existing?.locationId ?? meetingLocationId ?? (id ? null : (location?.id ?? null));
  // Tasks, equipment, on-call roles and notes; the photos are kept by `photos`, which also uploads.
  const [links, setLinks] = useState<LinkState>(() => linkState(NO_LINKS));
  const [savedLinks, setSavedLinks] = useState<LinkIds>(emptyLinkIds);
  const [linking, setLinking] = useState(false);
  const photos = useAttachedPhotos(locationId);
  const { reset: resetPhotos } = photos;

  const load = useCallback(
    () =>
      api
        .getItem(id!)
        .then((found) => {
          if (!found) throw new Error('This topic has been deleted.');
          setExisting(found);
          setText(found.text);
          setPresenter(found.presenter ?? (found.presenterId ? memberParty(found.presenterId, 'A member') : null));
          setLinks(linkState({ ...found, photos: [], photoAssetIds: [] }));
          setSavedLinks({ ...linkIdsOf(found), photoAssetIds: [] });
          resetPhotos(found.photos);
        })
        .catch((e) => {
          showError('Couldn’t open the topic', e);
          router.back();
        })
        .finally(() => setLoading(false)),
    [api, id, resetPhotos],
  );

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  useEffect(() => {
    if (id || !meetingId) return;
    let cancelled = false;
    api.get(meetingId).then(
      (m) => !cancelled && m && setMeetingLocationId(m.locationId),
      () => {
        // The unit shown stands in.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, id, meetingId]);

  useEffect(() => {
    if (!forcedSelection) return;
    const timer = setTimeout(() => setForcedSelection(undefined), 50);
    return () => clearTimeout(timer);
  }, [forcedSelection]);

  const apply = (edit: { text: string; selection: Selection }) => {
    // Markup counts toward the limit; an edit that would go over is left out.
    if (edit.text.length > MAX_ITEM_TEXT) return false;
    setText(edit.text);
    selection.current = edit.selection;
    setForcedSelection(edit.selection);
    return true;
  };

  // Return at the end of a list item starts the next one. It's seen as a newline added to
  // the text, since key events are unreliable on Android.
  const changeText = (next: string) => {
    const edit = continueList(text, next, selection.current);
    if (!edit || !apply(edit)) setText(next);
  };

  const format = (action: FormatAction) => {
    apply(applyFormat(action, text, selection.current));
    // On the web, the toolbar is under the input and pressing it takes the focus.
    if (Platform.OS === 'web') textInput.current?.focus();
  };

  const targetMeetingId = existing?.meetingId ?? (id ? null : (meetingId ?? null));
  // A new topic sends every list; a change only the ones that differ, so lists nobody touched
  // (deleted items' IDs included) stay as they are.
  const { photoAssetIds: _kept, ...linkEdits } = changedLinks(links, savedLinks);
  const input: AgendaItemInput = {
    text: text.trim(),
    // Sent only when changed, so a presenter deleted since stays.
    presenter:
      presenter && (!existing?.presenter || partyKey(presenter) !== partyKey(existing.presenter)) ? presenter : null,
    ...(existing
      ? { ...linkEdits, ...(photos.changed ? { photoAssetIds: photos.assetIds } : {}) }
      : { ...links.ids, photoAssetIds: photos.assetIds }),
  };
  const hasLinks = Object.values(links.ids).some((ids) => ids.length > 0) || photos.assetIds.length > 0;
  const problem = itemProblem(input, hasLinks);
  const canSave = !problem && !saving && !loading && !!targetMeetingId && !photos.blocking;

  const save = async () => {
    if (!canSave || !targetMeetingId) return;
    setSaving(true);
    try {
      if (existing) await api.updateItem(existing.id, existing.version, input);
      else await api.createItem(targetMeetingId, input);
      changed();
      router.back();
    } catch (e) {
      if (existing && e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        // Someone else saved first. Keep what was typed, and take their version's number so
        // saving again goes through (and replaces their change).
        const latest = await api.getItem(existing.id).catch(() => null);
        if (latest) {
          setExisting(latest);
          showError(
            'The topic was changed',
            new Error(
              'Someone else changed this topic first. Your changes are still here; save again to replace theirs.',
            ),
          );
        } else {
          showError('The topic was changed', new Error('Someone else changed or deleted this topic first.'));
        }
        changed();
      } else {
        showError('Couldn’t save the topic', e);
      }
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${itemTitle(existing, existing.position)}”?`,
      'The topic will be removed from the agenda for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.removeItem(existing.id);
          changed();
          // Past the topic's own screen too, which has nothing left to show.
          router.dismissTo({ pathname: '/meeting', params: { id: existing.meetingId } });
        } catch (e) {
          showError('Couldn’t delete the topic', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Topic' : 'New topic',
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
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>
                {existing ? 'Save' : 'Add'}
              </Text>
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

  const rows = shownRows(links).filter((r) => r.kind !== 'photo');
  const isMe = (!existing && presenter === null) || (!!presenter && isMember(presenter, user?.id));
  // A presenter that's null on an existing topic is a contact deleted since.
  const shown: OnCallPerson =
    presenter ?? memberParty(user?.id ?? '', existing ? 'No longer listed' : (user?.name ?? 'You'));
  const shownName = shown.name || 'A member';

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.container}
        bottomOffset={24 + TOOLBAR_HEIGHT}
      >
        {screen}

        <Section c={c}>
          <TextInput
            ref={textInput}
            value={text}
            onChangeText={changeText}
            selection={forcedSelection}
            onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
            onFocus={() => setTextFocused(true)}
            onBlur={() => setTextFocused(false)}
            placeholder="What’s this topic about?"
            placeholderTextColor={c.textMuted}
            multiline
            maxLength={MAX_ITEM_TEXT}
            autoFocus={!existing}
            accessibilityLabel="Topic"
            style={[styles.textInput, { color: c.text }]}
          />
          {Platform.OS === 'web' ? <FormatToolbar onAction={format} c={c} /> : null}
        </Section>

        <Section
          title="PRESENTER"
          footer="Starts as you. Pick another member or a unit contact, or type a name for a guest speaker."
          c={c}
        >
          <View style={styles.presenter}>
            <PartyAvatar party={{ ...shown, name: shownName }} size={36} c={c} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.presenterName, { color: c.text }]} numberOfLines={1}>
                {shownName}
              </Text>
              <Text style={[styles.presenterSub, { color: c.textMuted }]}>
                {isMe
                  ? 'You'
                  : shown.kind === 'CONTACT'
                    ? 'Unit contact'
                    : existing?.createdBy
                      ? `Added by ${existing.createdBy}`
                      : 'Presenter'}
              </Text>
            </View>
            <Pressable onPress={() => setPicking(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Change</Text>
            </Pressable>
          </View>
        </Section>

        <Section
          title="LINKED"
          footer={`Optional. Link up to 10 each of the unit’s tasks, photos, equipment, on-call roles and notes. Linking doesn’t change them.`}
          c={c}
        >
          {rows.map((row, i) => (
            <LinkRowView
              key={`${row.kind}:${row.id}`}
              row={row}
              first={i === 0}
              onRemove={() =>
                confirm(
                  `Unlink “${row.title}”?`,
                  'It stays where it is. It’s only taken off this topic.',
                  'Unlink',
                  () => setLinks((prev) => withoutRow(prev, row.kind, row.id)),
                )
              }
              c={c}
            />
          ))}
          <PhotoAttachments photos={photos} locationId={locationId} c={c} />
          <Pressable
            onPress={() => setLinking(true)}
            disabled={!locationId}
            accessibilityRole="button"
            accessibilityLabel="Link"
            style={({ pressed }) => [
              styles.linkAction,
              { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="link" size={16} color={c.accent} />
            <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Link…</Text>
          </Pressable>
        </Section>

        {problem && (text.trim() || hasLinks) ? (
          <Text style={[styles.problem, { color: c.danger }]}>{problem}</Text>
        ) : null}

        {existing ? (
          <>
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              {[
                existing.createdBy ? `Added by ${existing.createdBy}` : null,
                existing.updatedBy ? `last changed by ${existing.updatedBy}` : null,
              ]
                .filter(Boolean)
                .join(', ')}
            </Text>
            <Pressable
              onPress={remove}
              accessibilityRole="button"
              style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete topic</Text>
            </Pressable>
          </>
        ) : null}

        {locationId ? (
          <AddItemsSheet
            visible={linking}
            onClose={() => setLinking(false)}
            locationId={locationId}
            mode="link"
            linked={(kind) => (kind === 'photo' ? photos.assetIds : linkedIds(links, kind))}
            remaining={(kind) => (kind === 'photo' ? photos.remaining : remainingFor(links, kind))}
            onSubmit={(picked) => {
              const assets = picked.flatMap((r) => (r.asset ? [r.asset] : []));
              if (assets.length > 0) photos.addAssets(assets);
              setLinks((prev) => withRows(prev, picked));
              return true;
            }}
            c={c}
          />
        ) : null}

        <PartyPicker
          visible={picking}
          title="Presenter"
          locationId={locationId}
          exclude={presenter ? [presenter] : []}
          onPick={setPresenter}
          onClose={() => setPicking(false)}
        />
      </KeyboardAwareScrollView>
      {Platform.OS !== 'web' && textFocused ? (
        <KeyboardStickyView>
          <FormatToolbar onAction={format} c={c} />
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  footer: { fontSize: 13, marginHorizontal: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  problem: { fontSize: 14, marginHorizontal: 12, marginTop: -8 },
  textInput: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: 200, textAlignVertical: 'top' },
  presenter: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  presenterName: { fontSize: 16, fontWeight: '600' },
  presenterSub: { fontSize: 13, marginTop: 1 },
  footnote: { fontSize: 13, textAlign: 'center' },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
  linkAction: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
});
