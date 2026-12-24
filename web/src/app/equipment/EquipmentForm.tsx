import { useState, type FormEvent, type ReactNode } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { mutate } from "../../lib/mutate";
import { errorText, isConflict } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import type { Status } from "../meetings/equipmentStatus";
import { field, label, outlineButton, primaryButton } from "../meetings/styles";
import { nowSeconds } from "../meetings/time";
import {
  changedIds,
  linkItems,
  type LinkItem,
  type PhotoItem,
} from "../tasks/attachments";
import TaskLinks from "../tasks/TaskLinks";
import TaskPhotos from "../tasks/TaskPhotos";
import type { EquipmentForm_equipment$key } from "./__generated__/EquipmentForm_equipment.graphql";
import type { EquipmentFormCreateMutation } from "./__generated__/EquipmentFormCreateMutation.graphql";
import type { EquipmentFormUpdateMutation } from "./__generated__/EquipmentFormUpdateMutation.graphql";
import type { Fault } from "./fixTask";
import { TYPES, typeLabel, type Type } from "./kinds";
import { listEquipment, markChanged } from "./listing";
import StatusChoice from "./StatusChoice";

const NO_IDS: readonly string[] = [];

/**
 * The form for new equipment (no `equipment`), or to change some. Only new equipment has
 * its status here: after that it changes through the log, so each change has a reason.
 */
export default function EquipmentForm({
  equipment: equipmentKey,
  unitId,
  cancelTo,
  onSaved,
  onReload,
}: {
  equipment: EquipmentForm_equipment$key | null;
  unitId: string;
  cancelTo: string;
  /** With the log's first entry, for new equipment. */
  onSaved: (id: string, entry: Fault | null) => void;
  /** Read the equipment again and start over from that. */
  onReload?: () => void;
}) {
  const latest = useFragment(
    // Some are read by linkItems and TaskPhotos.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment EquipmentForm_equipment on Equipment {
        id
        version
        type
        name
        description
        photos {
          id
          thumbUrl: url(variant: THUMB)
          fullUrl: url(variant: FULL)
        }
        noteIds
        notes {
          id
          title
        }
        documentIds
        documents {
          id
          title
          kind
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    equipmentKey,
  );
  // As it was when the form was filled in, so that saving can't undo a later change that
  // was never shown here.
  const [saved] = useState(latest);
  const environment = useRelayEnvironment();
  const viewer = useViewer();

  const [name, setName] = useState(saved?.name ?? "");
  const [type, setType] = useState<string>(saved?.type ?? "");
  const [description, setDescription] = useState(saved?.description ?? "");
  const [status, setStatus] = useState<Status>("IN_SERVICE");
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<readonly PhotoItem[]>(
    () => saved?.photos.map((p) => ({ ...p, key: p.id })) ?? [],
  );
  const [links, setLinks] = useState<readonly LinkItem[]>(() =>
    saved ? linkItems(saved) : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const waiting = photos.some((p) => !p.id && !p.error)
    ? "Photos are still uploading."
    : photos.some((p) => p.error)
      ? "Some photos didn’t upload. Try them again or remove them."
      : null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || waiting) return;
    if (!name.trim()) return setProblem("Give it a name.");
    setBusy(true);
    setProblem(null);
    setConflict(false);
    const idsOf = (key: LinkItem["field"]) =>
      links.filter((l) => l.field === key).map((l) => l.id);
    const input = {
      name: name.trim(),
      description: description.trim(),
      // Left out where nothing was changed.
      photoAssetIds: changedIds(
        photos.flatMap((p) => p.id ?? []),
        // Photos that can't be read are left out of `photos`, and so of the form.
        saved?.photos.map((p) => p.id) ?? NO_IDS,
      ),
      noteIds: changedIds(idsOf("noteIds"), saved?.noteIds ?? NO_IDS),
      documentIds: changedIds(
        idsOf("documentIds"),
        saved?.documentIds ?? NO_IDS,
      ),
    };
    try {
      if (saved) {
        await mutate<EquipmentFormUpdateMutation>(
          environment,
          graphql`
            mutation EquipmentFormUpdateMutation(
              $id: ID!
              $expectedVersion: Int!
              $type: EquipmentType
              $name: String
              $description: String
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              updateEquipment(
                id: $id
                expectedVersion: $expectedVersion
                type: $type
                name: $name
                description: $description
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...EquipmentPage_equipment
              }
            }
          `,
          {
            id: saved.id,
            expectedVersion: saved.version,
            // Unchanged, it may be one that this page doesn't know.
            type: type === saved.type ? undefined : (type as Type),
            ...input,
          },
          { updater: markChanged },
        );
        onSaved(saved.id, null);
      } else {
        const entry = { status, comment: comment.trim() };
        const { createEquipment } = await mutate<EquipmentFormCreateMutation>(
          environment,
          graphql`
            mutation EquipmentFormCreateMutation(
              $unitId: ID!
              $type: EquipmentType!
              $name: String!
              $description: String
              $status: EquipmentStatus!
              $comment: String
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              createEquipment(
                locationId: $unitId
                type: $type
                name: $name
                description: $description
                status: $status
                comment: $comment
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                id
                # Read by the page this goes to.
                # eslint-disable-next-line relay/unused-fields
                locationId
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...EquipmentPage_equipment
              }
            }
          `,
          { unitId, type: type as Type, ...entry, ...input },
          {
            updater: (store) =>
              listEquipment(
                store,
                unitId,
                store.getRootField("createEquipment"),
              ),
          },
        );
        onSaved(createEquipment.id, {
          ...entry,
          by: viewer.name,
          at: nowSeconds(),
        });
      }
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <label className={label}>
        Name
        <input
          required
          className={`${field} text-lg`}
          placeholder="e.g. KMA56"
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className={label}>
        Type
        <select
          required
          className={cn(field, "w-auto self-start")}
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {!saved && <option value="">Choose…</option>}
          {saved && !TYPES.some((t) => t.value === saved.type) && (
            <option value={saved.type}>{typeLabel(saved.type)}</option>
          )}
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Description
        <textarea
          rows={4}
          className={field}
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {!saved && (
        <>
          <StatusChoice legend="Status" value={status} onChange={setStatus} />
          <label className={label}>
            Comment (optional, kept in its log)
            <input
              className={field}
              value={comment}
              maxLength={1000}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
        </>
      )}
      <Section title="Photos">
        <TaskPhotos unitId={unitId} photos={photos} onChange={setPhotos} />
      </Section>
      <Section title="Notes and documents">
        <TaskLinks unitId={unitId} links={links} onChange={setLinks} />
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-4">
        {(problem ?? waiting) && (
          <p
            role={problem ? "alert" : "status"}
            className="m-0 basis-full text-red-700 dark:text-red-400"
          >
            {problem ?? waiting}
          </p>
        )}
        {conflict && onReload && (
          <button type="button" className={outlineButton} onClick={onReload}>
            Discard mine and show the latest
          </button>
        )}
        <Link to={cancelTo} className="text-ink-muted hover:text-ink">
          Cancel
        </Link>
        <button
          type="submit"
          disabled={busy || !!waiting}
          className={primaryButton}
        >
          {busy ? "Saving…" : saved ? "Save" : "Add equipment"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="m-0 mb-1 text-sm font-normal text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}
