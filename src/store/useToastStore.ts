import { create } from "zustand";

export interface ToastItem {
  id: string;
  message: string;
  tone: "neutral" | "danger";
}

interface ToastState {
  items: ToastItem[];
  push: (message: string, tone?: "neutral" | "danger") => void;
  dismiss: (id: string) => void;
}

let seq = 0;

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (message, tone = "neutral") => {
    const id = `toast-${++seq}`;
    set((s) => ({ items: [...s.items.slice(-2), { id, message, tone }] }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        set((s) => ({ items: s.items.filter((t) => t.id !== id) }));
      }, 3200);
    }
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export function toast(message: string, tone: "neutral" | "danger" = "neutral"): void {
  useToastStore.getState().push(message, tone);
}
