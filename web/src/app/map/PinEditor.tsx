import { useState, type FormEvent, type ReactNode } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText, isConflict } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import {
  field,
  label,
  outlineButton,
  primaryButton,
  quietButton,
} from "../meetings/styles";
import type { Named } from "../NamesDialog";
import {
  changedIds,
  linkItems,
  type LinkItem,
  type PhotoItem,
} from "../tasks/attachments";
import TaskLinks from "../tasks/TaskLinks";
import TaskPhotos from "../tasks/TaskPhotos";
import type { PinEditor_pin$key } from "./__generated__/PinEditor_pin.graphql";
import type { PinEditorCreateMutation } from "./__generated__/PinEditorCreateMutation.graphql";
import type { PinEditorQuery } from "./__generated__/PinEditorQuery.graphql";
import type { PinEditorUpdateMutation } from "./__generated__/PinEditorUpdateMutation.graphql";
import { positionText, type Point } from "./geo";
import { listOnMap } from "./listing";
import PinIcon from "./PinIcon";
import { PIN_TYPES, type PinType } from "./pinTypes";

const NO_IDS: readonly string[] = [];

/** What has been changed on the form that also shows on the map, which the page draws. */
export interface Placement {
  readonly at?: Point;
  readonly type?: PinType | null;
  readonly layerId?: string | null;
}

interface Props {
  unitId: string;
  layers: readonly Named[];
  placement: Placement;
  onPlacement: (change: Placement) => void;
  /** Put the pin in the middle of the map, for whoever can't click on it. */
  onUseCentre: () => void;
  onSaved: (id: string, message: string) => void;
  onCancel: () => void;
}

/** The form to change a pin, read afresh, or for a new one when there is no `pinId`. */
export default function PinEditor({
  pinId,
  ...props
}: Props & { pinId: string | null }) {
  return pinId ? (
    <Existing pinId={pinId} {...props} />
  ) : (
    <PinForm pin={null} {...props} />
  );
}

function Existing({ pinId, ...props }: Props & { pinId: string }) {
  const [reads, setReads] = useState(0);
  const { mapPin } = useRetryableLazyLoadQuery<PinEditorQuery>(
    graphql`
      query PinEditorQuery($id: ID!) {
        mapPin(id: $id) {
          ...PinEditor_pin
        }
      }
    `,
    { id: pinId },
    { fetchPolicy: "network-only", fetchKey: reads },
  );
  if (!mapPin) return <p className="m-0">This pin has been deleted.</p>;
  return (
    <PinForm
      key={reads}
      pin={mapPin}
      onReload={() => {
        props.onPlacement({
          at: undefined,
          type: undefined,
          layerId: undefined,
        });
        setReads((n) => n + 1);
      }}
      {...props}
    />
  );
}

