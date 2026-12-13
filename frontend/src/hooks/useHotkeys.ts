import { useEffect } from "react";

export function useGlobalHotkeys(handlers: {
  onToggleCommandPalette: () => void;
  onNewIncident: () => void;
  onCloseOverlays: () => void;
}): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        handlers.onToggleCommandPalette();
        return;
      }

      if (event.key === "Escape") {
        handlers.onCloseOverlays();
        return;
      }

      if (!isEditable && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        handlers.onNewIncident();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlers]);
}
