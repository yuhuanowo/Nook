/**
 * The names of the person's scenes, kept where plain code (the companion's tools, scene names for the
 * music card) can read them without importing the store. The store fills it in.
 */
import type { SceneMeta } from "./types";

let names: Pick<SceneMeta, "id" | "name">[] = [];

export const setCustomNames = (list: Pick<SceneMeta, "id" | "name">[]) => {
  names = list;
};
export const listCustomNames = () => names;
/** the name of "custom:<uuid>" (or its uuid), "" while unknown */
export const customSceneName = (sceneId: string) => {
  const id = sceneId.replace(/^custom:/, "");
  return names.find((n) => n.id === id)?.name ?? "";
};
