/**
 * One open meeting's reads and writes. The screen re-reads the meeting every few
 * seconds, since people add to it from their phones, and several things on it change
 * one topic (its text saves as you type, while links are added), so:
 *
 * - changes to a topic are sent one at a time, each worked out from the topic as it
 *   is when its turn comes, and tried again on a conflict;
 * - a re-read never lands on top of a change made after it was asked for.
 */
import { commitMutation, fetchQuery, graphql } from "react-relay";
import type {
  Environment,
  GraphQLTaggedNode,
  MutationConfig,
  MutationParameters,
  Subscription,
} from "relay-runtime";

import { MutationFieldError } from "../../lib/relayErrors";
import type { sessionCreateTopicMutation } from "./__generated__/sessionCreateTopicMutation.graphql";
import type { sessionDeleteTopicMutation } from "./__generated__/sessionDeleteTopicMutation.graphql";
import type { sessionMeetingQuery } from "./__generated__/sessionMeetingQuery.graphql";
import type { sessionReorderMutation } from "./__generated__/sessionReorderMutation.graphql";
import type { sessionTopicQuery } from "./__generated__/sessionTopicQuery.graphql";
import type {
  sessionUpdateTopicMutation,
  sessionUpdateTopicMutation$variables,
} from "./__generated__/sessionUpdateTopicMutation.graphql";
import { LINK_FIELDS, MAX_LINKS, type LinkField, type LinkIds } from "./links";
import { placed } from "./order";
import type { PartyInput } from "./parties";

// Spread for the components that show what is read: the session only fetches it.
/* eslint-disable relay/must-colocate-fragment-spreads */
export const meetingQuery = graphql`
  query sessionMeetingQuery($id: ID!) {
    meeting(id: $id) {
      ...MeetingScreen_meeting
      ...MeetingDoc_meeting
    }
  }
`;
/* eslint-enable relay/must-colocate-fragment-spreads */

// As above.
/* eslint-disable relay/must-colocate-fragment-spreads */
const topicQuery = graphql`
  query sessionTopicQuery($id: ID!) {
    agendaItem(id: $id) {
      ...TopicView_item
      ...Bullet_item
    }
  }
`;
/* eslint-enable relay/must-colocate-fragment-spreads */

const createTopic = graphql`
  mutation sessionCreateTopicMutation(
    $meetingId: ID!
    $text: String
    $presenterParty: PartyInput
    $taskIds: [ID!]
    $equipmentIds: [ID!]
    $onCallRoleIds: [ID!]
    $calendarEventIds: [ID!]
    $reservationIds: [ID!]
    $photoAssetIds: [ID!]
    $noteIds: [ID!]
    $documentIds: [ID!]
  ) {
    createAgendaItem(
      meetingId: $meetingId
      text: $text
      presenterParty: $presenterParty
      taskIds: $taskIds
      equipmentIds: $equipmentIds
      onCallRoleIds: $onCallRoleIds
      calendarEventIds: $calendarEventIds
      reservationIds: $reservationIds
      photoAssetIds: $photoAssetIds
      noteIds: $noteIds
      documentIds: $documentIds
    ) {
      id
      ...AgendaRail_item
      ...TopicView_item
      ...Bullet_item
    }
  }
`;

const updateTopic = graphql`
  mutation sessionUpdateTopicMutation(
    $id: ID!
    $expectedVersion: Int!
    $text: String
    $presenterParty: PartyInput
    $taskIds: [ID!]
    $equipmentIds: [ID!]
    $onCallRoleIds: [ID!]
    $calendarEventIds: [ID!]
    $reservationIds: [ID!]
    $photoAssetIds: [ID!]
    $noteIds: [ID!]
    $documentIds: [ID!]
  ) {
    updateAgendaItem(
      id: $id
      expectedVersion: $expectedVersion
      text: $text
      presenterParty: $presenterParty
      taskIds: $taskIds
      equipmentIds: $equipmentIds
      onCallRoleIds: $onCallRoleIds
      calendarEventIds: $calendarEventIds
      reservationIds: $reservationIds
      photoAssetIds: $photoAssetIds
      noteIds: $noteIds
      documentIds: $documentIds
    ) {
      ...AgendaRail_item
      ...TopicView_item
      ...Bullet_item
    }
  }
`;

const deleteTopic = graphql`
  mutation sessionDeleteTopicMutation($id: ID!) {
    deleteAgendaItem(id: $id)
  }
`;

const reorder = graphql`
  mutation sessionReorderMutation($meetingId: ID!, $itemIds: [ID!]!) {
    reorderAgendaItems(meetingId: $meetingId, itemIds: $itemIds) {
      ...AgendaRail_item
    }
  }
`;

