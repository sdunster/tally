import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { graphql, readInlineData } from "react-relay";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import LoadingIndicator from "../../components/LoadingIndicator";
import RelayErrorBoundary from "../../components/RelayErrorBoundary";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import Message from "../meetings/Message";
import { matches } from "../meetings/parties";
import { useMessage } from "../meetings/screen";
import { field, primaryButton, quietButton } from "../meetings/styles";
import { tw } from "../../lib/tw";
import NotFound from "../NotFound";
import SopBanner from "../photos/SopBanner";
import { useRefresh } from "../tasks/useRefresh";
import type { MapPage_pin$key } from "./__generated__/MapPage_pin.graphql";
import type { MapPage_share$key } from "./__generated__/MapPage_share.graphql";
import type { MapPageQuery } from "./__generated__/MapPageQuery.graphql";
import type { MapPageSharesQuery } from "./__generated__/MapPageSharesQuery.graphql";
import {
  ENDED_SHARE_COLOR,
  HERE_COLOR,
  layerColor,
  SHARE_COLOR,
  type Point,
} from "./geo";
import LayersDialog from "./LayersDialog";
import MapCanvas, {
  type MapCircle,
  type MapHandle,
  type MapMarker,
} from "./MapCanvas";
import PinDetails from "./PinDetails";
import PinEditor, { type Placement } from "./PinEditor";
import PinIcon from "./PinIcon";
import { pinTypeInfo } from "./pinTypes";
import ShareDetails from "./ShareDetails";
import { initials } from "./shareText";

const pinFragment = graphql`
  fragment MapPage_pin on MapPin @inline {
    id
    type
    title
    latitude
    longitude
    address
    layer {
      id
      name
    }
    ...PinDetails_pin
  }
`;

const shareFragment = graphql`
  fragment MapPage_share on LocationShare @inline {
    id
    name
    isMine
    latitude
    longitude
    accuracy
    active
    ...ShareDetails_share
  }
`;

const mapQuery = graphql`
  query MapPageQuery($unitId: ID!) {
    tallyLocation(id: $unitId) {
      mapLayers {
        id
        name
      }
      mapPins {
        ...MapPage_pin
      }
      locationShares {
        ...MapPage_share
      }
      sopNotes {
        place
        note {
          id
          title
          content
        }
      }
    }
  }
`;

/** Read more often than the rest: phones send where they are every 1 to 5 minutes. */
const sharesQuery = graphql`
  query MapPageSharesQuery($unitId: ID!) {
    tallyLocation(id: $unitId) {
      locationShares {
        ...MapPage_share
      }
    }
  }
`;

const SHARES_POLL_MS = 30_000;

// Markers for people are kept apart from pins by their IDs.
const SHARE_PREFIX = "share:";
const HERE_ID = "here";
const NEW_ID = "new";

const byName = (a: string, b: string) => {
  // The API's order, which layers get their colours by.
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x < y ? -1 : x > y ? 1 : 0;
};

/**
 * A unit's shared map, as in the app's Map: its pins, and members sharing where they are.
 * What is shown is in the URL (`layer`, `pin` for the one chosen, or `new`, with `edit` to
 * change it, and `share` for a person), so it can be linked to and reloaded.
 */
export default function MapPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <UnitMap key={unitId} unit={unit} />;
}

interface Shown {
  readonly layer?: string | null;
  readonly pin?: string;
  readonly edit?: boolean;
  readonly share?: string;
}

