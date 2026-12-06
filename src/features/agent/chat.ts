"use client";

import { create } from "zustand";
import type { AgentEvent } from "@/lib/agent/protocol";
import { runAction } from "./actions";
import { gatherContext } from "./context";

/* Companion conversation state and transport — no UI, so ⌘K can ask without loading the chat panel. */

export interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  did: string[];
  error?: boolean;
  /** object URLs of pictures sent with this message (shown in the bubble) */
  pics?: string[];
}

export interface Pic {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
  preview: string;
  name: string;
}

/** Shrink a picture in the browser (longest side 1280 px, JPEG) before it goes anywhere. */
export async function readPicture(file: File): Promise<Pic> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.82);
  return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1), preview: url, name: file.name };
}

/** Status the panel shows before anyone types. */
export interface CompanionStatus {
  enabled: boolean;
  needsLogin: boolean;
  limit: number | null;
  used: number | null;
}

/** Conversation survives closing the panel (not reloads). */
export const useChat = create<{ msgs: Msg[]; busy: boolean; set: (p: Partial<{ msgs: Msg[]; busy: boolean }>) => void }>()((set) => ({
  msgs: [],
  busy: false,
  set: (p) => set(p),
}));

export const STARTERS = ["幫我排今晚的讀書計畫", "我讀不下去了", "考前一週該怎麼分配時間？", "來點適合專心的聲音"];
let seq = 0;
let abort: AbortController | null = null;

const patchLast = (fn: (m: Msg) => Msg) => {
  const list = useChat.getState().msgs;
  useChat.getState().set({ msgs: [...list.slice(0, -1), fn(list[list.length - 1])] });
};

/** Send one message to the companion (from the panel, or from ⌘K). */
export async function askCompanion(text: string, pics: Pic[] = []) {
  const t = text.trim() || (pics.length ? "看一下這張圖" : "");
  const { set, busy } = useChat.getState();
  if (!t || busy) return;
  const history = [...useChat.getState().msgs, { id: ++seq, role: "user" as const, text: t, did: [], pics: pics.map((p) => p.preview) }];
  set({ msgs: [...history, { id: ++seq, role: "assistant", text: "", did: [] }], busy: true });
  const ac = new AbortController();
  abort = ac;
  try {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: history.filter((m) => m.text && !m.error).slice(-12).map((m) => ({ role: m.role, text: m.text.slice(0, 4000) })),
        context: await gatherContext(),
        ...(pics.length ? { images: pics.map((p) => ({ mediaType: p.mediaType, data: p.data })) } : {}),
      }),
      signal: ac.signal,
    });
    if (!res.ok || !res.body) {
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      patchLast((m) => ({ ...m, text: error ?? "夥伴暫時連不上，等一下再試。", error: true }));
      return;
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 2);
        if (!line.startsWith("data:")) continue;
        const e = JSON.parse(line.slice(5)) as AgentEvent;
        if (e.type === "text") patchLast((m) => ({ ...m, text: m.text + e.delta }));
        if (e.type === "action") {
          const note = await runAction(e.action);
          if (note) patchLast((m) => ({ ...m, did: [...m.did, note] }));
        }
        if (e.type === "error") patchLast((m) => ({ ...m, text: m.text || e.message, error: !m.text }));
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") patchLast((m) => ({ ...m, text: m.text || "連線中斷了，再試一次。", error: !m.text }));
  } finally {
    set({ busy: false });
    abort = null;
    window.dispatchEvent(new Event("nook:companion-turn"));
  }
}


export function abortCompanion() {
  abort?.abort();
}
