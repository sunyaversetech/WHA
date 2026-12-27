import { create } from "zustand";

// Open/close state for the Ask WHA drawer, so any button on the site (the top
// bar, the home hero, the footer, the "Just say it" chips) can open it —
// optionally with a question to ask straight away.
type AskWhaStore = {
  open: boolean;
  /** A question to send as soon as the drawer opens; cleared once used. */
  pending: string | null;
  openAsk: (question?: string) => void;
  closeAsk: () => void;
  takePending: () => string | null;
};

export const useAskWha = create<AskWhaStore>((set, get) => ({
  open: false,
  pending: null,
  openAsk: (question) => set({ open: true, pending: question?.trim() || null }),
  closeAsk: () => set({ open: false }),
  takePending: () => {
    const q = get().pending;
    if (q) set({ pending: null });
    return q;
  },
}));
