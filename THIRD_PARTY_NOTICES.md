# Third-party notices

## Paper Shaders

The generated backdrops (場景 → 生成的背景) are drawn with Paper Shaders' MeshGradient:
`@paper-design/shaders` and `@paper-design/shaders-react` 0.0.84, by the Paper team
(https://github.com/paper-design/shaders), licensed under the Apache License 2.0.
Used unmodified as npm dependencies. The full licence text is in
[licenses/paper-shaders-Apache-2.0.txt](licenses/paper-shaders-Apache-2.0.txt); their NOTICE follows.

```
Paper Shaders
Copyright 2026 Paper

Powered by Paper Shaders:
https://shaders.paper.design
```

## LXGW WenKai Mono TC

The clock's "LXGW WenKai" face is a subset of LXGW WenKai Mono TC (regular and bold), by LXGW
(https://github.com/lxgw/LxgwWenkaiTC), licensed under the SIL Open Font License 1.1. The files in
`public/fonts/` are subsets of the original fonts made for this project. The full licence text is in
[licenses/LXGW-WenKai-OFL-1.1.txt](licenses/LXGW-WenKai-OFL-1.1.txt).

## Ministry of Education dictionary (via 萌典)

Chinese words on flashcards are looked up in 萌典 (https://www.moedict.tw), which serves the Ministry of
Education's 《重編國語辭典修訂本》, © 中華民國教育部, licensed under CC BY-ND 3.0 TW
(https://creativecommons.org/licenses/by-nd/3.0/tw/). Definitions are shown as published, unedited, with the
source named on the card. English words are looked up in the Free Dictionary API (https://dictionaryapi.dev).

## Noto Sans TC

PDFs the companion makes and the weekly card are set in Noto Sans TC (regular and bold), by Google and Adobe
(https://github.com/google/fonts/tree/main/ofl/notosanstc), licensed under the SIL Open Font License 1.1. The files
in `server-assets/fonts/` are static instances of the variable font, subset to Big5 and common symbols, made for
this project. The full licence text is in [licenses/NotoSansTC-OFL-1.1.txt](licenses/NotoSansTC-OFL-1.1.txt).

## MathJax

Formulas in the PDFs are drawn by MathJax (`mathjax-full` 3.2.2, https://github.com/mathjax/MathJax-src), licensed
under the Apache License 2.0. Used unmodified as an npm dependency; the licence is in its package.

## mathml2omml

Formulas in the Word files the companion makes are turned into Word equations with `mathml2omml` 0.5.0, by
Fidus Writer (https://github.com/fiduswriter/mathml2omml), licensed under the GNU Lesser General Public License
v3.0 or later. Used unmodified as an npm dependency, which anyone can replace with another build of it. The full
licence text is in [licenses/mathml2omml-LGPL-3.0.txt](licenses/mathml2omml-LGPL-3.0.txt).

## OpenCC

The table that puts stray Simplified characters into Traditional ones (`src/lib/agent/traditional-table.ts`) is made from
the dictionaries of OpenCC (https://github.com/BYVoid/OpenCC), licensed under the Apache License 2.0.

## Weather data

Live weather comes from the Central Weather Administration's open data (Taiwan, when `CWA_API_KEY` is set) or from
Open-Meteo (https://open-meteo.com), whose data is licensed under CC BY 4.0. Settings → 場景與天氣 names the source of
the weather being shown.

Music is credited in `public/music/CREDITS.md`.
