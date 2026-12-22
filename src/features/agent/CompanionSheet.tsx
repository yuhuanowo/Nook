"use client";

import "@yuhuanowo/yunui/content.css";
import "katex/dist/katex.min.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Armchair,
  Brain,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  FileText,
  GraduationCap,
  History,
  Image as ImageIcon,
  ListChecks,
  ListTodo,
  LogIn,
  MessageCircleHeart,
  MessageSquarePlus,
  MoreHorizontal,
  Sparkles,
  Paperclip,
  Route,
  Timer,
  Trash2,
  X,
  CircleQuestionMark,
  Coins,
  FoldVertical,
  Gauge,
} from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Skeleton,
  cn,
  toast,
} from "@yuhuanowo/yunui";
import { ChatAttachment, ChatComposer, ChatHeader, ChatMessage, ChatMessageList, ChatNudgeBubble } from "@yuhuanowo/yunui/chat";
import { Banner, IconTile, SessionItem } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";
import { openLogin } from "@/features/room/store";
import { useRoomUi } from "@/features/room/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { uploadFile } from "@/features/library/api";
import { WorkspaceFiles } from "./WorkspaceFiles";
import { useCached } from "@/lib/cache";
import { builtIn } from "@/lib/agent/commands";
import { inFloatingLayer } from "@/lib/floating-layer";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { CompanionEmpty } from "./CompanionEmpty";
import { ThinkMenu } from "./ThinkMenu";
import { AssistantTurn } from "./Turn";
import {
  SHARES,
  abortCompanion,
  askCompanion,
  deleteThread,
  loadThreads,
  newConversation,
  openThread,
  readPicture,
  refreshThread,
  useChat,
  type ChatMsg,
  type CompanionStatus,
  type Permission,
  type Pic,
} from "./chat";
import { runCommand } from "./local-router";
import { typing } from "./observer";
import { toComposerModelItems } from "./model-options";
import { type StepT } from "./steps";

/*
 * The companion's sheet: the full height of the room on the right (the clock steps aside),
 * full screen on phones. A thread switcher, the conversation, and a one-line composer.
 */

let lastStatus: CompanionStatus | null = null;
function useCompanionStatus() {
  const [s, set] = useState<CompanionStatus | null>(lastStatus);
  useEffect(() => {
    const got = (v: CompanionStatus) => set((lastStatus = v));
    const load = () =>
      fetch("/api/agent/status")
        .then((r) => r.json())
        .then(got)
        .catch(() => got({ enabled: false, needsLogin: false, limit: null, used: null }));
    load();
    window.addEventListener("nook:companion-turn", load);
    return () => window.removeEventListener("nook:companion-turn", load);
  }, []);
  return s;
}

const close = () => useRoomUi.getState().openPanel(null);

export function CompanionSheet() {
  const t = useTranslations("companion");
  const status = useCompanionStatus();
  const ref = useRef<HTMLElement>(null);
  // like the other tool panels: Escape or a press outside closes it (not the dock, menus, dialogs or its own bubble)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !inFloatingLayer(e.target)) close();
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t)) return;
      if (inFloatingLayer(t) || t.closest?.("[aria-controls=nook-companion],[data-nudge]")) return;
      close();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down);
    };
  }, []);
  // the floating player rises above it, as it does above the other panels
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const put = () => root.style.setProperty("--panel-h", `${el.offsetHeight}px`);
    put();
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // a conversation has a fixed height the student can drag; the signed-out card stays compact
  const talking = !!status?.enabled && !status.needsLogin;
  const height = usePanelHeight(ref, talking);
  return (
    <section
      ref={ref}
      id="nook-companion"
      role="region"
      aria-label={t("sheet.title")}
      className="nook-companion nook-ui flex flex-col rounded-2xl border border-border bg-popover/85 p-4 pt-5 text-sm text-popover-foreground shadow-lg shadow-black/5 backdrop-blur-2xl"
      style={talking && height ? { height } : undefined}
      data-state="open"
    >
      {talking && <ResizeEdge panel={ref} height={height} />}
      {!status ? (
        <div aria-busy aria-label={t("sheet.loading")}>
          <PanelHeader title={t("sheet.title")} />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : !status.enabled ? (
        <div>
          <PanelHeader title={t("sheet.title")} />
          <p className="text-sm text-muted-foreground">{t("sheet.noKey")}</p>
        </div>
      ) : status.needsLogin ? (
        <SignedOut />
      ) : (
        <Conversation status={status} />
      )}
    </section>
  );
}

