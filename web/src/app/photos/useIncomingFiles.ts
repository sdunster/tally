import { useEffect, useEffectEvent, useState } from "react";

const hasFiles = (data: DataTransfer | null) =>
  !!data && [...data.types].includes("Files");

const dialogOpen = () => document.querySelector("dialog[open]") !== null;

/**
 * Files dropped anywhere on the page, or pasted into it, go to `onFiles`, except while a
 * dialog is open. Returns whether some are being dragged over the page.
 */
export function useIncomingFiles(
  onFiles: (files: readonly File[]) => void,
): boolean {
  const [dragging, setDragging] = useState(false);
  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    // Dragging a picture out of the page offers it as a file too.
    let fromPage = false;
    const onDragStart = () => {
      fromPage = true;
    };
    const onDragEnd = () => {
      fromPage = false;
    };
    const onDragOver = (e: DragEvent) => {
      if (fromPage || !hasFiles(e.dataTransfer)) return;
      // Always, or the browser would leave Tally to open what is dropped.
      e.preventDefault();
      const welcome = !dialogOpen();
      e.dataTransfer!.dropEffect = welcome ? "copy" : "none";
      setDragging(welcome);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      setDragging(false);
      if (fromPage || !hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (!dialogOpen()) receive([...e.dataTransfer!.files]);
    };
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length > 0 && !dialogOpen()) receive(files);
    };
    window.addEventListener("dragstart", onDragStart);
    window.addEventListener("dragend", onDragEnd);
    window.addEventListener("dragenter", onDragOver);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("dragend", onDragEnd);
      window.removeEventListener("dragenter", onDragOver);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  return dragging;
}
