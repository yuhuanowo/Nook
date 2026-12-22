# Nook music library

Drop audio files in this folder and list them in `manifest.json`. The "曲庫" source plays them (shuffled) through the shared Web Audio graph.

Only add tracks whose licence allows redistribution: **CC0**, **CC-BY** (credit is shown in the player), or music you made yourself. Never add NC/ND or all-rights-reserved tracks.

## manifest.json

An array of entries. All fields except `mood` are required; entries missing a licence are rejected.

```json
[
  {
    "id": "artist-title",
    "title": "Track title",
    "artist": "Artist name",
    "url": "/music/artist-title.mp3",
    "license": "CC-BY 4.0",
    "source": "https://page-where-you-got-it.example/track",
    "mood": "chill"
  }
]
```

- `id` unique string. `url` starts with `/` (file in this folder) or `https://` (host must send CORS headers).
- `license`: e.g. `CC0`, `CC-BY 4.0`. `source`: the page for attribution.
- `mood` (optional): `chill` | `jazzy` | `sleepy`; the player prefers tracks matching the selected mood.
- Prefer mp3/ogg, ~128-192 kbps. Also add a CC-BY credit line to `CREDITS.md`.

Good sources: Free Music Archive (filter CC0/CC-BY), Pixabay Music (check its licence), Internet Archive, ccMixter.
