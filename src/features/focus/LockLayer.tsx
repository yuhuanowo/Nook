"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, HoldButton } from "@yuhuanowo/yunui";
import { useTimer } from "@/features/timer/store";
import { fmtAway } from "@/features/stats/recorder";
import { GUIDE_KEY, giveUp, releaseLock, restoreLock, returnToLock, useLock } from "./lock";

/** What a locked focus shows over the room: the lock's own bar, the note on coming back, and (iPhone / iPad) the way to a real lock. */
export function LockLayer() {
  const t = useTranslations("lock");
  const locked = useLock((s) => s.locked);
  const leaves = useLock((s) => s.leaves);
  const lastAway = useLock((s) => s.lastAwayMs);
  const outOfFs = useLock((s) => s.outOfFullscreen);
  const paused = useTimer((s) => s.status === "paused");
  const stopwatch = useTimer((s) => s.mode === "stopwatch");
  const guide = useLock((s) => s.guide);
  // a lock on when the page went away comes back; leaving the room (another page) ends it
  useEffect(() => {
    restoreLock();
    return () => releaseLock({ keep: true });
  }, []);
  const setGuide = (open: boolean) => useLock.setState({ guide: open });

  if (!locked) return null;
  const back = lastAway != null || outOfFs;
  return (
    <>
      {back && (
        <div
          role="status"
          className="nook-lock-note pointer-events-auto fixed inset-x-0 top-[18%] z-40 mx-auto w-[min(360px,calc(100vw-32px))] rounded-3xl border border-white/15 bg-black/60 p-5 text-center text-white backdrop-blur-xl"
        >
          <p className="text-base font-medium">{lastAway != null ? t("away", { dur: fmtAway(lastAway) }) : t("outOfFullscreen")}</p>
          {lastAway != null && <p className="mt-1 text-sm text-white/65">{t("awayCount", { n: leaves })}</p>}
          <Button className="mt-4" onClick={() => void returnToLock()}>
            {t("return")}
          </Button>
        </div>
      )}
      <div className="nook-ui nook-lock-keep pointer-events-auto fixed inset-x-0 bottom-[calc(var(--bar-bottom)+8px)] z-30 flex justify-center px-4">
        <div className="nook-pill flex items-center gap-2 rounded-full border border-white/12 bg-black/45 py-1.5 pr-1.5 pl-4 text-sm text-white backdrop-blur-xl">
          <Lock className="size-4 text-white/70" aria-hidden />
          <span>{t("locked")}</span>
          {leaves > 0 && <span className="text-white/55 tabular-nums">· {t("leaves", { n: leaves })}</span>}
          {paused && (
            <Button size="sm" variant="secondary" className="ml-1 rounded-full" onClick={() => useTimer.getState().start()}>
              {t("resume")}
            </Button>
          )}
          {/* a stopwatch has no planned end: holding ends it and keeps the time; a countdown is given up */}
          <HoldButton size="sm" variant="ghost" className="ml-1 rounded-full" duration={3000} onHold={giveUp} aria-description={t(stopwatch ? "endHint" : "giveUpHint")}>
            {t(stopwatch ? "end" : "giveUp")}
          </HoldButton>
        </div>
      </div>
      <Dialog open={guide} onOpenChange={setGuide}>
        <DialogContent closeLabel={t("close")}>
          <DialogHeader>
            <DialogTitle>{t("guide.title")}</DialogTitle>
            <DialogDescription>{t("guide.body")}</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-(--text-secondary)">
            <li>{t("guide.step1")}</li>
            <li>{t("guide.step2")}</li>
            <li>{t("guide.step3")}</li>
          </ol>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                localStorage.setItem(GUIDE_KEY, "1");
                setGuide(false);
              }}
            >
              {t("guide.dontShow")}
            </Button>
            <Button onClick={() => setGuide(false)}>{t("guide.ok")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
