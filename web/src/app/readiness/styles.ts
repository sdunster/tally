import { inputBase } from "../../components/ui/inputStyles";
import { tw } from "../../lib/tw";

// As tall as the text field and button beside it.
export const selectClass = `${inputBase} ${tw`h-[30px] text-sm text-ink`}`;
export const cardClass = tw`rounded-2xl border border-black/10 bg-surface-panel p-5 shadow-sm dark:border-white/10`;
