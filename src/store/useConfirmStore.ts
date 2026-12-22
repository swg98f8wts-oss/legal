import { create } from "zustand";

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

interface ConfirmState {
  current: PendingConfirm | null;
  ask: (options: ConfirmOptions) => Promise<boolean>;
  close: (accepted: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  current: null,
  ask: (options) =>
    new Promise<boolean>((resolve) => {
      const prev = get().current;
      if (prev) prev.resolve(false);
      set({ current: { ...options, resolve } });
    }),
  close: (accepted) => {
    const curr = get().current;
    if (curr) curr.resolve(accepted);
    set({ current: null });
  },
}));

export function confirmDelete(title: string, description: string): Promise<boolean> {
  return useConfirmStore.getState().ask({
    title,
    description,
    confirmLabel: "Удалить",
    cancelLabel: "Отмена",
    danger: true,
  });
}
