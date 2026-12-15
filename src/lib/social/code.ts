/** Codes people read aloud or type: no 0/O, 1/I/L. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function makeCode(len = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Accept what people actually type: lower case, spaces, dashes. */
export function normaliseCode(input: string) {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** Monday 00:00 of the week containing `now`, in the caller's offset (minutes east of UTC). */
export function weekStart(now: number, offsetMin: number) {
  const local = new Date(now + offsetMin * 60_000);
  const day = (local.getUTCDay() + 6) % 7; // 0 = Monday
  local.setUTCHours(0, 0, 0, 0);
  return local.getTime() - day * 86_400_000 - offsetMin * 60_000;
}
