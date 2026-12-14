# Scene packs

[中文版](scene-packs_zhtw.md)

A scene pack adds full-quality animated pixel scenes to one site without putting the art in the repository or the Docker image. An admin imports a `.zip` in `/admin` → Content & storage → Site scenes. Nothing is needed to run Nook: with no packs the room has its five built-in scenes and the generated backdrops.

Scenes keep the id they have in the pack ("night-highway"), so a person who had one chosen gets it back as soon as it is imported; until then they see the default scene and their choice is left alone.

## A pack

```
pack.zip
├── pack.json
└── night-highway/
    ├── sheet.png        every frame in a grid (columns × rows of width × height)
    └── thumb.png        a 16:9 still for the picker (the nine are 640×360)
```

`pack.json`:

```json
{
  "format": 1,
  "name": "My pack",
  "scenes": [
    {
      "id": "night-highway",
      "names": { "zh-TW": "高架橋夜景", "en": "Elevated road at night" },
      "width": 250, "height": 139,
      "frameMs": 120, "frameCount": 32, "columns": 16, "loop": [0, 31],
      "depicts": "night",
      "layers": [{ "id": "bg", "src": "night-highway/sheet.png", "kind": "loop" }],
      "hotspots": [
        { "id": "lamp", "x": 182, "y": 36, "label": { "zh-TW": "路燈", "en": "Street lamp" }, "action": "lamp" },
        { "id": "river", "x": 120, "y": 126, "label": { "zh-TW": "河面", "en": "River" }, "action": "sound", "sound": "stream" }
      ],
      "presence": [{ "x": 22, "y": 104 }],
      "glows": [{ "x": 182, "y": 35, "r": 26, "color": "255,170,150", "strength": 0.26 }],
      "light": "#ffc89a", "dim": 0.08,
      "thumb": "night-highway/thumb.png",
      "focus": { "x": 125, "y": 75 }, "focusPortrait": { "x": 100, "y": 75 },
      "credit": { "author": "Artist", "url": "https://example.com/artist", "title": "Original title",
                  "licence": { "zh-TW": "…", "en": "Used with permission" } }
    }
  ]
}
```

A scene is the same thing as the engine's own scene definition (`src/engines/scene/sprite/types.ts`), written down as data:

| Field | Meaning |
|---|---|
| `id` | lowercase letters, digits and `-`; 2–40 characters; not a built-in id |
| `names`, hotspot `label` | text in **both** `zh-TW` and `en` |
| `width`, `height` | one frame in pixels (16–1024) |
| `frameMs`, `frameCount`, `columns` | frame time, number of frames, frames per row of the sheet (default: one row) |
| `loop`, `thunder` | inclusive frame ranges of the idle loop and of a lightning strike |
| `depicts` | `night`, `day`, `dusk` or `any`; other times of day get a gentle grade |
| `season` | optional: `spring`, `summer`, `autumn`, `winter` |
| `layers` | 1–24: `id`, `src`, `kind` (`static` / `loop` / `thunder`), optional `blend`, `depth`, `rain` (1–3), `light` |
| `hotspots` | up to 12: `lamp`, `window`, `tasks`, `timer`, or `sound` with a `sound` id Nook has |
| `presence`, `glows` | where other people appear; warm light pools |
| `light`, `ink`, `dim` | the room's light colour; dark type colours for pale art; shade 0–0.6 |
| `thumb`, `focus`, `focusPortrait` | the picker still; the centre of interest (and on a phone) |
| `credit` | `author`, `url` (https, shown as a link, never fetched), optional `title` and `licence` in both languages |
| `sheltered`, `season` | no rain drawn over this art; the picker's grouping |

A sheet is `width × columns` by `height × rows` pixels. A `static` layer may be a single frame. The importer checks the real size of every picture.

## What is refused

The format is strict: unknown fields, text in one language only, coordinates outside the picture, and scene ids that repeat are errors. There is no code, no remote URL for a picture, no SVG.

- Pictures are **PNG or WebP**, still, and their type is read from the bytes, not the name.
- File names stay inside the pack: no `..`, no absolute paths, no backslashes. A file the manifest doesn't use is an error.
- Limits (the nine 1041uuu scenes are the biggest known: a sheet of 4000×2560 px and 670 KB, 2.2 MB in all):

| | Limit |
|---|---|
| the zip | 64 MB |
| files in it | 400 |
| one file, unpacked | 8 MB |
| all files, unpacked | 64 MB |
| a picture | 16384 px a side, 40 million pixels |
| a file over 64 KB | may not expand more than 50× |
| scenes per pack / in a site | 40 / 80 |

Sizes are read from the zip's directory and enforced while unpacking, so a zip that lies about its size is stopped, not unpacked.

## Tools

```
node scripts/scene-pack.mjs build <folder> <out.zip>   # check the folder, then zip it (the same bytes every time)
node scripts/scene-pack.mjs check <pack.zip>           # the checks the import runs, plus a summary
```

Both need Node 22.18 or newer. They run the server's own checks, so a pack that passes `check` imports.

## On the site

- `/admin` → Content & storage → Site scenes: import (importing a pack whose scene ids exist already updates those scenes), show or hide, move up or down, delete. Every change is in the audit log.
- Everyone gets the list from `GET /api/site-scenes` (cached, with an ETag); the room opens with the last list this device saw and swaps in the new one.
- Pictures are at `/api/site-scenes/file/<sha-256 of the bytes>`: public, immutable, served with the type read from the bytes and `nosniff`. The service worker keeps them, so they work offline.
- Migration `0017_site_scenes` creates `site_scenes` and `site_scene_files`.