const DEFAULT_H = 640;
const MIN_H = 320;

/** The most the panel may take: its CSS max-height (the space above the dock). */
function maxHeight(el: HTMLElement | null) {
  const v = el ? parseFloat(getComputedStyle(el).maxHeight) : NaN;
  return Number.isFinite(v) ? v : innerHeight - 160;
}

/** The panel's height: the student's (persisted), else the default; always inside the window. */
function usePanelHeight(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const saved = useChat((s) => s.panelH);
  const [max, setMax] = useState(() => (typeof window === "undefined" ? DEFAULT_H : innerHeight - 160));
  useLayoutEffect(() => {
    if (!on) return;
    const read = () => setMax(maxHeight(ref.current));
    read();
    addEventListener("resize", read);
    return () => removeEventListener("resize", read);
  }, [ref, on]);
  return Math.round(Math.max(Math.min(MIN_H, max), Math.min(saved ?? DEFAULT_H, max)));
}

/** The top edge: drag to make the panel taller or shorter (arrow keys too; double-click resets). */
function ResizeEdge({ panel, height }: { panel: React.RefObject<HTMLElement | null>; height: number }) {
  const t = useTranslations("companion");
  const set = (h: number) => {
    const max = maxHeight(panel.current);
    useChat.getState().set({ panelH: Math.round(Math.max(Math.min(MIN_H, max), Math.min(h, max))) });
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t("sheet.resize")}
      aria-valuenow={height}
      aria-valuemin={MIN_H}
      tabIndex={0}
      className="group/edge absolute inset-x-6 top-0.5 z-10 flex h-3 cursor-ns-resize touch-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerDown={(e) => {
        e.preventDefault();
        const startY = e.clientY;
        const startH = panel.current?.offsetHeight ?? height;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent) => set(startH + (startY - ev.clientY));
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      }}
      onDoubleClick={() => useChat.getState().set({ panelH: null })}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") set(height + 24);
        else if (e.key === "ArrowDown") set(height - 24);
        else return;
        e.preventDefault();
      }}
    >
      <span aria-hidden className="h-1 w-10 rounded-full bg-border transition-colors group-hover/edge:bg-muted-foreground/60 group-focus-visible/edge:bg-muted-foreground/60" />
    </div>
  );
}

const CAPS = [
  { icon: Brain, id: "remember" },
  { icon: CalendarClock, id: "plan" },
  { icon: MessageCircleHeart, id: "check" },
];

/** Signed out: what it is, in three lines, and one way in. */
function SignedOut() {
  const t = useTranslations("companion");
  const ts = t as unknown as StepT;
  return (
    <div>
      <PanelHeader title={t("sheet.title")} />
      <p className="text-sm text-muted-foreground">{t("sheet.intro")}</p>
      <ul className="my-4 space-y-3">
        {CAPS.map((c) => (
          <li key={c.id} className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-tile text-foreground">
              <c.icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{ts(`sheet.caps.${c.id}.title`)}</span>
              <span className="block text-xs text-muted-foreground">{ts(`sheet.caps.${c.id}.line`)}</span>
            </span>
          </li>
        ))}
      </ul>
      <Button variant="primary" className="w-full" onClick={openLogin}>
        <LogIn className="size-4" />
        {t("sheet.signIn")}
      </Button>
    </div>
  );
}

