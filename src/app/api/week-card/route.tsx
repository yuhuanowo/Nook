import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";

/*
 * Weekly report card (PLAN §G). The browser keeps the study data, so it sends
 * the week's numbers in the query; this only draws them over the scene you
 * used most. 1200×630 so it previews well when shared.
 */

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

async function cjkFont(text: string): Promise<ArrayBuffer | null> {
  try {
    // no browser user-agent → Google serves TTF, which the image renderer can read (it can't read woff2)
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@700&text=${encodeURIComponent(text)}`)).text();
    const url = /src: url\(([^)]+)\) format\('(?:opentype|truetype|woff2?)'\)/.exec(css)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

const fmt = (min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h} 小時 ${m} 分` : `${h} 小時`) : `${m} 分鐘`;
};

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  // minutes are the browser's to send: hold each to what a day / a week can have ("Infinity 小時" otherwise)
  const clampMin = (x: unknown, most: number) => Math.min(most, Math.max(0, Number(x) || 0));
  const days = (q.get("days") ?? "").split(",").map((x) => clampMin(x, 1440)).slice(0, 7);
  while (days.length < 7) days.unshift(0);
  const ends = q.get("end") ?? ""; // YYYY-MM-DD of the last day
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(ends) ? new Date(`${ends}T12:00:00`) : new Date();
  const streak = clampMin(q.get("streak"), 100_000);
  const subjects = (q.get("subjects") ?? "")
    .split("|")
    .filter(Boolean)
    .slice(0, 3)
    .map((x) => {
      const [name, min] = x.split("~");
      return { name: (name ?? "").slice(0, 12), min: clampMin(min, 7 * 1440) };
    });
  const scene = SPRITE_SCENES.find((s) => s.id === q.get("scene")) ?? SPRITE_SCENES[0];
  // read the scene from disk: fetching our own origin is blocked as SSRF, and this is faster anyway
  const bg = `data:image/png;base64,${(await readFile(join(process.cwd(), "public", scene.thumb))).toString("base64")}`;

  const total = days.reduce((a, b) => a + b, 0);
  const studied = days.filter((d) => d > 0).length;
  const max = Math.max(1, ...days);
  const labels = days.map((_, i) => WEEK[new Date(endDate.getTime() - (6 - i) * 86_400_000).getDay()]);

  const title = "這週在窩讀了";
  const text = `${title}${fmt(total)}天連續有讀科目窩Nook${labels.join("")}${subjects.map((s) => s.name + fmt(s.min)).join("")}0123456789`;
  const font = await cjkFont(text);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", fontFamily: "Noto Sans TC", color: "white" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg} alt="" width={1200} height={630} style={{ position: "absolute", inset: 0, objectFit: "cover", imageRendering: "pixelated" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(0,0,0,.72) 0%, rgba(0,0,0,.45) 55%, rgba(0,0,0,.15) 100%)" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", padding: "64px 72px", width: "100%" }}>
          <div style={{ display: "flex", fontSize: 30, opacity: 0.85 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 92, marginTop: 6, color: scene.light }}>{fmt(total)}</div>
          <div style={{ display: "flex", fontSize: 28, marginTop: 10, opacity: 0.85 }}>
            {`7 天裡有 ${studied} 天有讀${streak > 1 ? `，連續 ${streak} 天` : ""}`}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 18, marginTop: 44, height: 150 }}>
            {days.map((d, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <div style={{ width: 46, height: Math.max(6, (d / max) * 120), borderRadius: 8, background: i === 6 ? scene.light : "rgba(255,255,255,.75)" }} />
                <div style={{ display: "flex", fontSize: 22, opacity: 0.8 }}>{labels[i]}</div>
              </div>
            ))}
          </div>
          {subjects.length > 0 && (
            <div style={{ display: "flex", gap: 28, marginTop: 36, fontSize: 24, opacity: 0.9 }}>
              {subjects.map((s) => (
                <div key={s.name} style={{ display: "flex" }}>{`${s.name} ${fmt(s.min)}`}</div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", position: "absolute", right: 72, bottom: 56, fontSize: 28, opacity: 0.9 }}>窩 Nook</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: font ? [{ name: "Noto Sans TC", data: font, weight: 700, style: "normal" }] : undefined },
  );
}
