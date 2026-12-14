export type SceneKind = "image" | "video";

/** What is known about one custom scene (the bytes live apart). The wire format is the same. */
export interface SceneMeta {
  id: string;
  name: string;
  kind: SceneKind;
  mime: string;
  thumbMime: string;
  width: number;
  height: number;
  size: number;
  thumbSize: number;
  animated: boolean;
  /** the picture's own light colour (hsl) and how bright it is overall, 0..1 */
  light: string;
  brightness: number;
  /** the part that must stay visible when the picture is cropped, 0..1 from the top-left */
  focusX: number;
  focusY: number;
  pixelated: boolean;
  /** extra shade over the whole picture, 0..1 */
  dim: number;
  deleted: boolean;
  createdAt: number;
  updatedAt: number;
}

/** the fields a person can change after adding */
export type SceneEdit = Partial<Pick<SceneMeta, "name" | "focusX" | "focusY" | "pixelated" | "dim">>;

export const CUSTOM_PREFIX = "custom:";
export const isCustomScene = (id: string) => id.startsWith(CUSTOM_PREFIX);
export const customSceneId = (uuid: string) => CUSTOM_PREFIX + uuid;
export const customUuid = (sceneId: string) => sceneId.slice(CUSTOM_PREFIX.length);

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** why a file or a scene was refused; the text for each is in the catalogue (room.panels.scenes.errors) */
export type SceneErrorCode = "type" | "svg" | "tooBig" | "tooMany" | "quota" | "decode" | "storage" | "server";
