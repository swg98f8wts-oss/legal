import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { AppErrorKind, AppErrorPayload } from "@/types/legal";

export class IpcError extends Error {
  readonly kind: AppErrorKind;

  constructor(kind: AppErrorKind, message: string) {
    super(message);
    this.name = "IpcError";
    this.kind = kind;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function normalizeError(err: unknown): IpcError {
  if (err instanceof IpcError) {
    return err;
  }
  if (typeof err === "object" && err !== null && "kind" in err && "message" in err) {
    const payload = err as AppErrorPayload;
    return new IpcError(payload.kind, String(payload.message));
  }
  if (err instanceof Error) {
    return new IpcError("Internal", err.message);
  }
  return new IpcError("Internal", String(err));
}

export async function invokeCommand<T>(
  cmd: string,
  args?: Record<string, unknown>,
  browserFallback?: () => T,
): Promise<T> {
  if (!isTauriRuntime()) {
    if (browserFallback) {
      return browserFallback();
    }
    throw new IpcError("Internal", `Команда "${cmd}" доступна только в настольном приложении Legal.`);
  }
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw normalizeError(err);
  }
}

export async function listenEvent<T>(
  eventName: string,
  handler: (payload: T) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<T>(eventName, (event) => handler(event.payload));
}
