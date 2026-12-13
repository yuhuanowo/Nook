import type { SpriteScene } from "./types";

/*
 * Animated pixel art by 1041uuu, used in Nook with the artist's permission
 * (obtained by the project owner, 2026-12; non-commercial, credited).
 * Sheets are built from the original GIFs by scripts/build-1041.sh.
 */

const credit = (title: string) => ({
  title,
  author: "1041uuu",
  url: "https://www.tumblr.com/1041uuu",
  license: "經作者同意使用（非商業、需標示作者）" /* i18n: keep */,
});
const sheet = (id: string) => [{ id: "bg", src: `/scenes/${id}/sheet.png`, kind: "loop" as const }];
const thumb = (id: string) => `/scenes/${id}/thumb.png`;
const P = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[i * 2], y: xy[i * 2 + 1] }));

export const NIGHT_HIGHWAY: SpriteScene = {
  id: "night-highway",
  name: "高架橋夜景", // i18n: keep
  width: 250,
  height: 139,
  frameMs: 120,
  frameCount: 32,
  columns: 16,
  loop: [0, 31],
  depicts: "night",
  layers: sheet("night-highway"),
  hotspots: [
    { id: "lamp", x: 182, y: 36, label: "路燈（開關燈光）", action: "lamp" } /* i18n: keep */,
    { id: "tower", x: 94, y: 72, label: "晴空塔下的街（城市聲）", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "river", x: 120, y: 126, label: "河面", action: "sound", sound: "stream" } /* i18n: keep */,
    { id: "highway", x: 215, y: 92, label: "高架橋的車流", action: "sound", sound: "brown" } /* i18n: keep */,
  ],
  presence: P(22, 104, 60, 96, 128, 90, 160, 92, 196, 104, 232, 104, 76, 104, 210, 88, 110, 108, 44, 100),
  glows: [
    { x: 182, y: 35, r: 26, color: "255,170,150", strength: 0.26 },
    { x: 211, y: 3, r: 22, color: "255,190,150", strength: 0.22 },
    { x: 157, y: 61, r: 18, color: "255,200,150", strength: 0.2 },
  ],
  focus: { x: 125, y: 75 },
  focusPortrait: { x: 100, y: 75 },
  light: "#ffc89a",
  dim: 0.08,
  thumb: thumb("night-highway"),
  credit: credit("高架橋と夜景"), // i18n: keep (the artwork's original title)
};

