"use client";

import { useCallback, useEffect, useState } from "react";
import { ChoiceCard, ConfirmModal, FileDropzone, IconButton, Popover, PopoverContent, PopoverTrigger, cn, Pressable } from "@yuhuanowo/yunui";
import { ImagePlus, Pencil, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useBridge } from "@/engines/bridge/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { useSceneUrl } from "@/lib/scenes/blobs";
import { focusPosition } from "@/lib/scenes/geometry";
import { MAX_FILE_BYTES, MAX_SCENES, MAX_TOTAL_BYTES } from "@/lib/scenes/limits";
import { useScenes } from "@/lib/scenes/store";
import { customSceneId, type SceneErrorCode, type SceneMeta } from "@/lib/scenes/types";
import { SceneEditor } from "./SceneEditor";

const MB = 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm";

interface Problem {
  key: number;
  text: string;
}

/** The person's own pictures: add one (choose, drop or paste), pick it, edit it, delete it. */
export function CustomScenes({ sceneId }: { sceneId: string }) {
  const tt = useTranslations("room.panels.scenes.mine");
  const scenes = useScenes((s) => s.scenes);
  const add = useScenes((s) => s.add);
  const syncing = useScenes((s) => s.syncing);
  const unsynced = useScenes((s) => s.unsynced);
  const issue = useScenes((s) => s.issue);
  const signedIn = !!useSessionUser((s) => s.user);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const full = scenes.length >= MAX_SCENES;

  const take = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      setBusy(true);
      setSaid("");
      const results = await add(files);
      setBusy(false);
      const bad: Problem[] = [];
      results.forEach((r, i) => {
        if (r.ok) return;
        bad.push({
          key: Date.now() + i,
          text: tt(`errors.${r.code}` as `errors.${SceneErrorCode}`, {
            name: r.name,
            size: (files[i].size / MB).toFixed(1),
            max: r.code === "quota" ? MAX_TOTAL_BYTES / MB : r.code === "tooMany" ? MAX_SCENES : MAX_FILE_BYTES / MB,
          }),
        });
      });
      setProblems(bad);
      const good = results.filter((r) => r.ok).at(-1);
      if (good?.ok) {
        // the new picture becomes the backdrop at once
        useBridge.getState().setScene(customSceneId(good.id));
        setSaid(tt("added", { name: good.name.replace(/\.[a-z0-9]+$/i, "") }));
      }
    },
    [add, tt],
  );

  // a picture copied anywhere can be pasted here (not while typing in a field)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable='true']")) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void take(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [take]);

  const where = !signedIn ? "device" : syncing ? "syncing" : unsynced > 0 ? (issue === "server" ? "waiting" : "full") : "account";
  return (
    <section className="mb-4" aria-labelledby="mine-title">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 id="mine-title" className="text-xs text-muted-foreground">
          {tt("title")}
        </h3>
        {scenes.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{tt("count", { n: scenes.length, max: MAX_SCENES })}</span>}
      </div>
      <p className="mb-2 text-xs text-muted-foreground/80">{tt(`where.${where}` as "where.device", { n: unsynced })}</p>

      <div role="status" aria-live="polite" className="sr-only">
        {busy ? tt("adding") : said}
      </div>
      {problems.map((p) => (
        <div key={p.key} role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-foreground">
          <span className="min-w-0 flex-1">{p.text}</span>
          <Pressable aria-label={tt("dismiss")} className="-m-1 rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => setProblems((l) => l.filter((x) => x.key !== p.key))}>
            <X className="size-3.5" />
          </Pressable>
        </div>
      ))}

      <div className="grid grid-cols-2 gap-2">
        <FileDropzone accept={ACCEPT} multiple disabled={busy || full} onFiles={take} className="h-full min-h-[8.25rem] gap-1.5 rounded-[var(--radius-lg,0.75rem)] px-2 py-3">
          <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
          <span className="text-sm font-medium">{busy ? tt("adding") : tt("add")}</span>
          <span className="text-xs text-muted-foreground text-balance">{full ? tt("errors.tooMany", { max: MAX_SCENES }) : tt("addHint")}</span>
        </FileDropzone>
        {scenes.map((m) => (
          <SceneTile key={m.id} meta={m} selected={sceneId === customSceneId(m.id)} />
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground/80">{tt("accept", { max: MAX_FILE_BYTES / MB })}</p>
    </section>
  );
}

function SceneTile({ meta, selected }: { meta: SceneMeta; selected: boolean }) {
  const tt = useTranslations("room.panels.scenes.mine");
  const thumb = useSceneUrl(meta.id, "thumb");
  const remove = useScenes((s) => s.remove);
  const signedIn = !!useSessionUser((s) => s.user);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  return (
    <div className="group relative">
      <ChoiceCard
        selected={selected}
        onClick={() => useBridge.getState().setScene(customSceneId(meta.id))}
        media={
          thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumb}
              alt=""
              className="aspect-video object-cover"
              style={{ objectPosition: focusPosition(meta.focusX, meta.focusY), imageRendering: meta.pixelated ? "pixelated" : undefined }}
            />
          ) : (
            <span className="block aspect-video animate-pulse bg-muted" aria-hidden />
          )
        }
        title={meta.name}
        description={meta.animated || meta.kind === "video" ? tt("animated") : undefined}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <IconButton
            label={tt("edit", { name: meta.name })}
            icon={<Pencil className="size-3.5" />}
            className={cn(
              "absolute top-1.5 right-1.5 size-7 rounded-full bg-background/70 p-0 backdrop-blur hover:bg-background/90 [&>span]:grid [&>span]:place-items-center",
              "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 data-[state=open]:opacity-100",
            )}
          />
        </PopoverTrigger>
        <PopoverContent align="start" side="right" sideOffset={14} collisionPadding={12} className="w-72 bg-popover/95 p-3.5" aria-label={tt("editor.title")}>
          <SceneEditor
            meta={meta}
            onDelete={() => {
              setOpen(false);
              setAsking(true);
            }}
          />
        </PopoverContent>
      </Popover>
      <ConfirmModal
        isOpen={asking}
        variant="danger"
        title={tt("editor.deleteTitle", { name: meta.name })}
        message={tt("editor.deleteBody", { account: String(signedIn) })}
        confirmText={tt("editor.deleteConfirm")}
        cancelText={tt("editor.cancel")}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void remove(meta.id);
        }}
      />
    </div>
  );
}