function UnitMap({ unit }: { unit: { id: string; name: string } }) {
  const unitId = unit.id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const [managing, setManaging] = useState(false);
  const [search, setSearch] = useState("");
  const [here, setHere] = useState<(Point & { accuracy: number }) | null>(null);
  const [locating, setLocating] = useState(false);
  const map = useRef<MapHandle>(null);

  const { tallyLocation } = useRetryableLazyLoadQuery<MapPageQuery>(
    mapQuery,
    { unitId },
    { fetchPolicy: "store-and-network" },
  );
  const changed = useRefresh<MapPageQuery>(mapQuery, { unitId });
  useRefresh<MapPageSharesQuery>(
    sharesQuery,
    { unitId },
    { pollMs: SHARES_POLL_MS },
  );

  const layers = [...tallyLocation.mapLayers].sort(
    (a, b) => byName(a.name, b.name) || (a.id < b.id ? -1 : 1),
  );
  // One deleted since shows every pin.
  const layer = layers.find((l) => l.id === params.get("layer")) ?? null;
  const pinId = params.get("pin");
  const shareId = params.get("share");
  const isNew = pinId === NEW_ID;
  const editing = isNew || (!!pinId && params.has("edit"));

  const allPins = tallyLocation.mapPins
    .map((p) => readInlineData<MapPage_pin$key>(pinFragment, p))
    .sort((a, b) => a.title.localeCompare(b.title));
  const pin = allPins.find((p) => p.id === pinId);
  const pins = allPins.filter((p) => !layer || p.layer?.id === layer.id);
  const shares = tallyLocation.locationShares.map((s) =>
    readInlineData<MapPage_share$key>(shareFragment, s),
  );
  const share = shares.find((s) => s.id === shareId);

  /** The page's address, on the same layer unless told another. */
  const showing = (next: Shown = {}) => {
    const query = new URLSearchParams();
    const layerId = next.layer === undefined ? layer?.id : next.layer;
    if (layerId) query.set("layer", layerId);
    if (next.pin) query.set("pin", next.pin);
    if (next.edit) query.set("edit", "1");
    if (next.share) query.set("share", next.share);
    return { search: query.toString() };
  };
  const go = (next: Shown = {}) => void navigate(showing(next));

  // What the open form has changed that shows on the map; dropped when it is another form.
  const formKey = editing ? pinId : null;
  const [placed, setPlaced] = useState<{
    key: string | null;
    values: Placement;
  }>({ key: null, values: {} });
  if (placed.key !== formKey)
    setPlaced({
      key: formKey,
      // A new pin goes on the layer being looked at.
      values: isNew && layer ? { layerId: layer.id } : {},
    });
  const placement = placed.key === formKey ? placed.values : {};
  const place = (change: Placement) =>
    setPlaced((now) => ({ ...now, values: { ...now.values, ...change } }));

  // Frame what is shown when it is another layer. MapCanvas does so to begin with.
  const layerId = layer?.id ?? null;
  const framed = useRef(layerId);
  const points = pins.map(({ latitude, longitude }) => ({
    latitude,
    longitude,
  }));
  useEffect(() => {
    if (framed.current === layerId) return;
    framed.current = layerId;
    if (!editing && points.length > 0) map.current?.fit(points);
  });

  const markers: MapMarker[] = [];
  for (const p of allPins) {
    const placing = editing && p.id === pinId;
    // The chosen one shows even when it isn't on the layer.
    if (layer && p.layer?.id !== layer.id && p.id !== pinId) continue;
    const change = placing ? placement : {};
    const type = change.type === undefined ? p.type : change.type;
    const on = change.layerId === undefined ? p.layer?.id : change.layerId;
    markers.push({
      id: p.id,
      title: p.title,
      latitude: change.at?.latitude ?? p.latitude,
      longitude: change.at?.longitude ?? p.longitude,
      color: layerColor(layers, on),
      icon: pinTypeInfo(type)?.icon,
      selected: p.id === pinId,
      placing,
    });
  }
  if (isNew && placement.at)
    markers.push({
      id: NEW_ID,
      title: "New pin",
      ...placement.at,
      color: layerColor(layers, placement.layerId),
      icon: pinTypeInfo(placement.type)?.icon,
      placing: true,
    });
  const circles: MapCircle[] = [];
  for (const s of shares) {
    const color = s.active ? SHARE_COLOR : ENDED_SHARE_COLOR;
    markers.push({
      id: SHARE_PREFIX + s.id,
      title: `${s.name}${s.isMine ? " (you)" : ""}, sharing their location`,
      latitude: s.latitude,
      longitude: s.longitude,
      color,
      label: initials(s.name),
      selected: s.id === shareId,
    });
    if (s.accuracy)
      circles.push({
        latitude: s.latitude,
        longitude: s.longitude,
        radius: s.accuracy,
        color,
      });
  }
  if (here) {
    markers.push({
      id: HERE_ID,
      title: "You are here",
      latitude: here.latitude,
      longitude: here.longitude,
      color: HERE_COLOR,
      label: "•",
    });
    circles.push({ ...here, radius: here.accuracy, color: HERE_COLOR });
  }

  // Asked of the browser only on a click, and never sent to Tally.
  const showMe = () => {
    if (!("geolocation" in navigator))
      return say("This browser can’t say where you are.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy } }) => {
        setLocating(false);
        setHere({ latitude, longitude, accuracy });
        map.current?.show({ latitude, longitude });
      },
      () => {
        setLocating(false);
        say("Couldn’t find where you are. Check that this site is allowed to.");
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const sop = tallyLocation.sopNotes.find((s) => s.place === "MAP")?.note;
  const focus = pin ?? share;
  const back = (
    <Link to={showing()} className="mb-3 inline-block text-navy underline">
      All pins and people
    </Link>
  );

  let panel: ReactNode;
  if (editing)
    panel = (
      <PinEditor
        key={pinId}
        pinId={isNew ? null : pinId}
        unitId={unitId}
        layers={layers}
        placement={placement}
        onPlacement={place}
        onUseCentre={() => map.current && place({ at: map.current.centre() })}
        onSaved={(id, text) => {
          say(text);
          changed();
          go({ pin: id });
        }}
        onCancel={() => go(isNew ? {} : { pin: pinId ?? undefined })}
      />
    );
  else if (pinId)
    panel = (
      <>
        {back}
        {pin ? (
          <PinDetails
            key={pin.id}
            pin={pin}
            unitId={unitId}
            color={layerColor(layers, pin.layer?.id)}
            editTo={showing({ pin: pin.id, edit: true })}
            onDeleted={() => {
              say("Pin deleted.");
              changed();
              go();
            }}
          />
        ) : (
          <p className="m-0">This pin has been deleted.</p>
        )}
      </>
    );
  else if (shareId)
    panel = (
      <>
        {back}
        {share ? (
          <ShareDetails share={share} />
        ) : (
          <p className="m-0">They’re no longer sharing their location.</p>
        )}
      </>
    );
  else {
    const found = pins.filter((p) =>
      matches(`${p.title} ${p.address}`, search),
    );
    panel = (
      <>
        {sop && (
          <SopBanner id={sop.id} title={sop.title} content={sop.content} />
        )}
        {shares.length > 0 && (
          <section className="mb-4">
            <h2 className="m-0 mb-1 text-sm font-normal text-ink-muted">
              Sharing their location
            </h2>
            <ul className="m-0 list-none p-0">
              {shares.map((s) => (
                <li key={s.id}>
                  <Link
                    to={showing({ share: s.id })}
                    onClick={() => map.current?.show(s)}
                    className={row}
                  >
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-full"
                      style={{
                        background: s.active ? SHARE_COLOR : ENDED_SHARE_COLOR,
                      }}
                    />
                    <span className="min-w-0 truncate">
                      {s.name}
                      {s.isMine && " (you)"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {pins.length === 0 ? (
          <Muted className="py-4 text-center">
            {layer ? "No pins on this layer yet." : "No pins yet."}
          </Muted>
        ) : (
          <>
            <input
              type="search"
              className={`${field} mb-2`}
              placeholder={`Search ${pins.length} ${pins.length === 1 ? "pin" : "pins"}`}
              aria-label="Search pins"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {found.length === 0 && <Muted>Nothing matches.</Muted>}
            <ul aria-label="Pins" className="m-0 list-none p-0">
              {found.map((p) => (
                <li key={p.id}>
                  <Link
                    to={showing({ pin: p.id })}
                    onClick={() => map.current?.show(p)}
                    className={row}
                  >
                    <PinIcon
                      type={p.type}
                      color={layerColor(layers, p.layer?.id)}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{p.title}</span>
                      {(p.address || p.layer) && (
                        <span className="block truncate text-sm text-ink-muted">
                          {p.address || p.layer?.name}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col md:h-[calc(100dvh-7rem)] md:min-h-120">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unit.name}
        </Link>
      </nav>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="m-0 mr-3 font-title text-3xl text-navy">Map</h1>
        <select
          aria-label="Layer shown"
          className={`${field} w-auto max-w-60`}
          value={layerId ?? ""}
          onChange={(e) =>
            go({
              layer: e.target.value || null,
              // A form being filled in stays open.
              ...(editing && { pin: pinId ?? undefined, edit: !isNew }),
            })
          }
        >
          <option value="">All pins</option>
          {layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={quietButton}
          onClick={() => setManaging(true)}
        >
          Manage layers
        </button>
        <button
          type="button"
          className={quietButton}
          onClick={() => map.current?.fit([...points, ...shares])}
        >
          Fit all
        </button>
        <button
          type="button"
          disabled={locating}
          className={quietButton}
          onClick={showMe}
        >
          {locating ? "Finding you…" : "Show me"}
        </button>
        {!editing && (
          <Link
            to={showing({ pin: NEW_ID })}
            className={`${primaryButton} ml-auto no-underline`}
          >
            New pin
          </Link>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
        <div className="h-[55dvh] shrink-0 overflow-hidden rounded-xl border border-line md:order-last md:h-auto md:min-w-0 md:flex-1 md:shrink">
          <MapCanvas
            ref={map}
            initial={focus ? [focus] : [...points, ...shares]}
            markers={markers}
            circles={circles}
            onPlace={editing ? (at) => place({ at }) : null}
            onMarkerClick={(id) => {
              if (id === HERE_ID) return;
              go(
                id.startsWith(SHARE_PREFIX)
                  ? { share: id.slice(SHARE_PREFIX.length) }
                  : { pin: id },
              );
            }}
          />
        </div>
        <div className="min-w-0 md:w-88 md:shrink-0 md:overflow-y-auto md:pr-1">
          {/* Its own, so that the map stays while a form loads. */}
          <RelayErrorBoundary resetKey={`${pinId} ${editing}`} canRetry>
            <Suspense fallback={<LoadingIndicator />}>{panel}</Suspense>
          </RelayErrorBoundary>
        </div>
      </div>
      {managing && (
        <LayersDialog
          unitId={unitId}
          layers={layers}
          onChanged={changed}
          onClose={() => setManaging(false)}
        />
      )}
      <Message text={message} />
    </div>
  );
}

const row = tw`flex items-center gap-3 rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-raised`;
