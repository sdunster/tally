/** What a pin can mark, with its icon as a path in a 24 × 24 box. */
export const PIN_TYPES = [
  {
    value: "ACCESS",
    label: "Access",
    icon: "M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm2.5 0h5V7a2.5 2.5 0 0 0-5 0z",
  },
  {
    value: "ENTRY",
    label: "Entry",
    icon: "M11 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-8v-3h7V6h-7zM2 10.5h7V6.5l6 5.5-6 5.5v-4H2z",
  },
  {
    value: "FLOOD",
    label: "Flood",
    icon: "M12 2c4 5 7 8.5 7 12.5a7 7 0 0 1-14 0C5 10.5 8 7 12 2z",
  },
  {
    value: "HAZARD",
    label: "Hazard",
    icon: "M12 2.5 1 21.5h22zM10.8 9.5h2.4v6h-2.4zm0 7.3h2.4v2.2h-2.4z",
  },
] as const;

export type PinType = (typeof PIN_TYPES)[number]["value"];

/** A plain pin: also the shape of its marker. */
export const PLAIN_ICON =
  "M12 1.5a8 8 0 0 0-8 8c0 5.5 8 13 8 13s8-7.5 8-13a8 8 0 0 0-8-8zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z";

const FLAG_ICON = "M5 2h2v2h13l-3 5 3 5H7v8H5z";

/** Null for a plain pin; a type newer than this page gets a flag. */
export function pinTypeInfo(
  type: string | null | undefined,
): { readonly label: string; readonly icon: string } | null {
  if (!type) return null;
  const known = PIN_TYPES.find((t) => t.value === type);
  return known ?? { label: "Other", icon: FLAG_ICON };
}
