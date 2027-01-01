import { graphql, useFragment } from "react-relay";

import MediaImage from "../../components/MediaImage";
import { resolveApiUrl } from "../../lib/api";
import type { MediaList_media$key } from "./__generated__/MediaList_media.graphql";

/** A step's or a problem's photos and videos. */
export default function MediaList({ media }: { media: MediaList_media$key }) {
  const items = useFragment(
    graphql`
      fragment MediaList_media on ReadinessMedia @relay(plural: true) {
        id
        fileName
        thumbUrl: imageUrl(variant: DISPLAY)
        fullUrl: imageUrl(variant: FULL)
        videoUrl
      }
    `,
    media,
  );
  if (items.length === 0) return null;
  return (
    <ul className="m-0 mt-3 flex list-none flex-wrap gap-3 p-0">
      {items.map((m) => {
        const name = m.fileName ?? (m.videoUrl ? "Video" : "Photo");
        return (
          <li key={m.id}>
            {m.videoUrl && <Video url={m.videoUrl} name={name} />}
            {m.thumbUrl && m.fullUrl && (
              <a
                href={resolveApiUrl(m.fullUrl)}
                target="_blank"
                rel="noreferrer"
              >
                <MediaImage
                  src={m.thumbUrl}
                  alt={name}
                  className="h-48 w-auto rounded-lg bg-black/5"
                />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Some phones film in a format some browsers can't play, so it can be saved too. */
function Video({ url, name }: { url: string; name: string }) {
  const src = resolveApiUrl(url);
  return (
    <div>
      <video
        src={src}
        controls
        playsInline
        preload="metadata"
        aria-label={name}
        className="h-48 max-w-full rounded-lg bg-black"
      />
      <a href={src} download className="text-sm text-navy underline">
        Download video
      </a>
    </div>
  );
}