/** A topic's fields that changes are worked out from, as the store has them. */
export type StoredTopic = { version: number; text: string } & LinkIds;

export type TopicPatch = Omit<
  sessionUpdateTopicMutation$variables,
  "id" | "expectedVersion"
>;

/** Someone else's text is where this person's was to go. */
export class TextConflictError extends Error {
  readonly latest: string;
  constructor(latest: string) {
    super("Someone else changed this topic's text");
    this.latest = latest;
  }
}

/** Whether the API refused a change because the record had changed. */
export function isConflict(error: unknown): boolean {
  return (
    error instanceof MutationFieldError &&
    error.errors.some(
      (e) =>
        (e as { extensions?: { code?: string } }).extensions?.code ===
        "CONFLICT",
    )
  );
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

// The agenda is read from an index that can lag a write by a moment.
const SETTLE_MS = 2_500;

export class MeetingSession {
  readonly environment: Environment;
  readonly meetingId: string;
  readonly unitId: string;
  /** Text typed and not yet saved, by topic. Outlives the topic being on screen. */
  readonly drafts = new Map<string, string>();
  private readonly queues = new Map<string, Promise<unknown>>();
  /** Topics deleted here: changes to them still waiting are dropped. */
  private readonly deleted = new Set<string>();
  private writing = 0;
  private lastWrite = 0;
  private reading: Subscription | null = null;

  constructor(environment: Environment, meetingId: string, unitId: string) {
    this.environment = environment;
    this.meetingId = meetingId;
    this.unitId = unitId;
  }

  async mutate<T extends MutationParameters>(
    mutation: GraphQLTaggedNode,
    variables: T["variables"],
    config: Pick<MutationConfig<T>, "updater" | "optimisticUpdater"> = {},
  ): Promise<T["response"]> {
    this.stopReading();
    this.writing++;
    try {
      return await new Promise<T["response"]>((resolve, reject) => {
        commitMutation<T>(this.environment, {
          ...config,
          mutation,
          variables,
          onCompleted: (response) => resolve(response),
          onError: reject,
        });
      });
    } finally {
      this.writing--;
      this.lastWrite = Date.now();
    }
  }

  /** Re-read the meeting, unless a change is under way or only just made. */
  refresh(): void {
    if (this.writing > 0 || this.reading) return;
    if (Date.now() - this.lastWrite < SETTLE_MS) return;
    this.reading = fetchQuery<sessionMeetingQuery>(
      this.environment,
      meetingQuery,
      { id: this.meetingId },
      { fetchPolicy: "network-only" },
    ).subscribe({
      complete: () => (this.reading = null),
      // Offline for a moment: the next one will do.
      error: () => (this.reading = null),
    });
  }

  /** Re-read it now, waiting for the answer. */
  async reload(): Promise<void> {
    this.stopReading();
    await fetchQuery<sessionMeetingQuery>(
      this.environment,
      meetingQuery,
      { id: this.meetingId },
      { fetchPolicy: "network-only" },
    ).toPromise();
  }

  stopReading(): void {
    this.reading?.unsubscribe();
    this.reading = null;
  }

  /** The topic as the store has it now, or null if it has gone. */
  readTopic(id: string): StoredTopic | null {
    const record = this.environment.getStore().getSource().get(id);
    if (!record || typeof record.version !== "number") return null;
    const ids = Object.fromEntries(
      LINK_FIELDS.map((f) => [f, (record[f] as string[] | undefined) ?? []]),
    ) as unknown as LinkIds;
    return { version: record.version, text: String(record.text ?? ""), ...ids };
  }

  /** Whether anything is linked from the topic. */
  hasLinks(id: string): boolean {
    const topic = this.readTopic(id);
    return topic !== null && LINK_FIELDS.some((f) => topic[f].length > 0);
  }

  /** Change a topic; `build` may be called again, with the topic as it has become. */
  updateTopic(
    id: string,
    build: (topic: StoredTopic) => TopicPatch | null,
  ): Promise<void> {
    const run = async () => {
      for (let attempt = 1; ; attempt++) {
        if (this.deleted.has(id)) return;
        const topic = this.readTopic(id);
        if (!topic) throw new Error("This topic has been deleted.");
        const patch = build(topic);
        if (!patch) return;
        try {
          await this.mutate<sessionUpdateTopicMutation>(updateTopic, {
            id,
            expectedVersion: topic.version,
            ...patch,
          });
          return;
        } catch (error) {
          if (!isConflict(error) || attempt === 3) throw error;
          await fetchQuery<sessionTopicQuery>(
            this.environment,
            topicQuery,
            { id },
            { fetchPolicy: "network-only" },
          ).toPromise();
        }
      }
    };
    const turn = (this.queues.get(id) ?? Promise.resolve()).then(run, run);
    this.queues.set(id, turn);
    return turn;
  }

  /** Save `text` over `base`, the text it was typed over. */
  saveText(id: string, base: string, text: string): Promise<void> {
    return this.updateTopic(id, (topic) => {
      if (topic.text === text) return null;
      if (topic.text !== base) throw new TextConflictError(topic.text);
      return { text };
    });
  }

  link(id: string, field: LinkField, ids: readonly string[]): Promise<void> {
    return this.updateTopic(id, (topic) => {
      const added = ids.filter((i) => !topic[field].includes(i));
      if (added.length === 0) return null;
      const next = [...topic[field], ...added];
      if (next.length > MAX_LINKS)
        throw new Error(`A topic can have at most ${MAX_LINKS} of each thing.`);
      return { [field]: next };
    });
  }

  unlink(id: string, field: LinkField, linkedId: string): Promise<void> {
    return this.updateTopic(id, (topic) =>
      topic[field].includes(linkedId)
        ? { [field]: topic[field].filter((i) => i !== linkedId) }
        : null,
    );
  }

  /** The agenda's topics in order, as the store has them now. */
  topicIds(): string[] {
    const items = this.environment.getStore().getSource().get(this.meetingId)
      ?.items as { __refs: string[] } | undefined;
    return items?.__refs ?? [];
  }

  /**
   * Add a topic at the end of the agenda, or `after` another. Presented by whoever is
   * signed in unless `presenterParty` says otherwise. Returns its ID.
   */
  async addTopic(
    text: string,
    links: Partial<LinkIds> = {},
    {
      after = null,
      presenterParty,
    }: { after?: string | null; presenterParty?: PartyInput } = {},
  ): Promise<string> {
    const { createAgendaItem } = await this.mutate<sessionCreateTopicMutation>(
      createTopic,
      { meetingId: this.meetingId, text, presenterParty, ...links },
      {
        updater: (store) => {
          const meeting = store.get(this.meetingId);
          const item = store.getRootField("createAgendaItem");
          const items = meeting?.getLinkedRecords("items");
          if (!meeting || !item || !items) return;
          const at = items.findIndex((i) => i?.getDataID() === after);
          meeting.setLinkedRecords(
            at < 0 ? [...items, item] : items.toSpliced(at + 1, 0, item),
            "items",
          );
        },
      },
    );
    const { id } = createAgendaItem;
    // The API added it at the end. It is added whatever comes of this; at worst it
    // stays there.
    if (after !== null)
      await this.arrange((ids) => placed(ids, id, after, 1), true).catch(() =>
        this.reload().catch(() => {}),
      );
    return id;
  }

  async deleteTopic(id: string): Promise<void> {
    const remove: MutationConfig<sessionDeleteTopicMutation>["updater"] = (
      store,
    ) => {
      const meeting = store.get(this.meetingId);
      const items = meeting?.getLinkedRecords("items");
      if (meeting && items)
        meeting.setLinkedRecords(
          items.filter((i) => i?.getDataID() !== id),
          "items",
        );
    };
    this.deleted.add(id);
    try {
      await this.mutate<sessionDeleteTopicMutation>(
        deleteTopic,
        { id },
        { updater: remove, optimisticUpdater: remove },
      );
    } catch (error) {
      this.deleted.delete(id);
      throw error;
    }
    this.drafts.delete(id);
  }

  /**
   * Put the topics in the order `change` makes of it. The API refuses an order that
   * misses a topic added meanwhile, so that is worked out again from a fresh read.
   * `always` sends it though the store has that order already.
   */
  async arrange(
    change: (ids: string[]) => string[],
    always = false,
  ): Promise<void> {
    const attempt = async () => {
      const ids = this.topicIds();
      const next = change(ids);
      if (always || next.some((id, i) => id !== ids[i]))
        await this.reorder(next);
    };
    try {
      await attempt();
    } catch (error) {
      if (!(error instanceof MutationFieldError)) throw error;
      await this.reload();
      await attempt();
    }
  }

  async reorder(itemIds: string[]): Promise<void> {
    const arrange: MutationConfig<sessionReorderMutation>["updater"] = (
      store,
    ) => {
      const meeting = store.get(this.meetingId);
      const records = itemIds.map((id) => store.get(id));
      if (meeting && records.every((r) => r != null))
        meeting.setLinkedRecords(records, "items");
    };
    // Its turn comes after every topic's own changes, which it would conflict with.
    await Promise.allSettled(this.queues.values());
    const turn = this.mutate<sessionReorderMutation>(
      reorder,
      { meetingId: this.meetingId, itemIds },
      { updater: arrange, optimisticUpdater: arrange },
    );
    for (const id of itemIds) this.queues.set(id, turn);
    await turn;
  }
}
