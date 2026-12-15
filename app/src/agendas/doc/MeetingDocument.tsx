import { Ionicons } from '@expo/vector-icons';
import { router, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { KeyboardStickyView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GraphQLRequestError } from '@/api/graphql';
import { openAttachedPhotos } from '@/attachments';
import { useAuth } from '@/auth/AuthContext';
import { ActionSheet, type SheetAction, type SheetContent } from '@/components/ActionSheet';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { HistoryLink } from '@/history';
import { TOOLBAR_HEIGHT } from '@/notes/FormatToolbar';
import { PartyPicker } from '@/parties/PartyPicker';
import type { Party } from '@/parties/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { useUploadsApi } from '@/uploads';

import { onAgendaKeys } from '../addItems';
import { useAgendas } from '../AgendasContext';
import { AddItemsSheet } from '../components/AddItemsSheet';
import { StatusChip } from '../components/StatusChip';
import { kindLabel, linkedIds, linkState, remainingFor, type LinkRow } from '../links';
import { fullWhen, itemTitle } from '../logic';
import { meetingActions, nobodysByDefault, runLine } from '../run';
import type { AgendaItem, MeetingDetail } from '../types';
import { DraftBullet, ItemBullet, type Writing } from './Bullets';
import { MeetingHeader, type MenuAction } from './MeetingHeader';
import { docRows, isDraftKey, type Draft } from './rows';
import { NOTHING } from './session';
import { StayAwake } from './Timer';
import { useMeetingDoc } from './useMeetingDoc';
import { useRowDrag } from './useRowDrag';
import { useThingActions } from './useThingActions';
import { WriteBar } from './WriteBar';
import type { Editor } from './WriteField';

// As on the map: the safe area doesn't include the native tab bar.
const IOS_TAB_BAR_HEIGHT = 49;

// How long Undo is offered for after deleting an item, which is when it is really deleted.
const UNDO_MS = 6000;

// Who is being chosen: whose item it is, who a task is for, or who is on call.
type Picking = { what: 'owner'; place: string } | { what: 'assign' | 'swap'; row: LinkRow };

const PICK_TITLE: Record<Picking['what'], string> = {
  owner: 'Whose item is it?',
  assign: 'Assign to',
  swap: 'Who’s on call?',
};

// One meeting as a document, the same before, during and after it: what it is, then its
// agenda as bullets to write in, with what each is about under it. Tap text to write; hold it
// to move it; tap anything else to see what can be done with it.
export function MeetingDocument({ id, focusItem, c }: { id: string; focusItem?: string; c: Palette }) {
  const { api, version, changed } = useAgendas();
  const { user } = useAuth();
  // On iOS the tab bar floats over the screen, so what sits at the bottom goes above it
  // unless the keyboard is up.
  const insets = useSafeAreaInsets();
  const clear = Platform.OS === 'ios' ? insets.bottom + IOS_TAB_BAR_HEIGHT : 0;
  const doc = useMeetingDoc(api, id, version, useUploadsApi());
  const { meeting, session, load, drafts, photos } = doc;

  const scroller = useRef<KeyboardAwareScrollViewRef>(null);
  const listY = useRef(0);
  const editor = useRef<Editor>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetContent | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  // Where what is ticked in the sheet of tasks, calendar items and so on goes.
  const [attaching, setAttaching] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<string[]>([]);

  // The item (or draft) being written. In a ref too, as leaving a field and choosing the next
  // one come one after the other.
  const [active, setActive] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  // The one just left for another, until that has the keyboard (or should have had it).
  const [left, setLeft] = useState<string | null>(null);
  useEffect(() => {
    if (left === null) return;
    const timer = setTimeout(() => setLeft(null), 500);
    return () => clearTimeout(timer);
  }, [left]);
  // Something opened from the bar is up: the field loses the keyboard, but isn't left.
  const held = useRef(false);

  // Writes in `next`, or in nothing. What was being written is saved or added; a draft with
  // nothing in it goes.
  const write = (next: string | null) => {
    const was = current.current;
    if (was === next) return;
    held.current = false;
    current.current = next;
    setActive(next);
    setLeft(next === null ? null : was);
    const draft = was && isDraftKey(was) ? doc.draft(was) : null;
    if (!draft) return;
    if (draft.text.trim()) void doc.commit(draft.key);
    else doc.discard(draft.key);
  };

  const writing = (place: string): Writing => ({
    editor: active === place ? editor : null,
    leaving: active !== place && left === place,
    onLate: (typed) => {
      const draft = current.current ? doc.draft(current.current) : null;
      if (draft) doc.editDraft(draft.key, { text: draft.text + typed });
    },
    onFocus: () => {
      if (current.current === place) setLeft(null);
    },
    onReturn: () => {
      if (current.current !== place) return;
      const draft = isDraftKey(place) ? doc.draft(place) : null;
      write(draft && !draft.text.trim() ? null : doc.newDraft(place));
    },
    onEmptyBackspace: () => {
      if (current.current !== place) return;
      const at = keys.indexOf(place);
      const before = at > 0 ? keys[at - 1] : null;
      write(before && !(isDraftKey(before) && doc.draft(before)?.status === 'adding') ? before : null);
    },
    onBlur: () => {
      if (!held.current && current.current === place) write(null);
    },
  });

  // An item deleted but for Undo: it goes when that is over, or on leaving.
  const [deleted, setDeleted] = useState<{ id: string; title: string } | null>(null);
  const deleting = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flushDelete = useCallback(() => {
    const going = deleting.current;
    if (!going) return;
    clearTimeout(going.timer);
    deleting.current = null;
    session
      .remove(going.id)
      .catch((e: unknown) => showError('Couldn’t delete the item', e))
      .finally(() => setDeleted((d) => (d?.id === going.id ? null : d)));
  }, [session]);
  const remove = (item: AgendaItem) => {
    flushDelete();
    setDeleted({ id: item.id, title: titleOf(item) });
    deleting.current = { id: item.id, timer: setTimeout(flushDelete, UNDO_MS) };
  };
  const undo = () => {
    if (!deleting.current) return;
    clearTimeout(deleting.current.timer);
    deleting.current = null;
    setDeleted(null);
  };

  // The meetings list shows what changed here once this screen goes.
  const leaving = useEffectEvent(() => {
    const draft = current.current && isDraftKey(current.current) ? doc.draft(current.current) : null;
    if (draft?.text.trim()) void doc.commit(draft.key);
    flushDelete();
    session.idle().then(changed, changed);
  });
  useEffect(() => () => leaving(), []);

  // Leaving would lose these.
  const lost = unsaved.length > 0 || drafts.some((d) => d.status === 'failed') || Object.keys(photos).length > 0;
  usePreventRemove(lost, ({ repeat }) => {
    confirm(
      'Leave without saving?',
      'Some of what you added to this meeting hasn’t been saved yet, and will be lost.',
      'Leave',
      repeat,
      true,
    );
  });

  const items = (meeting?.items ?? []).filter((i) => i.id !== deleted?.id);
  const rows = docRows(items, drafts, session.itemFor);
  const keys = rows.map((r) => r.key);
  const titleOf = (item: AgendaItem) => itemTitle(item, (meeting?.items ?? []).indexOf(item) + 1);

  const move = (itemId: string, after: string | null) =>
    session.move(itemId, after).catch((e: unknown) => showError('Couldn’t move the item', e));
  const nudge = (item: AgendaItem, by: -1 | 1) => {
    const ids = items.map((i) => i.id);
    const at = ids.indexOf(item.id) + by;
    if (at < 0 || at >= ids.length) return;
    void move(item.id, by === 1 ? ids[at] : (ids[at - 1] ?? null));
  };

  const drag = useRowDrag({
    keys,
    scroller,
    onDrop: (key, gap) => {
      const before = keys.slice(0, gap).filter((k) => k !== key && !isDraftKey(k));
      void move(key, before[before.length - 1] ?? null);
    },
    onHold: (key) => {
      const item = items.find((i) => i.id === key);
      if (item) itemMenu(item);
    },
  });

  // Opened at one of its items (from a notification): goes to it, and marks it for a moment.
  const [marked, setMarked] = useState(focusItem ?? null);
  const loaded = meeting !== null;
  const show = useEffectEvent((key: string) => {
    const y = drag.yOf(key);
    if (y !== null) scroller.current?.scrollTo({ y: Math.max(0, listY.current + y - 120), animated: true });
  });
  useEffect(() => {
    if (!loaded || !focusItem) return;
    const go = setTimeout(() => show(focusItem), 400);
    const unmark = setTimeout(() => setMarked(null), 3500);
    return () => {
      clearTimeout(go);
      clearTimeout(unmark);
    };
  }, [loaded, focusItem]);

  const things = useThingActions({
    reload: load,
    onAssign: (row) => setPicking({ what: 'assign', row }),
    onSwap: (row) => setPicking({ what: 'swap', row }),
  });

  const stateOf = (place: string) => {
    const item = meeting?.items.find((i) => i.id === place);
    return linkState(item ?? NOTHING);
  };

  // Where something goes once it has been chosen. Text being written is saved or added
  // first; a draft with nothing in it stays, to become what is put on it.
  const settle = async (place: string): Promise<string | null> => {
    const draft = isDraftKey(place) ? doc.draft(place) : null;
    if (draft && !draft.text.trim()) {
      held.current = false;
      current.current = null;
      setActive(null);
      return place;
    }
    if (current.current === place) write(null);
    if (!isDraftKey(place)) return place;
    await session.idle();
    return session.itemFor(place);
  };
  // Nothing was chosen after all.
  const unsettle = (place: string) => {
    if (isDraftKey(place) && doc.draft(place)?.status === 'writing') doc.discard(place);
  };

  const attachPhotos = async (place: string, source: 'camera' | 'library') => {
    if (!meeting) return;
    const to = await settle(place);
    if (!to) return;
    const room = remainingFor(stateOf(to), 'photo');
    if (room === 0) {
      showError('No room for more photos', new Error('An item can hold at most 10 photos.'));
      return;
    }
    if (!(await doc.addPhotos(to, meeting.locationId, source, room))) unsettle(to);
  };
  const newTask = async (place: string) => {
    if (!meeting) return;
    const after = isDraftKey(place) ? (doc.draft(place)?.after ?? null) : null;
    const to = await settle(place);
    if (!to) return;
    if (!isDraftKey(to)) {
      router.push({ pathname: '/topic-task', params: { itemId: to } });
      return;
    }
    doc.discard(to);
    await session.idle();
    const beside = after && (session.itemFor(after) ?? after);
    router.push({
      pathname: '/topic-task',
      params: { meetingId: meeting.id, ...(beside && !isDraftKey(beside) ? { after: beside } : {}) },
    });
  };

  const attachMenu = (place: string): SheetContent => ({
    title: 'Attach to this item',
    actions: [
      { label: 'Take photo', icon: 'camera-outline', onPress: () => void attachPhotos(place, 'camera') },
      { label: 'Choose photos', icon: 'images-outline', onPress: () => void attachPhotos(place, 'library') },
      { label: 'New task…', icon: 'add-circle-outline', onPress: () => void newTask(place) },
      {
        label: 'Tasks, calendar, equipment and more…',
        icon: 'albums-outline',
        onPress: () =>
          void settle(place).then((to) => {
            if (to) setAttaching(to);
          }),
      },
    ],
  });

  const itemMenu = (item: AgendaItem) => {
    const at = items.indexOf(item);
    const actions: SheetAction[] = [
      { label: 'Attach…', icon: 'attach', onPress: () => setSheet(attachMenu(item.id)) },
      {
        label: 'Change whose item it is…',
        icon: 'person-outline',
        onPress: () => setPicking({ what: 'owner', place: item.id }),
      },
      { label: 'Move up', icon: 'arrow-up', disabled: at <= 0, onPress: () => nudge(item, -1) },
      { label: 'Move down', icon: 'arrow-down', disabled: at === items.length - 1, onPress: () => nudge(item, 1) },
      {
        label: 'History',
        icon: 'time-outline',
        onPress: () =>
          router.push({ pathname: '/history', params: { type: 'agenda_item', id: item.id, title: titleOf(item) } }),
      },
      { label: 'Delete', icon: 'trash-outline', destructive: true, onPress: () => remove(item) },
    ];
    setSheet({ title: titleOf(item), detail: addedBy(item), actions });
  };

  const moveMenu = (item: AgendaItem, row: LinkRow): SheetContent => {
    const moveTo = (to: string | null) =>
      void session.moveLink(row, item.id, to).catch((e: unknown) => showError('Couldn’t move it', e));
    return {
      title: `Move “${row.title}” to`,
      actions: [
        { label: 'A new item', icon: 'add-circle-outline', onPress: () => moveTo(null) },
        ...items
          .filter((i) => i.id !== item.id)
          .map((i): SheetAction => ({ label: titleOf(i), icon: 'ellipse-outline', onPress: () => moveTo(i.id) })),
      ],
    };
  };

  const pillMenu = (item: AgendaItem, row: LinkRow) => {
    const photo = row.asset;
    const actions: SheetAction[] = [
      ...(photo
        ? [
            {
              label: 'View photo',
              icon: 'expand-outline',
              onPress: () =>
                openAttachedPhotos(
                  item.photos,
                  item.photos.findIndex((p) => p.id === photo.id),
                ),
            } satisfies SheetAction,
          ]
        : []),
      ...things.actionsFor(row),
      ...(editable
        ? ([
            { label: 'Move to…', icon: 'return-up-forward-outline', onPress: () => setSheet(moveMenu(item, row)) },
            {
              label: 'Take off this item',
              icon: 'close-circle-outline',
              destructive: true,
              onPress: () =>
                void session.detach(item.id, row).catch((e: unknown) => showError('Couldn’t take it off', e)),
            },
          ] satisfies SheetAction[])
        : []),
    ];
    setSheet({ title: row.title, detail: [kindLabel(row.kind), row.detail].filter(Boolean).join(' · '), actions });
  };

  // The name of whose a draft will be, or null for nobody.
  const draftOwner = ({ owner }: Draft): string | null => {
    if (owner !== undefined) return owner && owner.name;
    return meeting && nobodysByDefault(meeting.status) ? null : user?.name || 'You';
  };

  const onPick = (party: Party) => {
    if (!picking) return;
    if (picking.what === 'owner') void doc.setOwner(picking.place, party);
    else if (picking.what === 'assign') void things.assign(picking.row, party);
    else void things.swap(picking.row, party);
  };

  // Back to the field once what was opened over it has gone.
  const resume = () => {
    if (!held.current) return;
    setTimeout(() => {
      held.current = false;
      editor.current?.focus();
    }, 350);
  };

  // Start, reopen or finish the meeting. Whatever goes wrong, the screen then shows the
  // meeting as it is now.
  const setStatus = async (act: 'start' | 'finish', failed: string) => {
    setStatusBusy(true);
    try {
      write(null);
      const next = await session.setStatus(act);
      changed();
      setEditing(false);
      // A finished meeting goes straight to its minutes.
      if (next.status === 'FINISHED') router.push({ pathname: '/meeting-minutes', params: { id } });
    } catch (e) {
      load();
      if (e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        showError(
          'The meeting was changed',
          new Error('Someone else changed the meeting. It now shows the latest; try again.'),
        );
      } else showError(failed, e);
    } finally {
      setStatusBusy(false);
    }
  };

  const status = meetingActions(meeting?.status ?? 'PLANNED');
  const editable = meeting !== null && (meeting.status !== 'FINISHED' || editing);

  if (!meeting) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {doc.error ? (
          <>
            <Text style={[styles.message, { color: c.textMuted }]}>{doc.error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const allPhotos = items.flatMap((i) => i.photos);
  const menu: MenuAction[] = [
    ...(status.canStart
      ? [
          {
            label: 'Start meeting',
            icon: 'play-outline',
            sf: 'play',
            disabled: statusBusy,
            onPress: () => void setStatus('start', 'Couldn’t start the meeting'),
          } satisfies MenuAction,
        ]
      : []),
    ...(status.canFinish
      ? [
          {
            label: 'Finish meeting…',
            icon: 'stop-outline',
            sf: 'stop',
            disabled: statusBusy,
            onPress: () =>
              confirm(
                'Finish the meeting?',
                'It ends the meeting for everyone. You can reopen it later to add more.',
                'Finish',
                () => void setStatus('finish', 'Couldn’t finish the meeting'),
              ),
          } satisfies MenuAction,
        ]
      : []),
    ...(status.canReopen
      ? [
          {
            label: 'Reopen meeting',
            icon: 'refresh',
            sf: 'arrow.clockwise',
            disabled: statusBusy,
            onPress: () => void setStatus('start', 'Couldn’t reopen the meeting'),
          } satisfies MenuAction,
        ]
      : []),
    ...(status.canStart
      ? []
      : [
          {
            label: status.running ? 'Minutes so far' : 'Minutes',
            icon: 'document-text-outline',
            sf: 'doc.text',
            onPress: () => router.push({ pathname: '/meeting-minutes', params: { id } }),
          } satisfies MenuAction,
        ]),
    {
      label: 'Edit details',
      icon: 'create-outline',
      sf: 'pencil',
      onPress: () => router.push({ pathname: '/meeting-edit', params: { id } }),
    },
    ...(allPhotos.length > 0
      ? [
          {
            label: 'View photos',
            icon: 'images-outline',
            sf: 'photo.on.rectangle',
            onPress: () => openAttachedPhotos(allPhotos, 0),
          } satisfies MenuAction,
        ]
      : []),
  ];

  const pickExclude = (): Party[] => {
    if (picking?.what !== 'assign') return [];
    const task = items.flatMap((i) => i.tasks).find((t) => t.id === picking.row.id);
    return (task?.assignees ?? []) as Party[];
  };
  const picked = attaching === null ? null : stateOf(attaching);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <MeetingHeader
        meeting={meeting}
        actions={menu}
        editing={meeting.status === 'FINISHED' ? editing : null}
        onEditing={(next) => {
          if (!next) write(null);
          setEditing(next);
        }}
        c={c}
      />
      {status.running ? <StayAwake /> : null}
      <KeyboardAwareScrollView
        ref={scroller}
        style={{ backgroundColor: c.background }}
        contentContainerStyle={[styles.page, active !== null && { paddingBottom: 64 + TOOLBAR_HEIGHT }]}
        bottomOffset={24 + TOOLBAR_HEIGHT}
        scrollEnabled={drag.dragging === null}
        onScroll={(e) => drag.onScroll(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        onLayout={(e) => drag.onHeights({ view: e.nativeEvent.layout.height })}
        onContentSizeChange={(_w, h) => drag.onHeights({ content: h })}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <MeetingHead meeting={meeting} c={c} />
        {doc.error ? <Text style={[styles.inset, { color: c.danger }]}>{doc.error}</Text> : null}

        <View
          onLayout={(e) => {
            listY.current = e.nativeEvent.layout.y;
          }}
        >
          {rows.map((row) =>
            row.type === 'item' ? (
              <ItemBullet
                key={row.key}
                item={row.item}
                session={session}
                editable={editable}
                active={active === row.key}
                highlighted={marked === row.key}
                writing={writing(row.key)}
                drag={drag}
                onWrite={() => write(row.key)}
                onOwner={() => setPicking({ what: 'owner', place: row.key })}
                onPill={(pill) => pillMenu(row.item, pill)}
                onAction={(action) => {
                  if (action === 'menu') itemMenu(row.item);
                  else nudge(row.item, action === 'up' ? -1 : 1);
                }}
                onEmpty={() => remove(row.item)}
                onUnsaved={(is) => setUnsaved((all) => (is ? [...all, row.key] : all.filter((k) => k !== row.key)))}
                upload={photos[row.key] ?? null}
                onRetryUpload={() => void doc.sendPhotos(row.key, meeting.locationId, photos[row.key]?.left ?? [])}
                onDropUpload={() => doc.dropPhotos(row.key)}
                c={c}
              />
            ) : (
              <DraftBullet
                key={row.key}
                draft={row.draft}
                owner={draftOwner(row.draft)}
                active={active === row.key}
                writing={writing(row.key)}
                drag={drag}
                onText={(text) => doc.editDraft(row.key, { text, status: 'writing', error: null })}
                onWrite={() => write(row.key)}
                onOwner={() => {
                  held.current = active === row.key;
                  setPicking({ what: 'owner', place: row.key });
                }}
                onRetry={() => void doc.commit(row.key)}
                onDiscard={() => {
                  doc.dropPhotos(row.key);
                  doc.discard(row.key);
                }}
                upload={photos[row.key] ?? null}
                onRetryUpload={() => void doc.sendPhotos(row.key, meeting.locationId, photos[row.key]?.left ?? [])}
                c={c}
              />
            ),
          )}
          {drag.lineY !== null ? (
            <View style={[styles.line, { backgroundColor: c.accent, top: drag.lineY - 1 }]} pointerEvents="none" />
          ) : null}
        </View>

        {editable ? (
          <Pressable
            onPress={() => write(doc.newDraft(null))}
            accessibilityRole="button"
            style={({ pressed }) => [styles.add, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Ionicons name="add" size={20} color={c.accent} style={styles.addIcon} />
            <Text style={{ color: c.accent, fontSize: 16 }}>
              {rows.length > 0 ? 'Add an item' : 'Add the first item'}
            </Text>
          </Pressable>
        ) : rows.length === 0 ? (
          <Text style={[styles.inset, styles.message, { color: c.textMuted }]}>Nothing was on the agenda.</Text>
        ) : null}

        <View style={styles.foot}>
          {editable && items.length > 0 ? (
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              Tap an item to write in it. Hold it to move it, or for more.
            </Text>
          ) : null}
          {meeting.createdBy ? (
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              {[`Planned by ${meeting.createdBy}`, meeting.updatedBy ? `last changed by ${meeting.updatedBy}` : null]
                .filter(Boolean)
                .join(', ')}
            </Text>
          ) : null}
          <HistoryLink entityType="meeting" id={meeting.id} title={meeting.title} c={c} />
        </View>
      </KeyboardAwareScrollView>

      <KeyboardStickyView offset={{ closed: -clear, opened: 0 }} style={styles.floating} pointerEvents="box-none">
        {deleted ? (
          <View style={[styles.undo, { backgroundColor: c.text }]} accessibilityLiveRegion="polite">
            <Text style={[styles.undoText, { color: c.background }]} numberOfLines={1}>
              Deleted “{deleted.title}”
            </Text>
            <Pressable onPress={undo} accessibilityRole="button" hitSlop={12}>
              <Text style={[styles.undoButton, { color: c.background }]}>Undo</Text>
            </Pressable>
          </View>
        ) : null}
        {Platform.OS !== 'web' && active !== null ? (
          <WriteBar
            onAttach={() => {
              held.current = true;
              setSheet(attachMenu(active));
            }}
            onPerson={() => {
              held.current = true;
              setPicking({ what: 'owner', place: active });
            }}
            onNewLine={() => editor.current?.newLine()}
            onFormat={(action) => editor.current?.format(action)}
            onDone={() => write(null)}
            c={c}
          />
        ) : null}
      </KeyboardStickyView>

      <ActionSheet
        content={sheet}
        onClose={(chose) => {
          setSheet(null);
          if (!chose) resume();
        }}
        c={c}
      />
      <PartyPicker
        visible={picking !== null}
        title={PICK_TITLE[picking?.what ?? 'owner']}
        locationId={meeting.locationId}
        exclude={pickExclude()}
        onPick={onPick}
        onNobody={picking?.what === 'owner' ? () => void doc.setOwner(picking.place, null) : undefined}
        onClose={() => {
          setPicking(null);
          resume();
        }}
      />
      <AddItemsSheet
        visible={attaching !== null}
        locationId={meeting.locationId}
        remaining={(kind) => (picked ? remainingFor(picked, kind) : 0)}
        linked={(kind) => (picked ? linkedIds(picked, kind) : [])}
        onAgenda={onAgendaKeys(meeting.items)}
        onSubmit={(chosen) => {
          if (attaching) void doc.attach(attaching, chosen);
        }}
        onClose={() => {
          if (attaching) unsettle(attaching);
          setAttaching(null);
        }}
        c={c}
      />
    </View>
  );
}

const addedBy = (item: AgendaItem): string | null =>
  item.createdBy && item.createdById !== item.presenterId ? `Added by ${item.createdBy}` : null;

// What the meeting is: its name, when, how it's going, and what it's for.
function MeetingHead({ meeting, c }: { meeting: MeetingDetail; c: Palette }) {
  const line = runLine(meeting);
  return (
    <View style={styles.head}>
      <Text style={[styles.title, { color: c.text }]} accessibilityRole="header" selectable>
        {meeting.title}
      </Text>
      <View style={styles.meta}>
        <StatusChip status={meeting.status} c={c} />
        <Text style={[styles.when, { color: c.textMuted }]}>{fullWhen(meeting.startsAt)}</Text>
      </View>
      {line ? <Text style={[styles.when, { color: c.textMuted }]}>{line}</Text> : null}
      {meeting.description ? (
        <Text style={[styles.description, { color: c.text }]} selectable>
          {meeting.description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  message: { fontSize: 15, textAlign: 'center' },
  page: { paddingTop: 12, paddingBottom: 64 },
  inset: { marginHorizontal: 16, marginVertical: 8 },
  head: { gap: 6, paddingHorizontal: 16, paddingBottom: 14 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  when: { fontSize: 15 },
  description: { fontSize: 16, lineHeight: 22, marginTop: 6 },
  line: { position: 'absolute', zIndex: 2, left: 16, right: 16, height: 2, borderRadius: 1 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 16, paddingVertical: 12 },
  // Over the bullets above it.
  addIcon: { marginLeft: -7 },
  foot: { gap: 16, paddingHorizontal: 16, paddingTop: 28 },
  footnote: { fontSize: 13, textAlign: 'center' },
  floating: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  undo: {
    marginHorizontal: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
  },
  undoText: { fontSize: 15, flex: 1 },
  undoButton: { fontSize: 15, fontWeight: '700' },
});