export const SAKURA_CAT: SpriteScene = {
  id: "sakura-cat",
  name: "櫻花堤防", // i18n: keep
  width: 250,
  height: 144,
  frameMs: 130,
  frameCount: 128,
  columns: 16,
  loop: [0, 127],
  depicts: "day",
  season: "spring",
  layers: sheet("sakura-cat"),
  hotspots: [
    { id: "cat", x: 190, y: 126, label: "貓咪（開始專注）", action: "timer" } /* i18n: keep */,
    { id: "tree", x: 45, y: 40, label: "櫻花樹的風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "train", x: 150, y: 77, label: "電車與城市", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "sky", x: 205, y: 25, label: "麻雀", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: P(110, 82, 130, 84, 150, 80, 170, 82, 196, 76, 214, 70, 230, 72, 242, 80),
  focus: { x: 125, y: 80 },
  focusPortrait: { x: 150, y: 90 },
  light: "#ffb7cf",
  dim: 0.12,
  ink: { color: "#24485c", accent: "#c94f78" },
  thumb: thumb("sakura-cat"),
  credit: credit("桜と猫"), // i18n: keep (the artwork's original title)
};

export const SPRING_SKYTREE: SpriteScene = {
  id: "spring-skytree",
  name: "新綠與晴空塔", // i18n: keep
  width: 250,
  height: 144,
  frameMs: 110,
  frameCount: 32,
  columns: 16,
  loop: [0, 31],
  depicts: "day",
  season: "spring",
  layers: sheet("spring-skytree"),
  hotspots: [
    { id: "branch", x: 150, y: 45, label: "樹梢的風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "train", x: 100, y: 96, label: "電車與城市", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "leaves", x: 100, y: 50, label: "枝頭的鳥", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: P(20, 86, 45, 84, 70, 88, 95, 90, 120, 86, 145, 88, 170, 84, 200, 86),
  focus: { x: 125, y: 75 },
  focusPortrait: { x: 160, y: 75 },
  light: "#7fe0c4",
  dim: 0.12,
  ink: { color: "#2a4a66", accent: "#23866f" },
  thumb: thumb("spring-skytree"),
  credit: credit("新緑とスカイツリー"), // i18n: keep (the artwork's original title)
};

export const KOI_POND: SpriteScene = {
  id: "koi-pond",
  name: "錦鯉池", // i18n: keep
  width: 250,
  height: 144,
  frameMs: 160,
  frameCount: 16,
  columns: 16,
  loop: [0, 15],
  depicts: "any",
  season: "summer",
  // seen from above: rain streaks would fall the wrong way
  sheltered: true,
  layers: sheet("koi-pond"),
  hotspots: [
    { id: "water", x: 72, y: 72, label: "池水", action: "sound", sound: "stream" } /* i18n: keep */,
    { id: "reeds", x: 210, y: 55, label: "草叢的蟲", action: "sound", sound: "crickets" } /* i18n: keep */,
    { id: "surface", x: 150, y: 110, label: "落在池面的雨", action: "sound", sound: "rain" } /* i18n: keep */,
  ],
  presence: P(26, 41, 36, 42, 74, 37, 143, 4, 172, 6, 196, 4, 205, 84, 191, 105, 209, 88, 22, 28),
  focus: { x: 125, y: 72 },
  focusPortrait: { x: 80, y: 80 },
  light: "#ffab6e",
  dim: 0.04,
  thumb: thumb("koi-pond"),
  credit: credit("錦鯉"), // i18n: keep (the artwork's original title)
};

export const SNOW_DEER: SpriteScene = {
  id: "snow-deer",
  name: "雪地小鹿", // i18n: keep
  width: 250,
  height: 144,
  frameMs: 110,
  frameCount: 32,
  columns: 16,
  loop: [0, 31],
  depicts: "day",
  season: "winter",
  // it's already snowing in the art; no rain over it
  sheltered: true,
  layers: sheet("snow-deer"),
  hotspots: [
    { id: "water", x: 100, y: 118, label: "雪融的溪", action: "sound", sound: "stream" } /* i18n: keep */,
    { id: "snow", x: 60, y: 40, label: "雪地的風", action: "sound", sound: "wind" } /* i18n: keep */,
  ],
  presence: row(250, 132),
  focus: { x: 140, y: 70 },
  focusPortrait: { x: 175, y: 70 },
  light: "#cfe6ff",
  dim: 0.12,
  ink: { color: "#263f55", accent: "#3c6f9e" },
  thumb: thumb("snow-deer"),
  credit: credit("雪と鹿"), // i18n: keep (the artwork's original title)
};

export const RIVER_MORNING: SpriteScene = {
  id: "river-morning",
  name: "隅田川清晨", // i18n: keep
  width: 500,
  height: 288,
  frameMs: 120,
  frameCount: 64,
  columns: 8,
  loop: [0, 63],
  depicts: "dusk",
  layers: sheet("river-morning"),
  hotspots: [
    { id: "river", x: 250, y: 245, label: "隅田川", action: "sound", sound: "stream" } /* i18n: keep */,
    { id: "town", x: 120, y: 140, label: "街區（城市聲）", action: "sound", sound: "cafe" } /* i18n: keep */,
    { id: "sky", x: 180, y: 40, label: "清晨的鳥", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: P(55, 105, 100, 112, 160, 104, 230, 115, 290, 108, 330, 104, 420, 108, 470, 118, 200, 120, 360, 118),
  focus: { x: 250, y: 140 },
  focusPortrait: { x: 380, y: 140 },
  light: "#bfe3ff",
  dim: 0.2,
  thumb: thumb("river-morning"),
  credit: credit("隅田川の朝"), // i18n: keep (the artwork's original title)
};

export const MAPLE_EGRET: SpriteScene = {
  id: "maple-egret",
  name: "紅葉與白鷺", // i18n: keep
  width: 250,
  height: 144,
  frameMs: 110,
  frameCount: 64,
  columns: 16,
  loop: [0, 63],
  depicts: "any",
  season: "autumn",
  sheltered: true,
  layers: sheet("maple-egret"),
  hotspots: [
    { id: "water", x: 120, y: 60, label: "溪水", action: "sound", sound: "stream" } /* i18n: keep */,
    { id: "leaves", x: 40, y: 100, label: "落葉與風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "egret", x: 178, y: 70, label: "白鷺", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: P(24, 10, 84, 8, 140, 14, 196, 8, 236, 30, 18, 100, 60, 112, 230, 120, 200, 135, 120, 138),
  focus: { x: 165, y: 80 },
  focusPortrait: { x: 185, y: 80 },
  light: "#ff9f6b",
  dim: 0.05,
  thumb: thumb("maple-egret"),
  credit: credit("紅葉と白鷺"), // i18n: keep (the artwork's original title)
};

export const STADIUM_PATH: SpriteScene = {
  id: "stadium-path",
  name: "海邊小徑", // i18n: keep
  width: 250,
  height: 143,
  frameMs: 80,
  frameCount: 8,
  columns: 8,
  loop: [0, 7],
  depicts: "day",
  season: "autumn",
  layers: sheet("stadium-path"),
  hotspots: [
    { id: "grass", x: 40, y: 80, label: "芒草的風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "bush", x: 225, y: 115, label: "草叢的蟲", action: "sound", sound: "crickets" } /* i18n: keep */,
    { id: "sky", x: 60, y: 20, label: "遠處的鳥", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: P(86, 60, 100, 58, 115, 60, 130, 58, 145, 52, 170, 54, 190, 60, 210, 58),
  focus: { x: 125, y: 75 },
  focusPortrait: { x: 125, y: 75 },
  light: "#d8ef9a",
  dim: 0.12,
  ink: { color: "#26414f", accent: "#4f7f2c" },
  thumb: thumb("stadium-path"),
  credit: credit("海辺の道"), // i18n: keep (the artwork's original title)
};

export const OARAI_LIGHTHOUSE: SpriteScene = {
  id: "oarai-lighthouse",
  name: "大洗燈塔", // i18n: keep
  width: 250,
  height: 160,
  frameMs: 130,
  frameCount: 256,
  columns: 16,
  loop: [0, 255],
  depicts: "day",
  season: "summer",
  layers: sheet("oarai-lighthouse"),
  hotspots: [
    { id: "sea", x: 160, y: 135, label: "海浪", action: "sound", sound: "waves" } /* i18n: keep */,
    { id: "clouds", x: 40, y: 60, label: "海風", action: "sound", sound: "wind" } /* i18n: keep */,
    { id: "gull", x: 113, y: 14, label: "海鷗", action: "sound", sound: "birds" } /* i18n: keep */,
  ],
  presence: row(250, 120),
  focus: { x: 110, y: 80 },
  focusPortrait: { x: 140, y: 80 }, // the tower at the edge, the spray in the middle
  light: "#9fd2ff",
  dim: 0.12,
  ink: { color: "#1f3f62", accent: "#2a6fb6" },
  thumb: thumb("oarai-lighthouse"),
  credit: credit("大洗の灯台"), // i18n: keep (the artwork's original title)
};

/** a soft row of lights low in the frame when the art has no windows to use */
function row(w: number, y: number, n = 8) {
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(((i + 1) * w) / (n + 1)), y }));
}

export const SCENES_1041: SpriteScene[] = [NIGHT_HIGHWAY, RIVER_MORNING, SAKURA_CAT, SPRING_SKYTREE, OARAI_LIGHTHOUSE, KOI_POND, STADIUM_PATH, MAPLE_EGRET, SNOW_DEER];
