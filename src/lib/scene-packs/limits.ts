/*
 * What a scene pack may contain. The nine scenes it was sized for are the biggest known: one sheet is at most
 * 4000x2560 px and 670 KB, the nine together 2.5 MB. The caps leave room to grow and stop a hostile zip.
 */
export const PACK_LIMITS = {
  /** the .zip as uploaded */
  zipBytes: 64 * 1024 * 1024,
  /** files in the zip, pack.json and folders included */
  entries: 400,
  /** one file, uncompressed */
  fileBytes: 8 * 1024 * 1024,
  /** every file together, uncompressed */
  totalBytes: 64 * 1024 * 1024,
  /** a file over 64 KB may not expand more than this many times (PNG and WebP are already compressed) */
  ratio: 50,
  scenesPerPack: 40,
  /** scenes a site may hold in all, enabled or not */
  scenesInSite: 80,
  /** one side of a sheet, and all its pixels */
  imageSide: 16384,
  imagePixels: 40_000_000,
} as const;
