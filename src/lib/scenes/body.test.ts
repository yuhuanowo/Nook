import { describe, expect, it } from "vitest";
import { readCappedForm } from "./body";

/** a request whose body arrives in 4 KB pieces, like a real upload */
async function upload(form: FormData, headers: Record<string, string> = {}) {
  const src = new Request("http://x/api/scenes", { method: "POST", body: form });
  const bytes = new Uint8Array(await src.arrayBuffer());
  const type = src.headers.get("content-type")!;
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, at + 4096));
      at += 4096;
    },
  });
  return new Request("http://x/api/scenes", { method: "POST", body, duplex: "half", headers: { "content-type": type, ...headers } } as RequestInit);
}

const big = () => {
  const f = new FormData();
  f.set("file", new Blob([new Uint8Array(50_000)]), "f");
  return f;
};

describe("readCappedForm", () => {
  it("reads a form within the cap", async () => {
    const f = new FormData();
    f.set("a", "1");
    const out = await readCappedForm(await upload(f), 10_000);
    expect(out).toBeInstanceOf(FormData);
    expect((out as FormData).get("a")).toBe("1");
  });
  it("refuses a declared size over the cap without reading", async () => {
    expect(await readCappedForm(await upload(big(), { "content-length": "50000" }), 10_000)).toBe("too-big");
  });
  it("stops at the cap by counting what arrives, whatever content-length says", async () => {
    expect(await readCappedForm(await upload(big(), { "content-length": "10" }), 10_000)).toBe("too-big");
  });
  it("is null for something that is not a form", async () => {
    expect(await readCappedForm(new Request("http://x", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }), 100)).toBeNull();
  });
});