function PinForm({
  pin: pinKey,
  unitId,
  layers,
  placement,
  onPlacement,
  onUseCentre,
  onSaved,
  onCancel,
  onReload,
}: Props & {
  pin: PinEditor_pin$key | null;
  /** Read the pin again and start over from that. */
  onReload?: () => void;
}) {
  const latest = useFragment(
    // Some are read by linkItems, positionText and TaskPhotos.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment PinEditor_pin on MapPin {
        id
        version
        type
        title
        latitude
        longitude
        address
        note
        layer {
          id
        }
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
    pinKey,
  );
  // As it was when the form was filled in. The map behind this is read again meanwhile, and
  // saving over a version that was never shown here would undo someone's change.
  const [pin] = useState(latest);
  const environment = useRelayEnvironment();

  const [title, setTitle] = useState(pin?.title ?? "");
  const [address, setAddress] = useState(pin?.address ?? "");
  const [note, setNote] = useState(pin?.note ?? "");
  const [photos, setPhotos] = useState<readonly PhotoItem[]>(
    () => pin?.photos.map((p) => ({ ...p, key: p.id })) ?? [],
  );
  const [links, setLinks] = useState<readonly LinkItem[]>(() =>
    pin ? linkItems(pin) : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const at: Point | null = placement.at ?? pin ?? null;
  const type = placement.type === undefined ? pin?.type : placement.type;
  const layerId =
    placement.layerId === undefined ? pin?.layer?.id : placement.layerId;

  const waiting = photos.some((p) => !p.id && !p.error)
    ? "Photos are still uploading."
    : photos.some((p) => p.error)
      ? "Some photos didn’t upload. Try them again or remove them."
      : null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || waiting) return;
    if (!title.trim()) return setProblem("Give the pin a title.");
    if (!at) return setProblem("Click the map to say where it is.");
    setBusy(true);
    setProblem(null);
    setConflict(false);
    const idsOf = (name: LinkItem["field"]) =>
      links.filter((l) => l.field === name).map((l) => l.id);
    const input = {
      title: title.trim(),
      latitude: at.latitude,
      longitude: at.longitude,
      address: address.trim(),
      note,
      // Always given: null clears each of these. A type newer than this page goes back
      // as it came.
      type: (type ?? null) as PinType | null,
      layerId: layers.some((l) => l.id === layerId) ? layerId : null,
      // Left out where nothing was changed.
      photoAssetIds: changedIds(
        photos.flatMap((p) => p.id ?? []),
        // Photos that can't be read are left out of `photos`, and so of the form.
        pin?.photos.map((p) => p.id) ?? NO_IDS,
      ),
      noteIds: changedIds(idsOf("noteIds"), pin?.noteIds ?? NO_IDS),
      documentIds: changedIds(idsOf("documentIds"), pin?.documentIds ?? NO_IDS),
    };
    try {
      if (pin) {
        await mutate<PinEditorUpdateMutation>(
          environment,
          graphql`
            mutation PinEditorUpdateMutation(
              $id: ID!
              $expectedVersion: Int!
              $title: String
              $latitude: Float
              $longitude: Float
              $address: String
              $note: String
              $type: MapPinType
              $layerId: ID
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              updateMapPin(
                id: $id
                expectedVersion: $expectedVersion
                title: $title
                latitude: $latitude
                longitude: $longitude
                address: $address
                note: $note
                type: $type
                layerId: $layerId
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...MapPage_pin
              }
            }
          `,
          { id: pin.id, expectedVersion: pin.version, ...input },
        );
        onSaved(pin.id, "Pin saved.");
      } else {
        const { createMapPin } = await mutate<PinEditorCreateMutation>(
          environment,
          graphql`
            mutation PinEditorCreateMutation(
              $unitId: ID!
              $title: String!
              $latitude: Float!
              $longitude: Float!
              $address: String
              $note: String
              $type: MapPinType
              $layerId: ID
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              createMapPin(
                locationId: $unitId
                title: $title
                latitude: $latitude
                longitude: $longitude
                address: $address
                note: $note
                type: $type
                layerId: $layerId
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                id
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...MapPage_pin
              }
            }
          `,
          { unitId, ...input },
          {
            updater: (store) =>
              listOnMap(
                store,
                unitId,
                "mapPins",
                store.getRootField("createMapPin"),
              ),
          },
        );
        onSaved(createMapPin.id, "Pin added.");
      }
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <h2 className="m-0 text-xl font-semibold">
        {pin ? "Edit pin" : "New pin"}
      </h2>
      <Section title="Where">
        <p className="m-0" role="status">
          {at
            ? `${positionText(at)}. Drag the pin or click the map to move it.`
            : "Click the map to place the pin."}
        </p>
        <button
          type="button"
          className={`${outlineButton} mt-2`}
          onClick={onUseCentre}
        >
          Use the middle of the map
        </button>
      </Section>
      <label className={label}>
        Title
        <input
          required
          className={`${field} text-lg`}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className={label}>
        Address (optional)
        <textarea
          rows={2}
          className={field}
          value={address}
          maxLength={500}
          onChange={(e) => setAddress(e.target.value)}
        />
      </label>
      <label className={label}>
        About this place
        <textarea
          rows={5}
          className={field}
          value={note}
          maxLength={20_000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1 p-0 text-sm text-ink-muted">Type</legend>
        <div className="flex flex-wrap gap-2">
          {[{ value: null, label: "Plain" }, ...PIN_TYPES].map((t) => (
            <label
              key={t.value ?? ""}
              className={cn(
                outlineButton,
                "flex items-center gap-1.5 has-focus-visible:ring-2 has-focus-visible:ring-menu",
                t.value === (type ?? null) &&
                  "border-navy bg-surface-sunken font-semibold",
              )}
            >
              <input
                type="radio"
                name="pin-type"
                className="sr-only"
                checked={t.value === (type ?? null)}
                onChange={() => onPlacement({ type: t.value })}
              />
              <PinIcon type={t.value} />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      {layers.length > 0 && (
        <label className={label}>
          Layer
          <select
            className={field}
            value={layerId ?? ""}
            onChange={(e) => onPlacement({ layerId: e.target.value || null })}
          >
            <option value="">None</option>
            {layers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Section title="Photos">
        <TaskPhotos unitId={unitId} photos={photos} onChange={setPhotos} />
      </Section>
      <Section title="Notes and documents">
        <TaskLinks unitId={unitId} links={links} onChange={setLinks} />
      </Section>
      <div className="flex flex-wrap items-center justify-end gap-3">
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
        <button type="button" className={quietButton} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || !!waiting}
          className={primaryButton}
        >
          {busy ? "Saving…" : pin ? "Save" : "Add pin"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="m-0 mb-1 text-sm font-normal text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}
