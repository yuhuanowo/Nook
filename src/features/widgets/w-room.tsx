"use client";

import { useFixedVolume } from "@/features/music/useFixedVolume";
import { useMemo, useState } from "react";
import * as SunCalc from "suncalc";
import {
  Heart,
  ListMusic,
  LocateFixed,
  MapPin,
  Music2,
  Pause,
  Play,
  Quote,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Sunrise,
  Sunset,
  Users,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from "lucide-react";
import { Button, IconButton, Progress, Slider, cn, toast } from "@yuhuanowo/yunui";
import { useBridge } from "@/engines/bridge/store";
import { defaultLocation } from "@/engines/bridge/derive";
import type { SoundId } from "@/engines/bridge/types";
import { YOUTUBE_STATIONS, useMusic } from "@/engines/music";
import type { Mood } from "@/engines/music/types";
import { platformName } from "@/engines/music/sources/links";
import { MusicBars } from "@/features/music/MusicBars";
import { playback, playbackProgress, useNowPlayingInfo } from "@/features/music/nowPlaying";
import { useSpotifyAuth } from "@/features/music/spotify-auth";
import { SOUND_META, soundName } from "@/features/mixer/sounds";
import { setSound } from "@/features/mixer/actions";
import { QUOTES, hhmm, quote } from "@/features/room/copy";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { useWeatherPlaceInfo } from "@/features/scene/WeatherSettings";
import { requestBrowserLocation, useGeoPermission } from "@/lib/weather/useWeatherSync";
import { useRoomLive } from "@/features/rooms/store";
import { useNow } from "@/lib/useNow";
import type { Forecast } from "@/lib/weather/forecast";
import { Caption, WEEK_KEYS, type BodyProps, type WT } from "./parts";
import { CardCover } from "@/features/music/CoverBackdrop";
import { useCached } from "@/lib/cache";
import type { SizeKey } from "./store";
import { Empty, Hero, Meta, TINT, wmo } from "./kit";
import { BrandTile } from "@yuhuanowo/yunui/patterns";
import { LINK_BRAND } from "@/features/music/brand";
import { useLocale, useTranslations } from "next-intl";

/* ================= weather ================= */

/** Hourly + daily forecast for where you are: last copy at once, refreshed every half hour (shared). */
function useForecast(lat: number, lon: number): Forecast | null {
  const key = `site.forecast:${lat.toFixed(1)},${lon.toFixed(1)}`;
  const { value } = useCached<Forecast | null>(
    key,
    () => fetch(`/api/weather/forecast?lat=${lat}&lon=${lon}`).then((r) => (r.ok ? (r.json() as Promise<Forecast | null>).then((d) => d ?? undefined) : undefined)),
    { maxAge: 30 * 60_000, every: 30 * 60_000 },
  );
  // an older copy: drop the hours already past (and the whole thing once none are left)
  const hour = Math.floor(useNow(60_000) / 3_600_000);
  return useMemo(() => {
    if (!value) return null;
    const hourly = value.hourly.filter((h) => h.t >= (hour - 1) * 3_600_000);
    const d = new Date(hour * 3_600_000);
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const daily = value.daily.filter((x) => x.day >= today);
    return hourly.length && daily.length ? { hourly, daily } : null;
  }, [value, hour]);
}

export function WeatherBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const w = useBridge((s) => s.weather);
  const location = useBridge((s) => s.location);
  const where = useWeatherPlaceInfo();
  const geo = useGeoPermission();
  const openWeather = () => useRoomUi.getState().setSettings(true, "scene");
  const place = where.name;
  const hour12 = useRoomPrefs((s) => s.hour12);
  const now = useNow(60_000);
  const loc = location ?? defaultLocation();
  const fc = useForecast(loc.lat, loc.lon);
  const f = opts.unit === "f";
  const deg = (c: number) => Math.round(f ? (c * 9) / 5 + 32 : c);
  const code = w?.code ?? fc?.hourly[0]?.code ?? 0;
  const isDay = w?.isDay ?? true;
  const { label, Icon } = wmo(code, isDay);
  const today = fc?.daily[0];
  const thisHour = fc?.hourly.find((h) => h.t <= now && now < h.t + 3_600_000) ?? fc?.hourly[0];
  const nowTemp = w ? w.tempC : thisHour ? thisHour.temp : null;
  const hour = Math.floor(now / 3_600_000);
  const sun = useMemo(() => SunCalc.getTimes(new Date(hour * 3_600_000), loc.lat, loc.lon), [hour, loc.lat, loc.lon]);
  const head = (
    <div className="flex min-w-0 flex-col">
      {/* where this is, and how Nook knows: located, picked, or only a guess from the time zone */}
      <p
        className="flex min-w-0 items-center gap-1 text-sm font-semibold"
        title={where.how === "gps" ? tt("weather.gpsTitle") : where.how === "search" ? tt("weather.pickedTitle") : tt("weather.guessTitle")}
      >
        {where.how === "gps" ? (
          <LocateFixed className="size-3.5 shrink-0" aria-label={tt("weather.gpsTitle")} />
        ) : where.how === "search" ? (
          <MapPin className="size-3.5 shrink-0" aria-label={tt("weather.pickedTitle")} />
        ) : null}
        <span className="truncate">{place}</span>
        {where.how === "guess" &&
          (size === "s" ? (
            <Button size="sm" variant="outline" className="nook-widget-ctl h-4 shrink-0 rounded-full px-1.5 text-[10px] font-normal" title={tt("weather.guessHint")} onClick={openWeather}>
              {tt("weather.guess")}
            </Button>
          ) : geo === "denied" ? (
            // the browser said no: asking again does nothing, so offer the city search instead
            <span className="ml-1 flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-muted-foreground">
              {tt("weather.denied")}
              <Button size="sm" variant="secondary" className="nook-widget-ctl h-6 gap-1 px-2 text-[11px] font-normal" onClick={openWeather}>
                <MapPin className="size-3" />
                {tt("weather.pickCity")}
              </Button>
            </span>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              className="nook-widget-ctl ml-1 h-6 shrink-0 gap-1 px-2 text-[11px] font-normal"
              onClick={() =>
                void requestBrowserLocation().then((ok) => {
                  // denied now shows on the widget itself (沒允許定位 · 選城市); this covers a timeout
                  if (!ok) toast.info(tt("weather.noLocation"), tt("weather.noLocationHint"));
                })
              }
            >
              <LocateFixed className="size-3" />
              {tt("weather.useLocation")}
            </Button>
          ))}
      </p>
      {/* now: the live reading, else this hour's forecast (it often arrives first); with neither yet, a quiet placeholder, not a dash beside real data */}
      {nowTemp != null ? (
        <Hero className={cn("mt-0.5 font-light", size === "l" ? "text-[46px]" : size === "m" ? "text-[38px]" : "text-[44px]")}>{`${deg(nowTemp)}°`}</Hero>
      ) : (
        <span aria-label={tt("weather.loading")} className={cn("mt-2 block animate-pulse rounded-lg bg-tile", size === "m" ? "h-9 w-16" : "h-10 w-20")} />
      )}
    </div>
  );
  const condition = (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{tt(`wmo.${label}`)}</span>
      </p>
      {today && <p className="text-xs text-muted-foreground tabular-nums">{tt("weather.highLow", { hi: deg(today.max), lo: deg(today.min) })}</p>}
    </div>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col justify-between">
        {head}
        {condition}
      </div>
    );
  const hours = (fc?.hourly ?? []).slice(0, 6);
  const hourly = (
    <ul className="grid grid-cols-6 gap-1 text-center">
      {hours.map((h, i) => {
        const g = wmo(h.code, h.isDay);
        return (
          <li key={h.t} className="flex flex-col items-center gap-[3px]" aria-label={`${tt(`wmo.${g.label}`)}${h.pop >= 30 ? tt("weather.precip", { pct: h.pop }) : ""}`}>
            <span className="text-[10px] leading-none text-muted-foreground tabular-nums">
              {i === 0 ? tt("weather.now") : hour12 ? `${new Date(h.t).getHours() % 12 || 12}${new Date(h.t).getHours() < 12 ? "a" : "p"}` : tt("weather.hour", { n: new Date(h.t).getHours() })}
            </span>
            <span className="relative">
              <g.Icon className="size-4" aria-hidden />
              {h.pop >= 50 && <span className="absolute -right-1.5 -bottom-1 text-[8px] font-semibold text-sky-200 tabular-nums">{Math.round(h.pop / 10) * 10}</span>}
            </span>
            <span className="text-[13px] leading-none font-medium tabular-nums">{deg(h.temp)}°</span>
          </li>
        );
      })}
      {hours.length === 0 && <li className="col-span-6 text-xs text-muted-foreground">{tt("weather.fetching")}</li>}
    </ul>
  );
  if (size === "m")
    return (
      <div className="flex h-full flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          {head}
          <div className="pt-1 text-right">{condition}</div>
        </div>
        {hourly}
      </div>
    );
  // large: + six days with the temperature range bar (iOS Weather)
  const days = (fc?.daily ?? []).slice(0, 5);
  const lo = Math.min(...days.map((d) => d.min));
  const hi = Math.max(...days.map((d) => d.max));
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        {head}
        <div className="pt-1 text-right">{condition}</div>
      </div>
      {hourly}
      <ul className="flex flex-col gap-0.5 border-t border-white/15 pt-1.5">
        {days.map((d, i) => {
          const g = wmo(d.code);
          return (
            <li key={d.day} className="grid h-5 grid-cols-[2.5rem_1.25rem_2rem_1fr_2rem] items-center gap-2 text-[13px]">
              <span className="font-medium">{i === 0 ? tt("weather.today") : tt("clock.dayCaption", { w: tt(`week.${WEEK_KEYS[new Date(d.day + "T00:00").getDay()]}`) })}</span>
              <g.Icon className="size-4" aria-label={tt(`wmo.${g.label}`)} />
              <span className="text-right text-xs text-muted-foreground tabular-nums">{deg(d.min)}°</span>
              <span className="relative h-1.5 rounded-full bg-black/20">
                <span
                  className="absolute inset-y-0 rounded-full bg-gradient-to-r from-sky-300 via-amber-200 to-orange-400"
                  style={{ left: `${((d.min - lo) / Math.max(1, hi - lo)) * 100}%`, right: `${100 - ((d.max - lo) / Math.max(1, hi - lo)) * 100}%` }}
                />
              </span>
              <span className="text-xs tabular-nums">{deg(d.max)}°</span>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto flex justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Sunrise className="size-3.5" aria-hidden />
          {sun.sunrise ? hhmm(sun.sunrise.getTime(), hour12) : "—"}
        </span>
        {w && (
          <span className="flex items-center gap-1">
            <Wind className="size-3.5" aria-hidden />
            {Math.round(w.wind * 15)} m/s
          </span>
        )}
        <span className="flex items-center gap-1">
          <Sunset className="size-3.5" aria-hidden />
          {sun.sunset ? hhmm(sun.sunset.getTime(), hour12) : "—"}
        </span>
      </div>
    </div>
  );
}

/* ================= now playing ================= */

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** Where the song is: a slider you can drag when the player allows seeking, else a plain bar. */
function SongProgress({ seekable, compact }: { seekable: boolean; compact?: boolean }) {
  const tt = useTranslations("widgets");
  useNow(1000);
  const p = playbackProgress();
  const [drag, setDrag] = useState<number | null>(null);
  if (!p) return null;
  const at = drag ?? p.position;
  return (
    <div className={cn(!compact && "space-y-0.5")}>
      {seekable && !compact ? (
        <Slider
          label={tt("music.position")}
          value={[at]}
          max={Math.max(1, p.duration)}
          step={1}
          onValueChange={([v]) => setDrag(v)}
          onValueCommit={([v]) => {
            playback.seek(v);
            setDrag(null);
          }}
          size="sm"
        />
      ) : (
        <Progress value={(at / p.duration) * 100} label={tt("music.position")} className="h-1" />
      )}
      {!compact && (
        <div className="flex justify-between text-[10px] text-muted-foreground tabular-nums">
          <span>{mmss(at)}</span>
          <span>-{mmss(Math.max(0, p.duration - at))}</span>
        </div>
      )}
    </div>
  );
}

const MOODS: Mood[] = ["chill", "jazzy", "piano", "sleepy", "ambient", "bossa", "chiptune"];
const chip = (on: boolean) => cn("h-7 shrink-0 rounded-full px-2.5 text-xs font-normal", on && "font-medium");

/** While generated music or a station plays: switch the style / the station right on the widget. */
function MusicChoices() {
  const tt = useTranslations("widgets");
  const source = useMusic((s) => s.source);
  const mood = useMusic((s) => s.mood);
  const station = useMusic((s) => s.youtubeStation);
  if (source === "generative")
    return (
      <div
        className="nook-widget-ctl -mx-4 flex gap-1 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-24px),transparent)] [scrollbar-width:none]"
        role="group"
        aria-label={tt("music.styles")}
      >
        {MOODS.map((m) => (
          <Button key={m} size="sm" variant={m === mood ? "primary" : "secondary"} aria-pressed={m === mood} className={chip(m === mood)} onClick={() => useMusic.getState().setMood(m)}>
            {tt(`music.moods.${m}`)}
          </Button>
        ))}
      </div>
    );
  if (source === "youtube")
    return (
      <div
        className="nook-widget-ctl -mx-4 flex gap-1 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-24px),transparent)] [scrollbar-width:none]"
        role="group"
        aria-label={tt("music.stations")}
      >
        {YOUTUBE_STATIONS.map((st) => (
          <Button
            key={st.id}
            size="sm"
            variant={st.id === station ? "primary" : "secondary"}
            aria-pressed={st.id === station}
            className={chip(st.id === station)}
            onClick={() => useMusic.getState().setYoutubeStation(st.id)}
          >
            {st.name.replace("Lofi Girl · ", "").replace(" radio", "")}
          </Button>
        ))}
      </div>
    );
  return null;
}

const openSpotify = () => {
  localStorage.setItem("nook.music.tab", "spotify");
  useRoomUi.getState().openPanel("music");
};
const startSource = async (src: "generative" | "youtube") => {
  await useMusic.getState().setSource(src);
  const msg = await useMusic.getState().play();
  if (msg) toast.info(msg);
};

/** Nothing playing: start something right here (generated, a station, your Spotify), and what you played lately. */
function StartMusic({ size }: { size: SizeKey }) {
  const tt = useTranslations("widgets");
  const spotify = useSpotifyAuth((x) => x.signedIn);
  const recent = useMusic((s) => s.recentLinks);
  const choices = [
    { key: "gen", label: tt("music.generate"), Icon: Sparkles, go: () => void startSource("generative") },
    { key: "yt", label: tt("music.lofi"), Icon: Radio, go: () => void startSource("youtube") },
    { key: "sp", label: spotify ? tt("music.yourSpotify") : tt("music.connectSpotify"), short: tt("music.spotifyShort"), Icon: ListMusic, go: openSpotify },
  ];
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Music2}>{tt("music.title")}</Caption>
        <p className="nook-empty mt-auto text-sm font-semibold">{tt("music.idle")}</p>
        <div className="nook-widget-ctl mt-2 flex justify-between">
          {choices.map((c) => (
            <IconButton key={c.key} label={c.label} icon={<c.Icon />} onClick={c.go} className="size-9 rounded-xl bg-tile [&_svg]:size-4" />
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <Caption icon={Music2}>{tt("music.title")}</Caption>
      {size === "l" && recent.length > 0 && (
        <ul className="nook-widget-ctl mt-2 flex min-h-0 flex-col gap-0.5 overflow-hidden">
          <li className="px-1 text-xs text-muted-foreground">{tt("music.recent")}</li>
          {recent.slice(0, 4).map((x) => (
            <li key={x.url}>
              <Button size="sm" variant="ghost" className="h-8 w-full justify-start gap-2 px-1.5 font-normal" onClick={() => void useMusic.getState().playLink(x.url)}>
                <BrandTile brand={LINK_BRAND[x.platform]} size={20} />
                <span className="truncate">{x.title ?? x.url.replace(/^https:\/\/(www\.)?/, "")}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{platformName(x.platform)}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="nook-empty my-auto">
        <p className="text-sm font-semibold">{tt("music.startTitle")}</p>
        {size === "l" && <Meta>{tt("music.startHint")}</Meta>}
        <div className="nook-widget-ctl mt-2 grid grid-cols-3 gap-1.5">
          {choices.map((c) => (
            <Button key={c.key} size="sm" variant="secondary" className="h-9 min-w-0 gap-1.5 px-2 text-xs" onClick={c.go} title={c.label}>
              <c.Icon className="size-4 shrink-0" />
              <span className="truncate">{c.short ?? c.label}</span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MusicBody({ size, look }: BodyProps) {
  const body = <MusicContent size={size} />;
  // like the player card: the cover, blurred, behind it (only in the widget's own look)
  return look === "auto" || look === undefined ? <MusicBackdrop>{body}</MusicBackdrop> : body;
}

function MusicBackdrop({ children }: { children: React.ReactNode }) {
  const now = useNowPlayingInfo();
  return (
    <>
      <span className="pointer-events-none absolute -inset-4">
        <CardCover src={now?.artwork} />
      </span>
      <div className="relative h-full">{children}</div>
    </>
  );
}

function MusicContent({ size }: { size: SizeKey }) {
  const tt = useTranslations("widgets");
  // the same answer the players and the system's Now Playing use: Nook's music, YouTube, Spotify (here or on another device)
  const now = useNowPlayingInfo();
  const fixed = useFixedVolume();
  const volume = useMusic((s) => s.volume);
  if (!now) return <StartMusic size={size} />;
  const cover = (px: number) => (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-xl bg-muted shadow-sm" style={{ width: px, height: px }}>
      {now.artwork ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={now.artwork} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <Music2 className="size-1/3 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
  const bars = now.playing && (
    <span className="h-3.5 w-5 text-primary" aria-hidden>
      <MusicBars count={4} playing live={now.local} />
    </span>
  );
  const ib = (big?: boolean) => (big ? "size-10 [&_svg]:size-5" : "size-8 [&_svg]:size-4");
  const like = async () => {
    if (!(await playback.like())) toast.info(tt("music.relink"), tt("music.relinkHint"));
  };
  const controls = (big?: boolean) => (
    <div className="nook-widget-ctl flex items-center gap-0.5">
      {big && now.can.shuffle && (
        <IconButton label={now.shuffle ? tt("music.unshuffle") : tt("music.shuffle")} icon={<Shuffle />} pressed={!!now.shuffle} onClick={() => playback.shuffle()} className={ib()} />
      )}
      {now.can.prev && <IconButton label={tt("music.prev")} icon={<SkipBack className="fill-current" />} onClick={() => playback.prev()} className={ib(big)} />}
      <IconButton
        label={now.playing ? tt("music.pause") : tt("music.play")}
        icon={now.playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
        onClick={() => playback.toggle()}
        className={ib(big)}
      />
      {now.can.next && <IconButton label={tt("music.next")} icon={<SkipForward className="fill-current" />} onClick={() => playback.next()} className={ib(big)} />}
      {big && now.can.shuffle && (
        <IconButton
          label={[tt("music.repeatAll"), tt("music.repeatOne"), tt("music.repeatOff")][now.repeat ?? 0]}
          icon={now.repeat === 2 ? <Repeat1 /> : <Repeat />}
          pressed={(now.repeat ?? 0) > 0}
          onClick={() => playback.repeat()}
          className={ib()}
        />
      )}
      {now.can.like && (
        <IconButton
          label={now.liked ? tt("music.unlike") : tt("music.like")}
          icon={<Heart className={now.liked ? "fill-current text-primary" : undefined} />}
          pressed={!!now.liked}
          onClick={() => void like()}
          className={ib()}
        />
      )}
    </div>
  );
  const head = (
    <div className="flex items-center justify-between gap-2">
      <Caption icon={Music2}>{now.source}</Caption>
      {bars}
    </div>
  );

  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between">
          {cover(52)}
          {bars}
        </div>
        <p className="mt-auto truncate text-sm font-semibold">{now.title}</p>
        <Meta>{now.artist}</Meta>
        <div className="mt-1.5 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SongProgress seekable={false} compact />
          </div>
          <IconButton
            label={now.playing ? tt("music.pause") : tt("music.play")}
            icon={now.playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
            onClick={() => playback.toggle()}
            className="nook-widget-ctl -my-1 -mr-1.5 size-8 [&_svg]:size-4"
          />
        </div>
      </div>
    );
  if (size === "m")
    return (
      <div className="flex h-full items-center gap-4">
        {cover(112)}
        <div className="flex min-w-0 flex-1 flex-col gap-1 self-stretch">
          {head}
          <div className="min-w-0">
            <p className="truncate text-[15px] leading-snug font-semibold">{now.title}</p>
            <Meta>{now.artist}</Meta>
          </div>
          <div className="mt-auto">
            <SongProgress seekable={now.can.seek} />
          </div>
          <div className="-ml-1.5">{controls()}</div>
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-2.5">
      {head}
      <div className="flex items-center gap-3">
        {cover(96)}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-base leading-snug font-semibold">{now.title}</p>
          <Meta className="mt-0.5">{now.artist}</Meta>
        </div>
      </div>
      <SongProgress seekable={now.can.seek} />
      <div className="flex justify-center">{controls(true)}</div>
      <MusicChoices />
      <div className="nook-widget-ctl mt-auto flex items-center gap-2">
        <IconButton
          label={volume > 0 ? tt("music.mute") : tt("music.unmute")}
          icon={volume > 0 ? <Volume2 /> : <VolumeX />}
          onClick={() => useMusic.getState().setVolume(volume > 0 ? 0 : 0.6)}
          className="size-8 [&_svg]:size-4"
        />
        {fixed ? (
          <span className="flex-1" />
        ) : (
          <Slider label={tt("music.volume")} value={[Math.round(volume * 100)]} max={100} step={1} onValueChange={([v]) => useMusic.getState().setVolume(v / 100)} size="sm" />
        )}
        <Button size="sm" variant="ghost" className="h-8 shrink-0 px-2 text-xs" onClick={() => useRoomUi.getState().openPanel("music")}>
          {tt("music.change")}
        </Button>
      </div>
    </div>
  );
}

/* ================= soundscape ================= */

const FAVOURITES: SoundId[] = ["rain", "fire", "cafe", "wind", "waves", "brown"];
const ALL_SOUNDS: SoundId[] = [
  "rain",
  "thunder",
  "fire",
  "wind",
  "stream",
  "waves",
  "birds",
  "crickets",
  "cafe",
  "keyboard",
  "pages",
  "pencil",
  "clock",
  "library",
  "city",
  "train",
  "fan",
  "white",
  "pink",
  "brown",
];

export function SoundsBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const mt = useTranslations("mixer");
  const mix = useBridge((s) => s.mix);
  const soundOn = useBridge((s) => s.soundOn);
  const ids = size === "l" ? ALL_SOUNDS.slice(0, 8) : size === "s" ? FAVOURITES.slice(0, 4) : FAVOURITES;
  const active = (Object.entries(mix) as [SoundId, number][]).filter(([, v]) => v > 0.005);
  const playing = Object.entries(mix).filter(([, v]) => v > 0.005).length;
  const toggle = (id: SoundId) => {
    const b = useBridge.getState();
    if ((b.mix[id] ?? 0) > 0.005) {
      const { [id]: _, ...rest } = b.mix;
      b.setMix(rest);
    } else {
      b.setVolume(id, 0.4);
      if (!b.soundOn) setSound(true);
    }
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <Caption icon={Waves}>{playing && soundOn ? tt("sounds.count", { n: playing }) : tt("sounds.title")}</Caption>
        <IconButton
          label={soundOn ? tt("sounds.muteAll") : tt("sounds.unmute")}
          icon={soundOn ? <Volume2 /> : <VolumeX />}
          onClick={() => setSound(!soundOn)}
          className="nook-widget-ctl -my-1.5 -mr-2 size-7 [&_svg]:size-3.5"
        />
      </div>
      {/* large: how loud each playing sound is */}
      {size === "l" && (
        <ul className="nook-widget-ctl mt-2 flex flex-col gap-1">
          {active.slice(0, 3).map(([id, v]) => {
            const meta = SOUND_META[id];
            return (
              <li key={id} className="flex items-center gap-2">
                <meta.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="w-12 shrink-0 truncate text-xs">{soundName(mt, id)}</span>
                <Slider
                  size="sm"
                  label={tt("sounds.levelLabel", { name: soundName(mt, id) })}
                  value={[Math.round(v * 100)]}
                  max={100}
                  step={1}
                  onValueChange={([x]) => useBridge.getState().setVolume(id, Math.max(0.01, x / 100))}
                />
              </li>
            );
          })}
          {active.length === 0 && <li className="text-xs text-muted-foreground">{tt("sounds.hint")}</li>}
          {active.length > 3 && <li className="text-xs text-muted-foreground">{tt("sounds.more", { n: active.length - 3 })}</li>}
        </ul>
      )}
      <div className={cn("nook-widget-ctl mt-auto grid gap-1.5", size === "l" ? "grid-cols-4" : size === "s" ? "grid-cols-2" : "grid-cols-6")}>
        {ids.map((id) => {
          const meta = SOUND_META[id];
          const on = (mix[id] ?? 0) > 0.005;
          return (
            <Button
              key={id}
              size="sm"
              variant="ghost"
              aria-pressed={on}
              aria-label={soundName(mt, id)}
              title={soundName(mt, id)}
              onClick={() => toggle(id)}
              className={cn(
                "h-auto min-h-0 flex-col gap-1 rounded-2xl px-0 text-[11px] font-normal transition-colors",
                size === "m" ? "aspect-square" : "py-2.5",
                on ? "text-white hover:text-white" : "bg-foreground/8 text-foreground/85 hover:bg-foreground/14",
                on && !soundOn && "opacity-60",
              )}
              style={on ? { background: TINT } : undefined}
            >
              <meta.icon className="size-[18px]" />
              {size !== "m" && soundName(mt, id)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/* ================= study together ================= */

const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export function TogetherBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  const room = useRoomLive((s) => s.room);
  if (!room)
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Users}>{tt("together.title")}</Caption>
        <Empty
          icon={Users}
          compact={size === "s"}
          action={
            <Button size="sm" variant="secondary" onClick={() => useRoomUi.getState().openPanel("together")}>
              <Users className="size-4" />
              {tt("together.open")}
            </Button>
          }
        >
          {size === "s" ? tt("together.emptyS") : tt("together.emptyL")}
        </Empty>
      </div>
    );
  const focusing = room.members.filter((m) => m.state === "focus");
  const avatar = (m: (typeof room.members)[number], px: number) => (
    <span
      key={m.id}
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2"
      style={{ width: px, height: px, fontSize: px * 0.42, background: `hsl(${hue(m.name)} 45% 45%)`, ["--tw-ring-color" as string]: m.state === "focus" ? TINT : "transparent" }}
      title={m.name}
    >
      {m.name.slice(0, 1)}
    </span>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col">
        <Caption icon={Users}>{tt("together.room", { code: room.code })}</Caption>
        <div className="mt-auto flex -space-x-2">{room.members.slice(0, 4).map((m) => avatar(m, 32))}</div>
        <Hero className="mt-2 text-[22px]">{tt("together.people", { n: room.members.length })}</Hero>
        <Meta>{tt("together.focusing", { n: focusing.length })}</Meta>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between">
        <Caption icon={Users}>{tt("together.room", { code: room.code })}</Caption>
        <Meta>{tt("together.focusingOf", { n: focusing.length, total: room.members.length })}</Meta>
      </div>
      <ul className="mt-auto grid grid-cols-2 gap-x-3 gap-y-2">
        {room.members.slice(0, 4).map((m) => (
          <li key={m.id} className="flex min-w-0 items-center gap-2">
            {avatar(m, 30)}
            <span className="min-w-0">
              <span className="block truncate text-sm">{m.name}</span>
              <span className="block text-[11px] text-muted-foreground tabular-nums">
                {m.state === "focus" ? tt("together.stateFocus") : m.state === "break" ? tt("together.stateBreak") : m.state === "paused" ? tt("together.statePaused") : tt("together.stateOnline")} ·{" "}
                {tt("together.minutes", { n: Math.round(m.todayMs / 60_000) })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================= quote ================= */

export function QuoteBody({ size }: BodyProps) {
  const tt = useTranslations("widgets");
  useLocale(); // the line is read in the room's language
  const now = useNow(3_600_000);
  const d = new Date(now);
  const base = (d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % QUOTES.length;
  const [shift, setShift] = useState(0);
  const text = quote(base + shift);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <Quote className="size-6 opacity-60" style={{ color: TINT }} aria-hidden />
        {size !== "s" && <IconButton label={tt("quote.next")} icon={<RefreshCw />} onClick={() => setShift((n) => n + 1)} className="nook-widget-ctl -my-1 -mr-2 size-7 [&_svg]:size-3.5" />}
      </div>
      <p className={cn("mt-auto font-semibold tracking-tight", size === "s" ? "line-clamp-4 text-[17px] leading-snug" : "line-clamp-3 text-[22px] leading-snug")}>{text}</p>
      <Meta className="mt-1.5">{tt("quote.title")}</Meta>
    </div>
  );
}

/* ================= breathe ================= */

type PatternId = "box" | "relax";
type Step = { kind: "in" | "hold" | "out"; s: number; scale: number };
const PATTERNS: Record<PatternId, { steps: Step[] }> = {
  box: {
    steps: [
      { kind: "in", s: 4, scale: 1 },
      { kind: "hold", s: 4, scale: 1 },
      { kind: "out", s: 4, scale: 0.55 },
      { kind: "hold", s: 4, scale: 0.55 },
    ],
  },
  relax: {
    steps: [
      { kind: "in", s: 4, scale: 1 },
      { kind: "hold", s: 7, scale: 1 },
      { kind: "out", s: 8, scale: 0.55 },
    ],
  },
};
/** the patterns for the widget's "方式" option (names in the catalogue: patterns.<id>) */
export const BREATH_CHOICES = [
  { value: "box", label: (t: WT) => t("patterns.box") },
  { value: "relax", label: (t: WT) => t("patterns.relax") },
];

export function BreatheBody({ size, opts }: BodyProps) {
  const tt = useTranslations("widgets");
  const pattern: PatternId = opts.pattern === "relax" ? "relax" : "box";
  const p = PATTERNS[pattern];
  const stepWord = (k: Step["kind"]) => tt(`breathe.${k}`);
  const [since, setSince] = useState<number | null>(null);
  const now = useNow(since ? 250 : 60_000);
  const cycle = p.steps.reduce((n, x) => n + x.s, 0);
  let step = p.steps[0];
  let left = step.s;
  if (since) {
    let t = ((now - since) / 1000) % cycle;
    for (const x of p.steps) {
      if (t < x.s) {
        step = x;
        left = Math.ceil(x.s - t);
        break;
      }
      t -= x.s;
    }
  }
  const px = size === "s" ? 92 : size === "m" ? 104 : 190;
  const circle = (
    <div className="relative grid place-items-center" style={{ width: px, height: px }}>
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `radial-gradient(circle, color-mix(in srgb, ${TINT} 70%, white) 0%, color-mix(in srgb, ${TINT} 45%, transparent) 60%, transparent 72%)`,
          transform: `scale(${since ? step.scale : 0.7})`,
          transition: `transform ${since ? step.s : 0.6}s ${step.kind === "hold" ? "linear" : "cubic-bezier(.45,0,.55,1)"}`,
        }}
        aria-hidden
      />
      <span className="relative text-center">
        <span className="block text-sm font-semibold">{since ? stepWord(step.kind) : tt("breathe.ready")}</span>
        {since && <span className="block text-xs text-muted-foreground tabular-nums">{left}</span>}
      </span>
    </div>
  );
  const button = (
    <Button size="sm" variant={since ? "secondary" : "primary"} className="nook-widget-ctl" onClick={() => setSince(since ? null : Date.now())}>
      {since ? tt("breathe.stop") : tt("breathe.start")}
    </Button>
  );
  if (size === "s")
    return (
      <div className="flex h-full flex-col items-center justify-between" role="timer" aria-live="polite" aria-label={since ? stepWord(step.kind) : tt("breathe.title")}>
        {circle}
        {button}
      </div>
    );
  return (
    <div
      className={cn("flex h-full gap-4", size === "l" ? "flex-col items-center justify-center text-center" : "items-center")}
      role="timer"
      aria-live="polite"
      aria-label={since ? stepWord(step.kind) : tt("breathe.title")}
    >
      {circle}
      <div className={cn("flex min-w-0 flex-col gap-1.5", size === "l" ? "items-center" : "flex-1")}>
        <Caption icon={Wind}>{tt("breathe.title")}</Caption>
        <p className="text-sm font-medium">{tt(`patterns.${pattern}`)}</p>
        <Meta>{since ? tt("breathe.following", { step: stepWord(step.kind) }) : tt("breathe.hint")}</Meta>
        <div className="mt-1">{button}</div>
      </div>
    </div>
  );
}
