import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

function hasTauriInternals(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useChatDrop(onDropPaths: (paths: string[]) => void) {
  const [isDragging, setIsDragging] = useState(false);
  const cbRef = useRef(onDropPaths);
  cbRef.current = onDropPaths;

  useEffect(() => {
    if (!hasTauriInternals()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active) return;
        const t = event.payload.type;
        if (t === "enter" || t === "over") {
          setIsDragging(true);
        } else if (t === "leave") {
          setIsDragging(false);
        } else if (t === "drop") {
          setIsDragging(false);
          const paths = event.payload.paths ?? [];
          if (paths.length > 0) cbRef.current(paths);
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  return { isDragging, setIsDragging };
}
