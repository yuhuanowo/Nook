/** One rule set for the device and the server, so what is accepted here is accepted there. */
export const MAX_SCENES = 30;
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 200 * 1024 * 1024;
/** stills are shrunk to this on the long side before they are kept */
export const MAX_EDGE = 2560;
export const THUMB_EDGE = 360;
export const MAX_THUMB_BYTES = 300 * 1024;
export const NAME_MAX = 40;
/** a client clock running ahead may not win every merge forever */
export const CLOCK_SLACK_MS = 60_000;
/** pictures this small are almost always pixel art; scaling them smoothly smears them */
export const PIXEL_ART_EDGE = 640;
