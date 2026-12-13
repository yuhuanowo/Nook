"use client";

import { create } from "zustand";

/** Which saved note / pack / quiz is open (one viewer for the whole page: the thread, the folder). */
export const useStudyDoc = create<{ id: string | null; open: (id: string) => void; close: () => void }>((set) => ({
  id: null,
  open: (id) => set({ id }),
  close: () => set({ id: null }),
}));
