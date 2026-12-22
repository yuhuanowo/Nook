import { describe, expect, it } from "vitest";
import { AgentRequest } from "./protocol";
import { PAGE_TOOLS, PageResultSchema, SCENE_IDS, SOUND_IDS, isPageTool } from "./tool-specs";
import { SPRITE_SCENES } from "../../engines/scene/sprite/scenes";
import { z } from "zod";

const now = { now: "2026/12/12 21:30（週六）", tz: 480, page: "home", scene: "雨夜窗邊", timer: { phase: "focus", status: "idle", remainingMin: 25 } };
const request = (over: Record<string, unknown> = {}) => ({ threadId: "t1", message: { id: "m1", text: "hi" }, now, share: ["tasks"], ...over });

describe("AgentRequest", () => {
  it("accepts a turn with the now block and what is shared", () => {
    expect(AgentRequest.safeParse(request()).success).toBe(true);
    expect(AgentRequest.safeParse(request({ permission: "plan", think: "high", model: "qwen4-35b-a3b" })).success).toBe(true);
  });
  it("rejects an unknown share or permission", () => {
    expect(AgentRequest.safeParse(request({ share: ["passwords"] })).success).toBe(false);
    expect(AgentRequest.safeParse(request({ permission: "yolo" })).success).toBe(false);
  });
  it("limits images and message size", () => {
    const img = { mediaType: "image/png", data: "aGVsbG8=" };
    expect(AgentRequest.safeParse(request({ images: [img, img, img] })).success).toBe(true);
    expect(AgentRequest.safeParse(request({ images: [img, img, img, img] })).success).toBe(false);
    expect(AgentRequest.safeParse(request({ message: { id: "m", text: "a".repeat(4001) } })).success).toBe(false);
  });
  it("records a local command without a model turn", () => {
    expect(AgentRequest.safeParse(request({ local: "開始專注 25 分" })).success).toBe(true);
  });
});

describe("page tool specs", () => {
  it("knows every sprite scene and keeps sound ids stable", () => {
    expect([...SCENE_IDS].sort()).toEqual(SPRITE_SCENES.map((s) => s.id).sort());
    expect(SOUND_IDS).toContain("rain");
  });
  it("validates inputs with the same schema both ends use", () => {
    const add = z.object(PAGE_TOOLS.add_tasks.input);
    expect(add.safeParse({ tasks: [{ title: "微積分 5-2", estimate: 2, day: "2026-12-13" }] }).success).toBe(true);
    expect(add.safeParse({ tasks: [{ title: "", estimate: 2 }] }).success).toBe(false);
    expect(add.safeParse({ tasks: [{ title: "x", day: "tomorrow" }] }).success).toBe(false);
    expect(z.object(PAGE_TOOLS.reschedule.input).safeParse({ ids: ["a"], day: null }).success).toBe(true);
  });
  it("marks read tools with what they need shared", () => {
    expect((PAGE_TOOLS.get_exams as { reads?: string }).reads).toBe("exams");
    expect("reads" in PAGE_TOOLS.add_tasks).toBe(false);
    expect(isPageTool("get_today")).toBe(true);
    expect(isPageTool("remember")).toBe(false);
  });
  it("checks what the page answers", () => {
    expect(PageResultSchema.safeParse({ ok: true, result: { added: [] }, summary: "加了 0 項", undo: { kind: "delete_tasks", ids: [] } }).success).toBe(true);
    expect(PageResultSchema.safeParse({ ok: "yes" }).success).toBe(false);
  });
});
