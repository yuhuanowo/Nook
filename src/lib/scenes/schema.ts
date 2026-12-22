import { z } from "zod";
import { NAME_MAX } from "./limits";
import { UUID_RE } from "./types";

const unit = z.number().min(0).max(1);
const dim = z.number().int().min(1).max(20000);

/** what a device may say about a scene; everything the server can know itself (type, size, kind) it works out from the bytes */
export const NewSceneSchema = z.object({
  id: z.string().regex(UUID_RE),
  name: z
    .string()
    .trim()
    .min(1)
    .max(NAME_MAX * 2),
  width: dim,
  height: dim,
  light: z.string().regex(/^hsl\(\d{1,3} \d{1,3}% \d{1,3}%\)$|^#[0-9a-f]{6}$/i),
  brightness: unit,
  focusX: unit.default(0.5),
  focusY: unit.default(0.5),
  pixelated: z.boolean().default(false),
  dim: unit.default(0),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
});
export type NewScene = z.infer<typeof NewSceneSchema>;

export const EditSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(NAME_MAX * 2)
    .optional(),
  focusX: unit.optional(),
  focusY: unit.optional(),
  pixelated: z.boolean().optional(),
  dim: unit.optional(),
  updatedAt: z.number().finite(),
});
export type Edit = z.infer<typeof EditSchema>;
