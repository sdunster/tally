import { useRef, type ReactNode } from "react";

/** A button that picks a file from this computer. */
export default function FileButton({
  accept,
  disabled,
  className,
  onPick,
  children,
}: {
  accept: string;
  disabled?: boolean;
  className: string;
  onPick: (file: File) => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={className}
        onClick={() => input.current?.click()}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So that picking the same file again counts.
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </>
  );
}
