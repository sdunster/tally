import { useState, type FormEvent } from "react";
import { graphql, useMutation } from "react-relay";
import { Link, useNavigate, useParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import Dialog from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import NotFound from "../NotFound";
import type { MeetingsPageCreateMutation } from "./__generated__/MeetingsPageCreateMutation.graphql";
import type {
  MeetingsPageQuery,
  MeetingsPageQuery$data,
} from "./__generated__/MeetingsPageQuery.graphql";
import { field, label, outlineButton, primaryButton } from "./styles";
import {
  dateToDay,
  dayToDate,
  fromInput,
  nextHour,
  nowSeconds,
  toInput,
  whenText,
} from "./time";

/** A unit's meetings, to open one and present it. */
export default function MeetingsPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <Meetings unitId={unitId} unitName={unit.name} />;
}

type Meeting = MeetingsPageQuery$data["tallyLocation"]["past"][number];

function Meetings({ unitId, unitName }: { unitId: string; unitName: string }) {
  // From the start of today, so tonight's meeting isn't past once its time comes.
  const [today] = useState(() => nowSeconds(dayToDate(dateToDay(new Date()))));
  const [creating, setCreating] = useState(false);
  const { tallyLocation } = useRetryableLazyLoadQuery<MeetingsPageQuery>(
    graphql`
      query MeetingsPageQuery($unitId: ID!, $today: Int!) {
        tallyLocation(id: $unitId) {
          upcoming: meetings(startsAfter: $today) {
            id
            title
            startsAt
            status
            items {
              id
            }
          }
          past: meetings(startsBefore: $today, newestFirst: true, limit: 20) {
            id
            title
            startsAt
            status
            items {
              id
            }
          }
        }
      }
    `,
    { unitId, today },
    { fetchPolicy: "store-and-network" },
  );
  // One that ran past midnight is still the one to open.
  const running = tallyLocation.past.filter((m) => m.status === "IN_PROGRESS");
  const upcoming = [...running, ...tallyLocation.upcoming];
  const past = tallyLocation.past.filter((m) => m.status !== "IN_PROGRESS");

  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unitName}
        </Link>
      </nav>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Meetings</h1>
        <button
          type="button"
          className={`${primaryButton} ml-auto`}
          onClick={() => setCreating(true)}
        >
          New meeting
        </button>
      </div>
      <Muted className="mt-1 mb-6">
        Open a meeting to present the agenda, take notes and make changes as you
        go.
      </Muted>
      {upcoming.length === 0 && (
        <Muted className="py-6">No meetings are planned.</Muted>
      )}
      <List unitId={unitId} meetings={upcoming} />
      {past.length > 0 && (
        <>
          <h2 className="mt-8 mb-2 text-xl font-semibold">Past</h2>
          <List unitId={unitId} meetings={past} />
        </>
      )}
      {creating && (
        <NewMeeting unitId={unitId} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}

function List({
  unitId,
  meetings,
}: {
  unitId: string;
  meetings: readonly Meeting[];
}) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {meetings.map((m) => (
        <li
          key={m.id}
          className="flex items-center gap-2 border-b border-line-faint last:border-b-0"
        >
          <Link
            to={`/app/u/${unitId}/meetings/${m.id}`}
            className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 rounded-lg px-3 py-3 text-ink no-underline hover:bg-surface-raised"
          >
            <span className="text-lg font-semibold">{m.title}</span>
            {m.status === "IN_PROGRESS" && (
              <span className="font-semibold text-accent-dark dark:text-accent-light">
                In progress
              </span>
            )}
            <span className="ml-auto text-ink-muted">
              {whenText(m.startsAt)}, {m.items.length}{" "}
              {m.items.length === 1 ? "topic" : "topics"}
            </span>
          </Link>
          <Link
            to={`/app/u/${unitId}/meetings/${m.id}/agenda`}
            aria-label={`Open ${m.title} as an agenda`}
            className={`${outlineButton} shrink-0 no-underline`}
          >
            Agenda
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NewMeeting({
  unitId,
  onClose,
}: {
  unitId: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("Unit meeting");
  const [start, setStart] = useState(() => toInput(nextHour()));
  const [problem, setProblem] = useState<string | null>(null);
  const [commit, busy] = useMutation<MeetingsPageCreateMutation>(graphql`
    mutation MeetingsPageCreateMutation(
      $unitId: ID!
      $title: String!
      $startsAt: Int!
    ) {
      createMeeting(locationId: $unitId, title: $title, startsAt: $startsAt) {
        id
      }
    }
  `);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const startsAt = fromInput(start);
    if (!title.trim() || startsAt === null)
      return setProblem("Give the meeting a title and a time.");
    setProblem(null);
    commit({
      variables: { unitId, title: title.trim(), startsAt },
      onCompleted: ({ createMeeting }) =>
        void navigate(`/app/u/${unitId}/meetings/${createMeeting.id}`),
      onError: (error) => setProblem(error.message),
    });
  };

  return (
    <Dialog title="New meeting" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <label className={label}>
          Title
          <input
            autoFocus
            className={field}
            value={title}
            maxLength={200}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={label}>
          Starts
          <input
            type="datetime-local"
            className={field}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        {problem && (
          <p role="alert" className="m-0 text-red-700 dark:text-red-400">
            {problem}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className={`${primaryButton} self-end`}
        >
          Create and open
        </button>
      </form>
    </Dialog>
  );
}
