import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, type To } from "react-router";

import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import { outlineButton, primaryButton } from "../meetings/styles";
import { whenText } from "../meetings/time";
import { linkItems } from "../tasks/attachments";
import DeleteButton from "../tasks/DeleteButton";
import { LinkRows } from "../tasks/TaskLinks";
import { PhotoStrip } from "../tasks/TaskPhotos";
import type { PinDetails_pin$key } from "./__generated__/PinDetails_pin.graphql";
import type { PinDetailsDeleteMutation } from "./__generated__/PinDetailsDeleteMutation.graphql";
import { directionsUrl, positionText } from "./geo";
import { unlistFromMap } from "./listing";
import PinIcon from "./PinIcon";
import { pinTypeInfo } from "./pinTypes";

/** The chosen pin: what is there, how to get to it, and ways to change it. */
export default function PinDetails({
  pin: pinKey,
  unitId,
  color,
  editTo,
  onDeleted,
}: {
  pin: PinDetails_pin$key;
  unitId: string;
  color: string;
  editTo: To;
  onDeleted: () => void;
}) {
  const pin = useFragment(
    // Some are read by linkItems, PhotoStrip and directionsUrl.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment PinDetails_pin on MapPin {
        id
        type
        title
        latitude
        longitude
        address
        note
        layer {
          name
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
        createdBy
        createdAt
        updatedBy
        updatedAt
      }
    `,
    /* eslint-enable relay/unused-fields */
    pinKey,
  );
  const environment = useRelayEnvironment();
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<PinDetailsDeleteMutation>(
        environment,
        graphql`
          mutation PinDetailsDeleteMutation($id: ID!) {
            deleteMapPin(id: $id)
          }
        `,
        { id: pin.id },
        {
          updater: (store) => unlistFromMap(store, unitId, "mapPins", pin.id),
        },
      );
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const facts = [pinTypeInfo(pin.type)?.label, pin.layer?.name].filter(Boolean);
  const history = new URLSearchParams({
    entity: pin.id,
    label: pin.title,
    etype: "map_pin",
  });
  return (
    <article className="flex flex-col gap-4">
      <header className="flex gap-2">
        <PinIcon type={pin.type} color={color} className="mt-0.5 size-6" />
        <div className="min-w-0">
          <h2 className="m-0 text-xl font-semibold wrap-break-word">
            {pin.title}
          </h2>
          {facts.length > 0 && (
            <p className="m-0 text-ink-muted">{facts.join(" · ")}</p>
          )}
        </div>
      </header>
      {pin.address && (
        <p className="m-0 wrap-break-word whitespace-pre-wrap">{pin.address}</p>
      )}
      {pin.note && (
        <p className="m-0 wrap-break-word whitespace-pre-wrap">{pin.note}</p>
      )}
      <PhotoStrip photos={pin.photos.map((p) => ({ ...p, key: p.id }))} />
      <LinkRows links={linkItems(pin)} />
      <div className="flex flex-wrap gap-2">
        <Link to={editTo} className={`${primaryButton} no-underline`}>
          Edit
        </Link>
        <a
          href={directionsUrl(pin)}
          target="_blank"
          rel="noopener"
          className={`${outlineButton} flex items-center no-underline`}
        >
          Directions
        </a>
      </div>
      <footer className="flex flex-col gap-1 border-t border-line-faint pt-3 text-sm text-ink-muted">
        <span>{positionText(pin)}</span>
        <span>
          Added {pin.createdBy && `by ${pin.createdBy}, `}
          {whenText(pin.createdAt)}
        </span>
        {pin.updatedAt > pin.createdAt && (
          <span>
            Changed {pin.updatedBy && `by ${pin.updatedBy}, `}
            {whenText(pin.updatedAt)}
          </span>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            to={`/app/u/${unitId}/audit?${history}`}
            className="text-navy underline"
          >
            History
          </Link>
          <div className="ml-auto text-base">
            <DeleteButton
              name={pin.title}
              question="It goes for everyone at the unit."
              onDelete={remove}
            />
          </div>
        </div>
      </footer>
      {problem && (
        <p role="alert" className="m-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </article>
  );
}