/* ---------------- header: thread switcher + quiet menu ---------------- */

const PERMISSIONS: { value: Permission }[] = [{ value: "ask" }, { value: "auto" }, { value: "plan" }];

function Header({ status }: { status: CompanionStatus }) {
  const t = useTranslations("companion");
  const ts = t as unknown as StepT;
  const { threads, threadId, busy, permission, set } = useChat();
  const signedIn = useSessionUser((s) => !!s.user);
  const title = threads.find((x) => x.id === threadId)?.title || useChat.getState().local[threadId]?.title || t("sheet.newChat");
  const left = status.limit != null && status.used != null ? Math.max(0, status.limit - status.used) : null;
  return (
    <ChatHeader
      // the panel's own chrome is the bar: no rule, no fill, no page-sized padding
      className="mb-3 h-auto min-h-8 flex-nowrap gap-x-2 border-0 bg-transparent px-0 py-0 sm:h-auto sm:px-0 sm:py-0"
      left={
        <>
          <h2 className="shrink-0 pr-1 text-sm font-semibold max-sm:text-[13px]">{t("sheet.title")}</h2>
          <DropdownMenu onOpenChange={(o) => o && void loadThreads()}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 min-w-14 max-w-full gap-1 px-2 text-xs font-normal text-muted-foreground" disabled={busy} aria-label={t("sheet.switchChat", { title })}>
                <span className="truncate">{title}</span>
                <ChevronDown className="size-3 shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuItem onSelect={newConversation}>
                <MessageSquarePlus className="size-4" />
                {t("sheet.newChat")}
              </DropdownMenuItem>
              {threads.length > 0 && <DropdownMenuSeparator />}
              {threads.length > 0 && <DropdownMenuLabel className="text-xs text-muted-foreground">{t("sheet.earlier")}</DropdownMenuLabel>}
              <div className="max-h-72 overflow-y-auto">
                {threads.slice(0, 30).map((x) => (
                  <DropdownMenuItem key={x.id} onSelect={() => void openThread(x.id)}>
                    <SessionItem
                      variant="row"
                      className="w-full"
                      name={x.title || t("sheet.untitled")}
                      time={ago(x.updatedAt, ts)}
                      selected={x.id === threadId}
                      actionIcon={<Trash2 className="size-3.5" />}
                      labels={{ revoke: t("sheet.deleteChat", { title: x.title || t("sheet.untitled") }) }}
                      onRevoke={() => void deleteThread(x.id).catch((e: Error) => toast.error(e.message))}
                    />
                  </DropdownMenuItem>
                ))}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      // the short form ("40 left") keeps the header to one calm line; the whole sentence is its tooltip
      status={
        left != null && (
          <span title={t("sheet.left", { left })} className={cn("shrink-0 whitespace-nowrap px-1 text-[11px] tabular-nums", left === 0 ? "text-warning" : "text-muted-foreground")}>
            {t("sheet.leftShort", { left })}
          </span>
        )
      }
      actions={
        <>
          {signedIn && <WorkspaceFiles />}
          <IconButton label={t("sheet.newChat")} icon={<MessageSquarePlus className="size-4" />} className="p-1.5" onClick={newConversation} disabled={busy} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="size-7 p-0" aria-label={t("sheet.settings")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t("sheet.howFar")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={permission} onValueChange={(v) => set({ permission: v as Permission })}>
                {PERMISSIONS.map((p) => (
                  <DropdownMenuRadioItem key={p.value} value={p.value} className="flex-col items-start gap-0">
                    <span>{t(`sheet.perm.${p.value}.label`)}</span>
                    <span className="text-xs text-muted-foreground">{t(`sheet.perm.${p.value}.hint`)}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="pl-8" onSelect={() => useRoomUi.getState().setSettings(true, "account")}>
                {signedIn ? t("sheet.memory") : t("sheet.reminders")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}

function ago(at: number, t: (key: string, values?: Record<string, string | number>) => string) {
  const m = Math.round((Date.now() - at) / 60_000);
  if (m < 1) return t("sheet.ago.now");
  if (m < 60) return t("sheet.ago.min", { count: m });
  if (m < 1440) return t("sheet.ago.hour", { count: Math.round(m / 60) });
  return t("sheet.ago.day", { count: Math.round(m / 1440) });
}

/* ---------------- the conversation ---------------- */

function Conversation({ status }: { status: CompanionStatus }) {
  const msgs = useChat((s) => s.msgs);
  // working on this thread on the server (also when it went on after a page left): the composer offers stop
  const busy = useChat((s) => s.busy || s.running);
  const signedIn = useSessionUser((s) => !!s.user);
  const models = useMemo(() => status.models ?? [], [status.models]);
  const chosen = useChat((s) => s.model);
  // who will answer: the model they picked (if it is still offered), else the default
  const emptyModel = models.find((x) => x.id === chosen) ?? models.find((x) => x.id === status.model) ?? models[0];
  const lastAssistant = msgs.findLast((m) => m.role === "assistant")?.id;

  // another device may have added to this thread (or it went on in the background): check when the sheet opens,
  // once the account is known (right after a reload it isn't yet), and every 15 s
  useEffect(() => {
    if (signedIn) void refreshThread();
  }, [signedIn]);
  useEffect(() => {
    void loadThreads();
    void refreshThread();
    const t = setInterval(() => void refreshThread(), 15_000);
    const vis = () => document.visibilityState === "visible" && void refreshThread();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return (
    <>
      <Header status={status} />
      <ChatMessageList className="-mx-4 min-h-0 flex-1 px-4" empty={<CompanionEmpty model={emptyModel} />}>
        {msgs.length > 0 ? (
          <div className="mx-auto max-w-[720px] pb-2">
            {msgs.map((m) =>
              m.role === "user" ? (
                <UserBubble key={m.id} m={m} />
              ) : m.role === "assistant" ? (
                <AssistantTurn
                  key={m.id}
                  m={m}
                  last={m.id === lastAssistant}
                  models={models}
                  signedIn={signedIn}
                  fastLabel={models.find((x) => x.id === status.fastModel)?.label ?? status.fastModel}
                />
              ) : m.role === "nudge" ? (
                <NudgeRow key={m.id} m={m} />
              ) : (
                <LocalRow key={m.id} m={m} />
              ),
            )}
          </div>
        ) : null}
      </ChatMessageList>
      <Composer status={status} busy={busy} />
    </>
  );
}

function UserBubble({ m }: { m: ChatMsg }) {
  const t = useTranslations("companion");
  // sent pictures are the same attachment chips the composer showed (a thread loaded from the server has the count, not the pixels)
  const pics = m.previews?.length ? m.previews : Array.from({ length: m.data.pics ?? 0 }, () => undefined);
  const files = m.data.files ?? [];
  return (
    <ChatMessage role="user" name={null} density="compact">
      {files.length > 0 && (
        <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
          {files.map((f) => (
            <ChatAttachment key={f.id} name={f.name} title={f.name} meta={t("composer.inFolder")} icon={<FileText className="size-4" aria-hidden />} />
          ))}
        </div>
      )}
      {pics.length > 0 && (
        <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
          {pics.map((src, i) => (
            <ChatAttachment
              key={i}
              name={t("sheet.imageName", { n: i + 1 })}
              // eslint-disable-next-line @next/next/no-img-element
              preview={src ? <img src={src} alt="" className="size-full object-cover" /> : undefined}
              icon={<ImageIcon className="size-4" aria-hidden />}
            />
          ))}
        </div>
      )}
      <p className="whitespace-pre-wrap">{m.text}</p>
    </ChatMessage>
  );
}

/** A nudge in the thread: the moment it noticed, what it said, the action it suggested. */
function NudgeRow({ m }: { m: ChatMsg }) {
  const action = m.data.action;
  return (
    <div data-role="nudge">
      <ChatNudgeBubble
        variant="inline"
        label={m.data.moment?.label}
        text={m.text}
        action={action ? { label: action.label, onClick: () => void runCommand(action.command).then((done) => done && toast.success(done)) } : undefined}
      />
    </div>
  );
}

function LocalRow({ m }: { m: ChatMsg }) {
  return (
    <div data-role="local">
      <ChatMessage role="system" variant="inline" avatar={<Check className="size-3.5 text-(--success)" aria-hidden />}>
        {m.text}
      </ChatMessage>
    </div>
  );
}

/* ---------------- composer ---------------- */

/** every menu entry wears a rounded-square tile, like the rest of the panel */
const tile = (icon: React.ReactNode) => <IconTile size={20}>{icon}</IconTile>;

const SHARE_ICON = { tasks: <ListTodo />, exams: <CalendarClock />, sessions: <Timer />, room: <Armchair /> } as const;

/** the slash commands: ids and the text inserted stay as they are; the words come from the `companion` catalogue (sheet.commands.<id>) */
const COMMANDS = [
  { id: "plan", icon: tile(<Route />) },
  { id: "split", icon: tile(<ListChecks />) },
  { id: "quiz", icon: tile(<ClipboardCheck />) },
  { id: "explain", icon: tile(<GraduationCap />) },
  { id: "review", icon: tile(<History />) },
  { id: "clear", icon: tile(<MessageSquarePlus />) },
  { id: "compact", icon: tile(<FoldVertical />) },
  { id: "context", icon: tile(<Gauge />) },
  { id: "usage", icon: tile(<Coins />) },
  { id: "help", icon: tile(<CircleQuestionMark />) },
];

function Composer({ status, busy }: { status: CompanionStatus; busy: boolean }) {
  const t = useTranslations("companion");
  const ts = t as unknown as StepT;
  const { model: chosen, think, share, set } = useChat();
  const [draft, setDraft] = useState("");
  // on a phone the long hint wraps to two lines: a short one, chosen after mount
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = matchMedia("(max-width: 639px)");
    const put = () => setNarrow(q.matches);
    put();
    q.addEventListener("change", put);
    return () => q.removeEventListener("change", put);
  }, []);
  const [pics, setPics] = useState<Pic[]>([]);
  // documents go into the folder as soon as they're picked (read there: OCR, long PDFs); the message carries their ids
  const [docs, setDocs] = useState<{ key: string; name: string; id?: string; state: "uploading" | "ready" | "error"; error?: string }[]>([]);
  const signedIn = useSessionUser((x) => !!x.user);
  // the person's own skills join the slash menu (same list as Settings → Account → Skills)
  const { value: skillList } = useCached<{ skills: { name: string; description: string; enabled: boolean; hint?: string; manual?: boolean }[] }>(signedIn ? "account.companion-skills.v1" : null, () =>
    fetch("/api/agent/skills").then((r) => (r.ok ? r.json() : undefined)),
  );
  const mySkills = (skillList?.skills ?? []).filter((x) => x.enabled && x.manual !== false);
  // closing the panel with a half-written message doesn't count as typing (nudges wait while you type)
  useEffect(
    () => () => {
      typing.now = false;
    },
    [],
  );
  const models = status.models ?? [];
  const current = models.find((x) => x.id === chosen) ?? models.find((x) => x.id === status.model) ?? models[0];
  const canSee = current?.images ?? true;
  const left = status.limit != null && status.used != null ? Math.max(0, status.limit - status.used) : null;

  // a command typed in full, in either language, and a name nobody has ("/foo") leave no menu open: Enter sends them
  const typed = /^\/(\S+)$/.exec(draft)?.[1].toLowerCase();
  const noMenu =
    !!builtIn(draft) ||
    (!!typed &&
      ![...mySkills.flatMap((x) => [x.name, x.description]), ...COMMANDS.flatMap((c) => [c.id, ts(`sheet.commands.${c.id}.label`), ts(`sheet.commands.${c.id}.description`)])].some((n) =>
        n.toLowerCase().includes(typed),
      ));
  const send = () => {
    if (left === 0 && !(builtIn(draft) && builtIn(draft)?.id !== "compact")) return toast.info(t("sheet.noMoreToday"), t("sheet.comeBackTomorrow"));
    const ready = docs.filter((d) => d.id).map((d) => ({ id: d.id!, name: d.name }));
    if (busy || docs.some((d) => d.state === "uploading") || (!draft.trim() && !pics.length && !ready.length)) return;
    const text = draft;
    const p = pics;
    setDraft("");
    typing.now = false;
    setPics([]);
    setDocs([]);
    void askCompanion(text, p, ready);
  };
  // pictures go with the message (the model looks at them); documents (PDF, Word, slides, notes) into the folder
  const pickFiles = () => {
    const el = Object.assign(document.createElement("input"), { type: "file", accept: ["image/*", ".pdf", ".docx", ".pptx", ".txt", ".md"].join(","), multiple: true });
    el.onchange = async () => {
      const all = [...(el.files ?? [])];
      const images = all.filter((f) => f.type.startsWith("image/"));
      const documents = all.filter((f) => !f.type.startsWith("image/"));
      if (images.length) {
        if (!canSee) toast.error(t("composer.attachOff"));
        else
          try {
            const read = await Promise.all(images.slice(0, 3 - pics.length).map(readPicture));
            setPics((p) => [...p, ...read].slice(0, 3));
          } catch {
            toast.error(t("sheet.imageUnreadable"));
          }
      }
      if (!documents.length) return;
      if (!signedIn) return void toast.info(t("composer.filesNeedAccount"));
      for (const f of documents.slice(0, 5 - docs.length)) {
        const key = `${f.name}-${f.size}-${Date.now()}`;
        setDocs((d) => [...d, { key, name: f.name, state: "uploading" }]);
        void uploadFile(f, null).then((r) => setDocs((d) => d.map((x) => (x.key !== key ? x : r.ok ? { ...x, id: r.file.id, state: "ready" } : { ...x, state: "error", error: r.error }))));
      }
    };
    el.click();
  };
  // the model they picked isn't offered any more (an admin closed it, they switched keys): say so instead of quietly showing another
  const gone = !!chosen && models.length > 0 && !models.some((x) => x.id === chosen);
  const fallback = models.find((x) => x.id === status.model) ?? models[0];

  return (
    <div className="shrink-0 pt-3">
      {gone && (
        <Banner
          role="status"
          tone="warning"
          className="mb-2 rounded-xl"
          title={<span className="text-xs">{t("sheet.goneModel", { name: chosen ?? "", fallback: fallback?.label ?? t("sheet.defaultModel") })}</span>}
          actions={
            <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => set({ model: "" })}>
              {t("sheet.useDefault")}
            </Button>
          }
        />
      )}
      <ChatComposer
        value={draft}
        onChange={(v) => {
          setDraft(v);
          typing.now = !!v.trim();
        }}
        onSend={send}
        onStop={abortCompanion}
        loading={busy}
        allowSendEmpty={pics.length > 0 || docs.some((d) => d.id)}
        minRows={1}
        // sharing everything is the usual case and not worth a row of chips; narrow it and the chips say what is left
        sourceChips={share.length < SHARES.length}
        maxRows={8}
        placeholder={narrow ? t("composer.placeholderShort") : t("composer.placeholder")}
        attachments={
          pics.length > 0 || docs.length > 0 ? (
            // min-w-0: a long file name is cut short inside the composer instead of pushing the chip out of it
            <div className="flex max-w-full min-w-0 flex-wrap gap-2">
              {docs.map((d) => (
                <ChatAttachment
                  key={d.key}
                  name={d.name}
                  title={d.name}
                  meta={d.state === "uploading" ? t("composer.uploading") : d.state === "error" ? (d.error ?? t("composer.uploadFailed")) : t("composer.inFolder")}
                  status={d.state === "error" ? "error" : d.state === "uploading" ? "loading" : undefined}
                  icon={<FileText className="size-4" aria-hidden />}
                  actions={<IconButton label={t("composer.remove", { name: d.name })} icon={<X />} onClick={() => setDocs((x) => x.filter((y) => y.key !== d.key))} />}
                />
              ))}
              {pics.map((p, i) => (
                <ChatAttachment
                  key={i}
                  name={p.name}
                  title={p.name}
                  meta={canSee ? t("composer.image") : t("composer.cantSeeImage")}
                  status={canSee ? undefined : "error"}
                  // eslint-disable-next-line @next/next/no-img-element
                  preview={<img src={p.preview} alt="" className="size-full object-cover" />}
                  actions={<IconButton label={t("composer.remove", { name: p.name })} icon={<X />} onClick={() => setPics((x) => x.filter((_, j) => j !== i))} />}
                />
              ))}
            </div>
          ) : undefined
        }
        toolbar={
          <>
            <IconButton label={t("composer.attachAny")} icon={<Paperclip className="size-4" />} className="p-1.5" onClick={pickFiles} disabled={busy || (pics.length >= 3 && docs.length >= 5)} />
            {current?.thinking !== false && <ThinkMenu value={think} onChange={(v) => set({ think: v })} />}
          </>
        }
        sourceItems={SHARES.map((s) => ({ id: s.id, label: ts(`share.${s.id}.label`), description: ts(`share.${s.id}.description`), icon: tile(SHARE_ICON[s.id]) }))}
        selectedSourceIds={share}
        onSourceToggle={(id, on) => set({ share: on ? [...new Set([...share, id as never])] : share.filter((x) => x !== id) })}
        commandItems={
          noMenu
            ? undefined
            : [
                // one's own first, then Nook's; "/name" as in Claude Code
                ...mySkills.map((x) => ({
                  id: x.name,
                  insertText: `/${x.name} `,
                  icon: tile(<Sparkles />),
                  label: `/${x.name}`,
                  description: x.hint ? `${x.hint} · ${x.description}` : x.description,
                })),
                ...COMMANDS.map((c) => {
                  const label = ts(`sheet.commands.${c.id}.label`);
                  return { ...c, insertText: `${label} `, label, description: ts(`sheet.commands.${c.id}.description`) };
                }),
              ]
        }
        modelItems={
          models.length > 1
            ? toComposerModelItems(models, {
                defaultId: models[0].id,
                labels: { default: t("composer.modelDefault"), other: t("composer.modelOther") },
                note: (x) => [!x.thinking && t("composer.noThinking"), !x.images && t("composer.noImages")].filter(Boolean).join(" · ") || undefined,
              })
            : undefined
        }
        selectedModelId={gone ? undefined : current?.id}
        onModelChange={(id) => set({ model: id })}
        labels={{
          send: t("composer.send"),
          stop: t("composer.stop"),
          prompt: t("composer.prompt"),
          sources: t("composer.sources"),
          commands: t("composer.commands"),
          model: t("composer.model"),
          noSources: t("composer.noSources"),
          noCommands: t("composer.noCommands"),
          noModels: t("composer.noModels"),
          noMatchingSources: t("composer.noMatchingSources"),
          noMatchingCommands: t("composer.noMatchingCommands"),
          removeSource: (label) => t("composer.removeSource", { label }),
        }}
        // when the row wraps in a narrow panel, the model and send stay at the right edge
        className={cn("rounded-[18px] [&_div:has(>span>button[data-state])]:ml-auto")}
      />
    </div>
  );
}
