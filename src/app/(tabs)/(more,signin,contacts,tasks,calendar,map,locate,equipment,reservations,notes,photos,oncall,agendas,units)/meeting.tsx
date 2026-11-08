import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { onAgendaKeys, topicForRows } from '@/agendas/addItems';
import { AddItemsSheet } from '@/agendas/components/AddItemsSheet';
import { StatusChip } from '@/agendas/components/StatusChip';
import { linkSummary, MAX_LINKS, type LinkRow } from '@/agendas/links';
import { fullWhen, itemTitle, moveItem, orderItems, sameOrder, topicByline } from '@/agendas/logic';
import type { AgendaItemSummary, Meeting } from '@/agendas/types';
import { GraphQLRequestError } from '@/api/graphql';
import { NoteContent } from '@/notes/NoteContent';
import { preview } from '@/sopnotes/logic';
import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function TopicRow({
  item,
  number,
  last,
  reordering,
  canUp,
  canDown,
  onMove,
  c,
}: {
  item: AgendaItemSummary;
  number: number;
  last: boolean;
  reordering: boolean;
  canUp: boolean;
  canDown: boolean;
  onMove: (direction: -1 | 1) => void;
  c: Palette;
}) {
  // Tapping the text opens it out in place, in full and formatted; tapping again closes it.
  const [expanded, setExpanded] = useState(false);
  const byline = topicByline(item);
  const links = linkSummary(item);
  const { more } = preview(item.text);
  const title = itemTitle(item, number);
  const open = expanded && !reordering && !!item.text.trim();
  const border = !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border };
  const body = (
    <>
      <View style={[styles.number, { backgroundColor: c.surfaceAlt }]}>
        <Text style={[styles.numberText, { color: c.textMuted }]}>{number}</Text>
      </View>
      <View style={styles.topicBody}>
        {open ? (
          <NoteContent content={item.text} />
        ) : (
          <Text style={[styles.topicTitle, { color: c.text }]} numberOfLines={2}>
            {title}
            {more ? ' …' : ''}
          </Text>
        )}
        <Text style={[styles.topicBy, { color: c.textMuted }]} numberOfLines={1}>
          {byline}
        </Text>
        {links ? (
          <View style={styles.topicLinks}>
            <Ionicons name="link" size={13} color={c.textMuted} />
            <Text style={[styles.topicLinkText, { color: c.textMuted }]} numberOfLines={1}>
              {links}
            </Text>
          </View>
        ) : null}
      </View>
    </>
  );
  if (reordering) {
    return (
      <View style={[styles.topic, border]}>
        {body}
        <Pressable
          onPress={() => onMove(-1)}
          disabled={!canUp}
          accessibilityRole="button"
          accessibilityLabel={`Move ${title} up`}
          hitSlop={8}
          style={{ opacity: canUp ? 1 : 0.25 }}
        >
          <Ionicons name="arrow-up-circle-outline" size={28} color={c.accent} />
        </Pressable>
        <Pressable
          onPress={() => onMove(1)}
          disabled={!canDown}
          accessibilityRole="button"
          accessibilityLabel={`Move ${title} down`}
          hitSlop={8}
          style={{ opacity: canDown ? 1 : 0.25 }}
        >
          <Ionicons name="arrow-down-circle-outline" size={28} color={c.accent} />
        </Pressable>
      </View>
    );
  }
  return (
    <View style={[styles.topic, border]}>
      <Pressable
        onPress={() => setExpanded((e) => !e)}
        disabled={!item.text.trim()}
        accessibilityRole="button"
        accessibilityLabel={`${number}. ${title}, ${byline}${links ? `, links ${links}` : ''}`}
        accessibilityHint={item.text.trim() ? (open ? 'Collapses the topic' : 'Shows the whole topic') : undefined}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.topicTap, { opacity: pressed ? 0.6 : 1 }]}
      >
        {body}
      </Pressable>
      <Pressable
        onPress={() => router.push({ pathname: '/topic', params: { id: item.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Open topic ${number}`}
        hitSlop={8}
      >
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

// One meeting: its title, status, time and description, then its agenda: the topics members
// have added, in one list.
export default function MeetingScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version, changed } = useAgendas();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // While reordering: the agenda's topic IDs in the order being set; null otherwise.
  const [order, setOrder] = useState<string[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [adding, setAdding] = useState(false);
  const agenda = useMemo(() => orderItems(meeting?.items ?? []), [meeting]);
  const onAgenda = useMemo(() => onAgendaKeys(meeting?.items ?? []), [meeting]);

  const load = useCallback(
    () =>
      api.get(id).then(
        (found) => {
          if (found) {
            setMeeting(found);
            setError(null);
          } else {
            setMeeting(null);
            setError('This meeting has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the meeting'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const agendaIds = agenda.map((i) => i.id);
  const shown = order ? order.map((id) => agenda.find((i) => i.id === id)).filter((i) => !!i) : agenda;

  const startReorder = () => setOrder(agendaIds);
  const finishReorder = async () => {
    if (!meeting || !order) return;
    // Topics added or removed meanwhile: what's on screen now decides what's sent.
    const next = [...order.filter((id) => agendaIds.includes(id)), ...agendaIds.filter((id) => !order.includes(id))];
    if (sameOrder(next, agendaIds)) {
      setOrder(null);
      return;
    }
    setSavingOrder(true);
    try {
      await api.reorderItems(meeting.id, next);
      setOrder(null);
      changed();
    } catch (e) {
      if (e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        // Someone changed a topic meanwhile, and SESLogin may have moved some topics before it
        // noticed. What's on screen is no longer the order anyone has: drop it and show the
        // server's.
        setOrder(null);
        changed();
        showError(
          'The agenda was changed',
          new Error('Someone else changed the agenda while you were reordering. It now shows the current order.'),
        );
      } else {
        showError('Couldn’t save the order', e);
      }
    } finally {
      setSavingOrder(false);
    }
  };

  // Add items: one topic made at once from everything ticked, its text naming them, with the member
  // as presenter and all those links. The sheet stays open for more.
  const addItems = async (picked: LinkRow[]): Promise<boolean> => {
    if (!meeting || picked.length === 0) return false;
    try {
      await api.createItem(meeting.id, topicForRows(picked));
      changed();
      return true;
    } catch (e) {
      showError('Couldn’t add the topic', e);
      return false;
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: 'Meeting',
        headerRight: () =>
          meeting ? (
            <Pressable
              onPress={() => router.push({ pathname: '/meeting-edit', params: { id: meeting.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!meeting) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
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

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]} accessibilityRole="header" selectable>
          {meeting.title}
        </Text>
        <View style={styles.meta}>
          <StatusChip status={meeting.status} c={c} />
          <Text style={[styles.when, { color: c.textMuted }]}>{fullWhen(meeting.startsAt)}</Text>
        </View>
      </View>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      {meeting.description ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <Text style={[styles.description, { color: c.text }]} selectable>
            {meeting.description}
          </Text>
        </View>
      ) : null}

      <View style={styles.group}>
        <View style={styles.groupHead}>
          <Text style={[styles.groupTitle, { color: c.textMuted }]} accessibilityRole="header">
            AGENDA
          </Text>
          {agenda.length > 1 ? (
            <Pressable
              onPress={order ? finishReorder : startReorder}
              disabled={savingOrder}
              accessibilityRole="button"
              hitSlop={8}
            >
              {savingOrder ? (
                <ActivityIndicator color={c.accent} />
              ) : (
                <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>{order ? 'Done' : 'Reorder'}</Text>
              )}
            </Pressable>
          ) : null}
        </View>
        {shown.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {shown.map((item, i) => (
              <TopicRow
                key={item.id}
                item={item}
                number={i + 1}
                last={i === shown.length - 1}
                reordering={order !== null}
                canUp={i > 0 && !savingOrder}
                canDown={i < shown.length - 1 && !savingOrder}
                onMove={(d) => setOrder((o) => moveItem(o ?? agendaIds, i, d))}
                c={c}
              />
            ))}
          </View>
        ) : (
          <Text style={[styles.noTopics, { color: c.textMuted }]}>
            No topics yet. Add one so everyone knows what the meeting will cover.
          </Text>
        )}
        <Pressable
          onPress={() => router.push({ pathname: '/topic-edit', params: { meetingId: meeting.id } })}
          disabled={order !== null}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.add,
            { backgroundColor: c.surface, opacity: order !== null ? 0.4 : pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons name="add-circle" size={22} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Add a topic</Text>
        </Pressable>
        <Pressable
          onPress={() => setAdding(true)}
          disabled={order !== null}
          accessibilityRole="button"
          accessibilityLabel="Add items"
          style={({ pressed }) => [
            styles.add,
            { backgroundColor: c.surface, opacity: order !== null ? 0.4 : pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons name="albums-outline" size={22} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Add items</Text>
        </Pressable>
        <Text style={[styles.linkCaption, { color: c.textMuted }]}>
          Tick tasks, equipment, on-call roles, notes and photos and they become one topic straight away, with you as
          presenter. Tap the topic later to write more about it or change what it links.
        </Text>
        <AddItemsSheet
          visible={adding}
          onClose={() => setAdding(false)}
          locationId={meeting.locationId}
          mode="add"
          remaining={() => MAX_LINKS}
          onAgenda={onAgenda}
          onSubmit={addItems}
          c={c}
        />
      </View>

      {meeting.createdBy ? (
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          {[`Planned by ${meeting.createdBy}`, meeting.updatedBy ? `last changed by ${meeting.updatedBy}` : null]
            .filter(Boolean)
            .join(', ')}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  head: { gap: 6 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  when: { fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  description: { fontSize: 16, lineHeight: 22, padding: 14 },
  group: { gap: 6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 12 },
  groupTitle: { fontSize: 13, fontWeight: '500' },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  topicTap: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 14, fontWeight: '700' },
  topicBody: { flex: 1, gap: 4 },
  topicTitle: { fontSize: 16, fontWeight: '600' },
  topicBy: { fontSize: 14 },
  topicLinks: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  topicLinkText: { fontSize: 13, flexShrink: 1 },
  noTopics: { fontSize: 15, marginHorizontal: 12, marginBottom: 4 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, borderRadius: 12 },
  linkCaption: { fontSize: 13, marginHorizontal: 12 },
  footnote: { fontSize: 13, textAlign: 'center' },
});
