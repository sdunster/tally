import { cn } from "../../lib/tw";
import { pinTypeInfo, PLAIN_ICON } from "./pinTypes";

/** What a pin of this type looks like on the map, beside its name. */
export default function PinIcon({
  type,
  color,
  className,
}: {
  type: string | null | undefined;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill={color ?? "currentColor"}
      className={cn("size-5 shrink-0", className)}
    >
      <path fillRule="evenodd" d={pinTypeInfo(type)?.icon ?? PLAIN_ICON} />
    </svg>
  );
}
