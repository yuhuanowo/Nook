import type { SoundId } from "../../bridge/types";
import type { RecipeFactory } from "../kit";
import { birds } from "./birds";
import { cafe } from "./cafe";
import { crickets } from "./crickets";
import { fire } from "./fire";
import { keyboard } from "./keyboard";
import { brown, pink, white } from "./noise-colors";
import { pages } from "./pages";
import { fan } from "./fan";
import { train } from "./train";
import { city } from "./city";
import { library } from "./library";
import { clock } from "./clock";
import { pencil } from "./pencil";
import { rain } from "./rain";
import { stream } from "./stream";
import { thunder } from "./thunder";
import { waves } from "./waves";
import { wind } from "./wind";

export const RECIPES: Record<SoundId, RecipeFactory> = {
  rain,
  thunder,
  fire,
  waves,
  wind,
  stream,
  birds,
  crickets,
  cafe,
  keyboard,
  pages,
  pencil,
  clock,
  library,
  city,
  train,
  fan,
  white,
  pink,
  brown,
};
