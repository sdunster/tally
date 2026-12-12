import { tw } from "../../lib/tw";

/** A quiet button: an action beside content that matters more than it does. */
export const quietButton = tw`cursor-pointer rounded-lg px-3 py-1.5 text-ink-muted hover:bg-surface-raised hover:text-ink disabled:cursor-default disabled:opacity-50`;

export const outlineButton = tw`cursor-pointer rounded-lg border border-line px-3 py-1.5 text-ink hover:border-line-strong hover:bg-surface-raised disabled:cursor-default disabled:opacity-50`;

export const primaryButton = tw`cursor-pointer rounded-lg bg-navy px-4 py-2 font-semibold text-white hover:bg-navy-active disabled:cursor-default disabled:opacity-50 dark:text-neutral-900`;

export const field = tw`w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-menu focus:ring-2 focus:ring-menu/25 focus:outline-none`;

export const label = tw`flex flex-col gap-1 text-sm text-ink-muted`;
