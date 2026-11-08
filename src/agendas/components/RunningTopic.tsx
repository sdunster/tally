import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { personName } from '@/oncall/types';

import { changedLinks, linkedIds, linkIdsOf, linkState, linkSummary, remainingFor, withRows } from '../links';
import { itemTitle, topicByline } from '../logic';
import type { AgendaItem, AgendaItemSummary, MeetingsApi } from '../types';
import { AddItemsSheet } from './AddItemsSheet';
import { LinkedItems } from './LinkedItems';
import { TopicTextEditor, type ToolbarHandler } from './TopicTextEditor';

// One topic of a meeting that is under way: its row, which expands into the card the
// meeting is run from: the topic's text (written there, as it is on the topic's own screen),
// who is on call for its roles, its other links and the actions (create a task, link
// something).
export function RunningTopic({
  item,
  number,
  last,
  expanded,
  onToggle,
  reloadKey,
  api,
  onSaved,
  onToolbar,
  c,
}: {
  item: AgendaItemSummary;
  number: number;
  last: boolean;
  expanded: boolean;
  onToggle: () => void;
  // Goes up when the meeting was re-read, so an open card re-reads its topic too (the holder of
  // an on-call role changes without the topic changing).
  reloadKey: number;
  api: MeetingsApi;
  // The topic as SESLogin has it after the card changed it.
  onSaved: (item: AgendaItem) => void;
  onToolbar: (active: boolean, handler: ToolbarHandler) => void;
  c: Palette;
}) {
  const title = itemTitle(item, number);
  const border = !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border };
  const links = linkSummary(item);
  return (
    <View style={border}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${number}. ${title}, ${topicByline(item)}`}
        accessibilityHint={expanded ? 'Collapses it' : 'Opens it to write in'}
        style={({ pressed }) => [styles.head, { opacity: pressed ? 0.6 : 1 }]}
      >
        <View style={[styles.number, { backgroundColor: c.surfaceAlt }]}>
          <Text style={[styles.numberText, { color: c.textMuted }]}>{number}</Text>
        </View>
        <View style={styles.headBody}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={expanded ? undefined : 2}>
            {title}
          </Text>
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {topicByline(item)}
          </Text>
          {links ? (
            <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
              {links}
            </Text>
          ) : null}
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
      </Pressable>
      {expanded ? (
        <TopicBody item={item} reloadKey={reloadKey} api={api} onSaved={onSaved} onToolbar={onToolbar} c={c} />
      ) : null}
    </View>
  );
}

function TopicBody({
  item,
  reloadKey,
  api,
  onSaved,
  onToolbar,
  c,
}: {
  item: AgendaItemSummary;
  reloadKey: number;
  api: MeetingsApi;
  onSaved: (item: AgendaItem) => void;
  onToolbar: (active: boolean, handler: ToolbarHandler) => void;
  c: Palette;
}) {
  const [full, setFull] = useState<AgendaItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = item.id;
  // The version and refresh count `full` was read at, so a save by this card (which already
  // has the topic as it is now) doesn't read it again.
  const loadedAt = useRef<{ version: number; key: number } | null>(null);
  const keyRef = useRef(reloadKey);
  useEffect(() => {
    keyRef.current = reloadKey;
  }, [reloadKey]);

  useEffect(() => {
    if (loadedAt.current?.version === item.version && loadedAt.current.key === reloadKey) return;
    let cancelled = false;
    api.getItem(id).then(
      (found) => {
        if (cancelled) return;
        if (found) {
          loadedAt.current = { version: found.version, key: reloadKey };
          setFull(found);
          setError(null);
        } else setError('This topic has been deleted.');
      },
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'Couldn’t load the topic'),
    );
    return () => {
      cancelled = true;
    };
    // `item.version` and `reloadKey`: re-read when the topic changed or the meeting was re-read.
  }, [api, id, item.version, reloadKey]);

  // What the text editor saves and conflicts report: keep this card's copy and the meeting's.
  const saved = useCallback(
    (updated: AgendaItem) => {
      loadedAt.current = { version: updated.version, key: keyRef.current };
      setFull(updated);
      onSaved(updated);
    },
    [onSaved],
  );

  // Resolves true once the topic is saved (the sheet then closes), false to keep the selection.
  const link = async (picked: Parameters<typeof withRows>[1]): Promise<boolean> => {
    if (!full) return false;
    const state = linkState(full);
    const edits = changedLinks(withRows(state, picked), linkIdsOf(full));
    if (Object.keys(edits).length === 0) return true;
    setBusy(true);
    try {
      saved(await api.patchItem(full.id, full.version, edits));
      return true;
    } catch (e) {
      showError('Couldn’t link it', e);
      // The topic may have changed: show what it is now.
      api.getItem(id).then(
        (found) => found && setFull(found),
        () => {},
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.body}>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      {full ? (
        <>
          {full.onCallRoles.map((role) => (
            <View key={role.id} style={[styles.role, { backgroundColor: c.surfaceAlt }]}>
              <Ionicons name="call-outline" size={20} color={c.textMuted} />
              <View style={styles.roleText}>
                <Text style={[styles.roleName, { color: c.text }]} numberOfLines={1}>
                  {role.name}
                </Text>
                <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
                  {role.primary ? `Now: ${personName(role.primary) || 'A member'}` : 'Nobody on call'}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push({ pathname: '/oncall-role', params: { id: role.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Change who is on call for ${role.name}`}
                hitSlop={8}
              >
                <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Change</Text>
              </Pressable>
            </View>
          ))}

          <LinkedItems item={full} c={c} exclude={['role']} />

          <TopicTextEditor
            itemId={full.id}
            text={item.text}
            version={item.version}
            api={api}
            onSaved={saved}
            onToolbar={onToolbar}
            c={c}
          />

          <View style={styles.actions}>
            <Pressable
              onPress={() => router.push({ pathname: '/topic-task', params: { itemId: full.id } })}
              disabled={remainingFor(linkState(full), 'task') === 0}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.action,
                {
                  backgroundColor: c.surfaceAlt,
                  opacity: remainingFor(linkState(full), 'task') === 0 ? 0.4 : pressed ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons name="add-circle" size={20} color={c.accent} />
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Create task</Text>
            </Pressable>
            <Pressable
              onPress={() => setLinking(true)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Link"
              style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
            >
              {busy ? <ActivityIndicator color={c.accent} /> : <Ionicons name="link" size={18} color={c.accent} />}
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Link…</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push({ pathname: '/topic', params: { id: full.id } })}
              accessibilityRole="button"
              accessibilityLabel="Open the topic"
              style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name="open-outline" size={18} color={c.accent} />
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Topic</Text>
            </Pressable>
          </View>

          <AddItemsSheet
            visible={linking}
            onClose={() => setLinking(false)}
            locationId={full.locationId}
            mode="link"
            linked={(kind) => linkedIds(linkState(full), kind)}
            remaining={(kind) => remainingFor(linkState(full), kind)}
            onSubmit={link}
            c={c}
          />
        </>
      ) : error ? null : (
        <ActivityIndicator color={c.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 14, fontWeight: '700' },
  headBody: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 14 },
  body: { gap: 12, paddingHorizontal: 14, paddingBottom: 14 },
  role: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10 },
  roleText: { flex: 1, gap: 1 },
  roleName: { fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
});
