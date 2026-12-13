"use client";

import "@yuhuanowo/yunui/content.css";
import "katex/dist/katex.min.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Brain, CalendarClock, Check, ChevronDown, Eye, ImagePlus, LogIn, MessageCircleHeart, MessageSquarePlus, MoreHorizontal, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  cn,
  toast,
} from "@yuhuanowo/yunui";
import { ChatAttachment, ChatComposer, ChatMessage, ChatMessageList } from "@yuhuanowo/yunui/chat";
import { openLogin } from "@/features/account/LoginDialog";
import { useRoomUi } from "@/features/room/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { CompanionEmpty } from "./CompanionEmpty";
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
import { ModelAvatar, getModelDeveloperId, getProviderName } from "@yuhuanowo/yunui/ai";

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
  const status = useCompanionStatus();
  const ref = useRef<HTMLElement>(null);
  // like the other tool panels: Escape or a press outside closes it (not the dock, menus, dialogs or its own bubble)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !(e.target as Element)?.closest?.("[role=menu],[role=dialog],[data-radix-popper-content-wrapper]")) close();
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t)) return;
      if (t.closest?.("[aria-controls=nook-companion],[data-radix-popper-content-wrapper],[role=dialog],[role=menu],[data-sonner-toaster],[data-nudge]")) return;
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
      aria-label="讀書夥伴"
      className="nook-companion nook-ui flex flex-col rounded-2xl border border-border bg-popover/85 p-4 text-sm text-popover-foreground shadow-lg shadow-black/5 backdrop-blur-2xl"
      style={talking && height ? { height } : undefined}
      data-state="open"
    >
      {talking && <ResizeEdge panel={ref} height={height} />}
      {!status ? (
        <div aria-busy aria-label="載入讀書夥伴">
          <PanelHeader title="讀書夥伴" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : !status.enabled ? (
        <div>
          <PanelHeader title="讀書夥伴" />
          <p className="text-sm text-muted-foreground">這個網站還沒設定 Claude 的 API 金鑰，所以夥伴現在不能說話。其他功能都照常。</p>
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
  const set = (h: number) => {
    const max = maxHeight(panel.current);
    useChat.getState().set({ panelH: Math.round(Math.max(Math.min(MIN_H, max), Math.min(h, max))) });
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="拖曳調整高度"
      aria-valuenow={height}
      aria-valuemin={MIN_H}
      tabIndex={0}
      className="group/edge absolute inset-x-6 -top-1 z-10 flex h-3 cursor-ns-resize touch-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
  { icon: Brain, title: "記得你", line: "考試日期、讀書習慣、你說過的話，下次直接用上" },
  { icon: CalendarClock, title: "幫你排", line: "好幾天的讀書計畫、今天的任務、開始計時" },
  { icon: MessageCircleHeart, title: "會主動陪你", line: "專注完、考試前，在旁邊說一句" },
];

/** Signed out: what it is, in three lines, and one way in. */
function SignedOut() {
  return (
    <div>
      <PanelHeader title="讀書夥伴" />
      <p className="text-sm text-muted-foreground">坐在你旁邊一起讀書的夥伴。登入後就能開始，換裝置也接得上。</p>
      <ul className="my-4 space-y-3">
        {CAPS.map((c) => (
          <li key={c.title} className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-tile text-foreground">
              <c.icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{c.title}</span>
              <span className="block text-xs text-muted-foreground">{c.line}</span>
            </span>
          </li>
        ))}
      </ul>
      <Button variant="primary" className="w-full" onClick={openLogin}>
        <LogIn className="size-4" />
        登入或註冊
      </Button>
    </div>
  );
}

/* ---------------- header: thread switcher + quiet menu ---------------- */

const PERMISSIONS: { value: Permission; label: string; hint: string }[] = [
  { value: "ask", label: "大改動先問我", hint: "一次改很多任務、排計畫、上網前會先問" },
  { value: "auto", label: "放手做", hint: "直接做，做完你可以復原（上網還是會問）" },
  { value: "plan", label: "只給建議", hint: "只查資料、提建議，不動你的任何東西" },
];

function Header({ status }: { status: CompanionStatus }) {
  const { threads, threadId, busy, permission, set } = useChat();
  const signedIn = useSessionUser((s) => !!s.user);
  const title = threads.find((t) => t.id === threadId)?.title || useChat.getState().local[threadId]?.title || "新對話";
  const left = status.limit != null && status.used != null ? Math.max(0, status.limit - status.used) : null;
  return (
    <header className="mb-3 flex min-h-8 shrink-0 items-center gap-1">
      <h2 className="shrink-0 pr-1 text-sm font-semibold">讀書夥伴</h2>
      <DropdownMenu onOpenChange={(o) => o && void loadThreads()}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 min-w-0 gap-1 px-2 text-xs font-normal text-muted-foreground" disabled={busy} aria-label={`對話：${title}（切換）`}>
            <span className="truncate">{title}</span>
            <ChevronDown className="size-3 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuItem onSelect={newConversation}>
            <MessageSquarePlus className="size-4" />
            新對話
          </DropdownMenuItem>
          {threads.length > 0 && <DropdownMenuSeparator />}
          {threads.length > 0 && <DropdownMenuLabel className="text-xs text-muted-foreground">之前的對話</DropdownMenuLabel>}
          <div className="max-h-72 overflow-y-auto">
            {threads.slice(0, 30).map((t) => (
              <DropdownMenuItem key={t.id} onSelect={() => void openThread(t.id)} className="group/thread justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  {t.id === threadId ? <Check className="size-3.5 shrink-0" /> : <span className="size-3.5 shrink-0" />}
                  <span className="truncate">{t.title || "對話"}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="text-[11px] text-muted-foreground">{ago(t.updatedAt)}</span>
                  <IconButton
                    label={`刪掉「${t.title || "對話"}」`}
                    icon={<Trash2 className="size-3.5" />}
                    className="size-6 p-0 text-muted-foreground opacity-0 hover:text-foreground group-hover/thread:opacity-100 focus-visible:opacity-100"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void deleteThread(t.id);
                    }}
                  />
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="flex-1" />
      <IconButton label="新對話" icon={<MessageSquarePlus className="size-4" />} className="p-1.5" onClick={newConversation} disabled={busy} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="size-7 p-0" aria-label="夥伴的設定">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs text-muted-foreground">它可以動手到什麼程度</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={permission} onValueChange={(v) => set({ permission: v as Permission })}>
            {PERMISSIONS.map((p) => (
              <DropdownMenuRadioItem key={p.value} value={p.value} className="flex-col items-start gap-0">
                <span>{p.label}</span>
                <span className="text-xs text-muted-foreground">{p.hint}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useRoomUi.getState().setSettings(true, "account")}>{signedIn ? "它記得的事、主動提醒…" : "主動提醒…"}</DropdownMenuItem>
          {left != null && <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">今天還能問 {left} 次</DropdownMenuLabel>}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return "剛剛";
  if (m < 60) return `${m} 分`;
  if (m < 1440) return `${Math.round(m / 60)} 小時`;
  return `${Math.round(m / 1440)} 天`;
}

/* ---------------- the conversation ---------------- */

function Conversation({ status }: { status: CompanionStatus }) {
  const msgs = useChat((s) => s.msgs);
  const busy = useChat((s) => s.busy);
  const signedIn = useSessionUser((s) => !!s.user);
  const models = useMemo(() => status.models ?? [], [status.models]);
  const lastAssistant = msgs.findLast((m) => m.role === "assistant")?.id;

  // another device may have added to this thread: check when the sheet opens and every 15 s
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
      <ChatMessageList className="-mx-4 min-h-0 flex-1 px-4" empty={<CompanionEmpty />}>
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
  return (
    <ChatMessage role="user" name={null} density="compact">
      {m.previews && m.previews.length > 0 && (
        <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
          {m.previews.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt="" className="h-20 rounded-lg object-cover" />
          ))}
        </div>
      )}
      {!m.previews?.length && m.data.pics ? <p className="mb-1 text-xs text-muted-foreground">（附了 {m.data.pics} 張圖）</p> : null}
      <p className="whitespace-pre-wrap">{m.text}</p>
    </ChatMessage>
  );
}

/** A nudge in the thread: the moment it noticed, what it said, the action it suggested. */
function NudgeRow({ m }: { m: ChatMsg }) {
  const action = m.data.action;
  return (
    <div className="my-2 flex flex-col gap-1.5 rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 text-[13px]" data-role="nudge">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Sparkles className="size-3.5 text-primary" aria-hidden />
        {m.data.moment?.label && <Badge variant="outline">{m.data.moment.label}</Badge>}
      </div>
      <p>{m.text}</p>
      {action && (
        <Button variant="secondary" size="sm" className="w-fit" onClick={() => void runCommand(action.command).then((done) => done && toast.success(done))}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

function LocalRow({ m }: { m: ChatMsg }) {
  return (
    <p className="my-1 flex items-center gap-1.5 pl-9 text-xs text-muted-foreground" data-role="local">
      <Check className="size-3.5 text-(--success)" aria-hidden />
      {m.text}
    </p>
  );
}

/* ---------------- composer ---------------- */

/** Model makers, for grouping the model menu: YunUI's own display names ("Anthropic", "Google"…). */
const providerName = (p?: string) => (!p || p === "other" ? "其他" : getProviderName(p) || p);

const COMMANDS = [
  { id: "plan", label: "/計畫", description: "排今天或考前的讀書計畫", insertText: "/nook:plan " },
  { id: "split", label: "/拆任務", description: "把一件事拆成小任務加進清單", insertText: "/nook:split " },
  { id: "quiz", label: "/考我", description: "家教出題、批改", insertText: "/nook:quiz " },
  { id: "explain", label: "/解釋", description: "家教用簡單的話講懂", insertText: "/nook:explain " },
  { id: "review", label: "/回顧", description: "今天或這週讀了什麼", insertText: "/nook:review " },
];

function Composer({ status, busy }: { status: CompanionStatus; busy: boolean }) {
  const { model: chosen, deep, share, set } = useChat();
  const [draft, setDraft] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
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

  const send = () => {
    if (left === 0) return toast.info("今天的次數用完了", "明天再聊。");
    if (busy || (!draft.trim() && !pics.length)) return;
    const text = draft;
    const p = pics;
    setDraft("");
    typing.now = false;
    setPics([]);
    void askCompanion(text, p);
  };
  const pickImages = () => {
    const el = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", multiple: true });
    el.onchange = async () => {
      const list = [...(el.files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, 3 - pics.length);
      try {
        const read = await Promise.all(list.map(readPicture));
        setPics((p) => [...p, ...read].slice(0, 3));
      } catch {
        toast.error("讀不了這張圖");
      }
    };
    el.click();
  };
  const sees = SHARES.filter((s) => share.includes(s.id));
  // the model they picked isn't offered any more (an admin closed it, they switched keys): say so instead of quietly showing another
  const gone = !!chosen && models.length > 0 && !models.some((x) => x.id === chosen);
  const fallback = models.find((x) => x.id === status.model) ?? models[0];

  return (
    <div className="shrink-0 pt-3">
      {gone && (
        <div role="status" className="mb-2 flex items-center gap-2.5 rounded-xl border border-border bg-tile px-3 py-2 text-xs">
          <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1">
            你選的 <span className="font-medium">{chosen}</span> 現在沒有提供，送出會改用 {fallback?.label ?? "預設模型"}。
          </span>
          <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" onClick={() => set({ model: "" })}>
            改用預設
          </Button>
        </div>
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
        allowSendEmpty={pics.length > 0}
        minRows={1}
        maxRows={8}
        sourceChips={false}
        menuButtons={false}
        placeholder="跟夥伴說…（/ 看指令）"
        attachments={
          pics.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {pics.map((p, i) => (
                <ChatAttachment
                  key={i}
                  name={p.name}
                  meta={canSee ? "圖片" : "這個模型看不到圖"}
                  status={canSee ? undefined : "error"}
                  // eslint-disable-next-line @next/next/no-img-element
                  preview={<img src={p.preview} alt="" className="size-full object-cover" />}
                  actions={<IconButton label={`拿掉 ${p.name}`} icon={<X />} onClick={() => setPics((x) => x.filter((_, j) => j !== i))} />}
                />
              ))}
            </div>
          ) : undefined
        }
        toolbar={
          <>
            <IconButton
              label={canSee ? "附上圖片（筆記、題目、課表）" : "這個模型看不到圖片"}
              icon={<ImagePlus className="size-4" />}
              className="p-1.5"
              onClick={pickImages}
              disabled={pics.length >= 3 || busy || !canSee}
            />
            {current?.thinking !== false && (
              <IconButton label={deep ? "深入想：開（想久一點再回答）" : "深入想：關"} icon={<Brain className="size-4" />} className="p-1.5" pressed={deep} onClick={() => set({ deep: !deep })} />
            )}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 max-w-[11rem] gap-1 px-2 text-xs text-muted-foreground"
                  aria-label={`它看得到：${sees.map((s) => s.label).join("、") || "什麼都不看"}（調整）`}
                >
                  <Eye className="size-3.5 shrink-0" />
                  <span className="truncate max-sm:hidden">{sees.length === SHARES.length ? "看得到全部" : sees.length ? `看得到：${sees.map((s) => s.label).join("、")}` : "什麼都不看"}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-2">
                <p className="px-1.5 pb-1.5 text-xs text-muted-foreground">夥伴可以查看的東西（它還是能幫你加任務、開始專注）</p>
                {SHARES.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-muted/60">
                    <Checkbox checked={share.includes(s.id)} onCheckedChange={(on) => set({ share: on ? [...new Set([...share, s.id])] : share.filter((x) => x !== s.id) })} className="mt-0.5" />
                    <span className="text-sm">
                      {s.label}
                      <span className="block text-xs text-muted-foreground">{s.description}</span>
                    </span>
                  </label>
                ))}
              </PopoverContent>
            </Popover>
          </>
        }
        sourceItems={SHARES.map((s) => ({ id: s.id, label: s.label, description: s.description }))}
        selectedSourceIds={share}
        onSourceToggle={(id, on) => set({ share: on ? [...new Set([...share, id as never])] : share.filter((x) => x !== id) })}
        commandItems={COMMANDS}
        modelItems={
          models.length > 1
            ? [...models]
                .sort((a, b) => (a.id === models[0].id ? -1 : b.id === models[0].id ? 1 : providerName(a.provider).localeCompare(providerName(b.provider))))
                .map((x) => ({
                  id: x.id,
                  label: x.label,
                  group: x.id === models[0].id ? "default" : (x.provider ?? "other"),
                  groupLabel: x.id === models[0].id ? "預設" : providerName(x.provider),
                  // each model wears its maker's mark in YunUI's rounded square tile (ModelAvatar: Qwen, Gemini, GPT, Claude…)
                  icon: <ModelAvatar developer={getModelDeveloperId(x.id, x.label)} provider={getModelDeveloperId(x.id, x.label)} size={18} />,
                  description: [!x.thinking && "不顯示思考", !x.images && "看不到圖"].filter(Boolean).join(" · ") || undefined,
                }))
            : undefined
        }
        selectedModelId={gone ? undefined : current?.id}
        onModelChange={(id) => set({ model: id })}
        labels={{
          send: "送出",
          stop: "停止",
          prompt: "跟夥伴說",
          sources: "讓它看",
          commands: "指令",
          model: "選模型",
          noSources: "沒有可分享的",
          noCommands: "沒有指令",
          noModels: "沒有可用的模型",
          noMatchingSources: "找不到",
          noMatchingCommands: "找不到這個指令",
          removeSource: (label) => `不讓它看${label}`,
        }}
        className={cn("rounded-[18px]")}
      />
    </div>
  );
}
