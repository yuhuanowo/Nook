import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { gatewayFetch, nookCreds, ownCreds } from "./creds";

// a stand-in for something inside the network (a database, a metadata service) that answers on loopback
let server: Server;
let base = "";
let lastBody = "";
let lastType = "";
beforeAll(async () => {
  server = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      lastBody = b;
      lastType = req.headers["content-type"] ?? "";
      res.end("inside");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((done) => server.close(() => done())));
afterEach(() => vi.unstubAllEnvs());

describe("gatewayFetch", () => {
  it("never lets a student's own gateway address reach inside the network", async () => {
    vi.stubEnv("NOOK_CALDAV_ALLOW_PRIVATE", "");
    await expect(gatewayFetch(`${base}/v1/models`, {}, ownCreds("u1", base, "k"))).rejects.toThrow();
  });

  it("calls the site's own gateway as the operator set it", async () => {
    const r = await gatewayFetch(`${base}/v1/models`, {}, nookCreds());
    expect(await r.text()).toBe("inside");
  });

  it("sends a form to an own gateway with its boundary, so the gateway can read it", async () => {
    vi.stubEnv("NOOK_CALDAV_ALLOW_PRIVATE", "1"); // test setups only: lets the guard reach this loopback stand-in
    const form = new FormData();
    form.append("model", "whisper-1");
    form.append("file", new Blob(["RIFF"]), "a.wav");
    const r = await gatewayFetch(`${base}/v1/audio/transcriptions`, { method: "POST", body: form }, ownCreds("u1", base, "k"));
    expect(r.status).toBe(200);
    const boundary = /boundary=(.+)$/.exec(lastType)?.[1];
    expect(boundary).toBeTruthy();
    expect(lastBody).toContain(`--${boundary}`);
    expect(lastBody).toContain('name="model"');
    expect(lastBody).toContain("whisper-1");
  });
});
