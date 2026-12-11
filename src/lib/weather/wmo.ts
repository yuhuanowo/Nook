import type { PrecipKind } from "@/engines/bridge/types";

export interface WmoInfo {
  precip: { kind: PrecipKind; intensity: number };
  /** 0..1 typical cloud cover implied by the code (hint when no measurement) */
  cloud: number;
  /** 0..1 fog implied by the code */
  fog: number;
}

const none = (cloud: number, fog = 0): WmoInfo => ({
  precip: { kind: "none", intensity: 0 },
  cloud,
  fog,
});
const p = (kind: PrecipKind, intensity: number, cloud: number): WmoInfo => ({
  precip: { kind, intensity },
  cloud,
  fog: 0,
});

/** WMO weather interpretation codes (WW) as used by Open-Meteo. */
export function wmoToInfo(code: number): WmoInfo {
  switch (code) {
    case 0:
      return none(0.05);
    case 1:
      return none(0.2);
    case 2:
      return none(0.5);
    case 3:
      return none(0.9);
    case 45:
    case 48:
      return none(0.85, code === 48 ? 0.9 : 0.8);
    case 51:
      return p("drizzle", 0.2, 0.85);
    case 53:
      return p("drizzle", 0.4, 0.88);
    case 55:
      return p("drizzle", 0.6, 0.92);
    case 56:
      return p("drizzle", 0.45, 0.9);
    case 57:
      return p("drizzle", 0.65, 0.92);
    case 61:
      return p("rain", 0.3, 0.85);
    case 63:
      return p("rain", 0.6, 0.92);
    case 65:
      return p("rain", 0.9, 0.97);
    case 66:
      return p("rain", 0.5, 0.9);
    case 67:
      return p("rain", 0.8, 0.95);
    case 71:
      return p("snow", 0.3, 0.85);
    case 73:
      return p("snow", 0.6, 0.92);
    case 75:
      return p("snow", 0.9, 0.97);
    case 77:
      return p("snow", 0.25, 0.8);
    case 80:
      return p("rain", 0.35, 0.8);
    case 81:
      return p("rain", 0.65, 0.9);
    case 82:
      return p("rain", 0.95, 0.95);
    case 85:
      return p("snow", 0.4, 0.85);
    case 86:
      return p("snow", 0.8, 0.95);
    case 95:
      return p("storm", 0.7, 0.95);
    case 96:
      return p("storm", 0.85, 0.97);
    case 99:
      return p("storm", 1, 1);
    default:
      return none(0.5);
  }
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
