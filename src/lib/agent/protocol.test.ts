import { describe, expect, it } from "vitest";
import { AgentRequest, ClientAction, SCENE_IDS, SOUND_IDS, StudyContext } from "./protocol";
import { SPRITE_SCENES } from "../../engines/scene/sprite/scenes";

const context = {
  now: "2026-12-06T10:00:00Z",
  scene: "rainy-window",
  timer: { phase: "focus", status: "running", remainingMin: 25 },
  focusMinutesToday: 50,
  streakDays: 3,
  tasks: [{ title: "read chapter 4", done: false, estimate: 2, pomodorosDone: 1, subject: null }],
  exams: [{ name: "midterm", inDays: 5 }],
  sounds: ["rain"],
};
const request = () => ({ messages: [{ role: "user", text: "hi" }], context: structuredClone(context) });
const image = (over: Partial<{ mediaType: string; data: string }> = {}) => ({ mediaType: "image/png", data: "aGVsbG8=", ...over });

describe("AgentRequest", () => {
  it("accepts a valid request", () => {
    expect(AgentRequest.safeParse(request()).success).toBe(true);
  });

  it("accepts optional images up to three", () => {
    const r = { ...request(), images: [image(), image({ mediaType: "image/jpeg" }), image({ mediaType: "image/webp" })] };
    expect(AgentRequest.safeParse(r).success).toBe(true);
  });

  it("rejects empty messages", () => {
    expect(AgentRequest.safeParse({ ...request(), messages: [] }).success).toBe(false);
  });

  it("accepts 20 messages and rejects 21", () => {
    const turn = { role: "user" as const, text: "x" };
    expect(AgentRequest.safeParse({ ...request(), messages: Array(20).fill(turn) }).success).toBe(true);
    expect(AgentRequest.safeParse({ ...request(), messages: Array(21).fill(turn) }).success).toBe(false);
  });

  it("rejects a message text longer than 4000 chars", () => {
    expect(AgentRequest.safeParse({ ...request(), messages: [{ role: "user", text: "a".repeat(4000) }] }).success).toBe(true);
    expect(AgentRequest.safeParse({ ...request(), messages: [{ role: "user", text: "a".repeat(4001) }] }).success).toBe(false);
  });

  it("rejects a role other than user or assistant", () => {
    expect(AgentRequest.safeParse({ ...request(), messages: [{ role: "system", text: "x" }] }).success).toBe(false);
  });

  it("rejects more than three images", () => {
    const r = { ...request(), images: Array(4).fill(image()) };
    expect(AgentRequest.safeParse(r).success).toBe(false);
  });

  it("rejects a wrong image mediaType", () => {
    expect(AgentRequest.safeParse({ ...request(), images: [image({ mediaType: "image/gif" })] }).success).toBe(false);
  });

  it("rejects oversized image data", () => {
    expect(AgentRequest.safeParse({ ...request(), images: [image({ data: "a".repeat(1_400_001) })] }).success).toBe(false);
    expect(AgentRequest.safeParse({ ...request(), images: [image({ data: "a".repeat(1_400_000) })] }).success).toBe(true);
  });

  it("rejects a request without context", () => {
    const { context: _c, ...rest } = request();
    expect(AgentRequest.safeParse(rest).success).toBe(false);
  });

  it("rejects a context with too many tasks", () => {
    const task = context.tasks[0];
    const bad = { ...request(), context: { ...context, tasks: Array(41).fill(task) } };
    expect(AgentRequest.safeParse(bad).success).toBe(false);
  });

  it("StudyContext rejects a missing timer", () => {
    const { timer: _t, ...rest } = context;
    expect(StudyContext.safeParse(rest).success).toBe(false);
  });
});

describe("ClientAction", () => {
  it("add_tasks accepts 1 to 10 tasks with estimates 1 to 8", () => {
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "a", estimate: 1 }] }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "a", estimate: 8 }] }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: Array(10).fill({ title: "a", estimate: 2 }) }).success).toBe(true);
  });

  it("add_tasks rejects estimate 0 and 9, an empty list, and more than 10 tasks", () => {
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "a", estimate: 0 }] }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "a", estimate: 9 }] }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [] }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: Array(11).fill({ title: "a", estimate: 2 }) }).success).toBe(false);
  });

  it("add_tasks rejects an empty title and a fractional estimate", () => {
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "", estimate: 2 }] }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "add_tasks", tasks: [{ title: "a", estimate: 1.5 }] }).success).toBe(false);
  });

  it("complete_task accepts a title and rejects an empty one", () => {
    expect(ClientAction.safeParse({ type: "complete_task", title: "read" }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "complete_task", title: "" }).success).toBe(false);
  });

  it("start_focus accepts no minutes, and 5 to 120 minutes", () => {
    expect(ClientAction.safeParse({ type: "start_focus" }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 5 }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 25 }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 120 }).success).toBe(true);
  });

  it("start_focus rejects minutes 3, 121 and fractions", () => {
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 3 }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 121 }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "start_focus", minutes: 25.5 }).success).toBe(false);
  });

  it("set_soundscape accepts known sounds with volumes 0 to 1", () => {
    const all = Object.fromEntries(SOUND_IDS.map((id) => [id, 0.3]));
    expect(ClientAction.safeParse({ type: "set_soundscape", sounds: all }).success).toBe(true);
  });

  // regression: zod 4's z.record(z.enum(...)) is exhaustive and rejected partial mixes (now partialRecord)
  it("set_soundscape accepts a partial mix such as { rain: 0.5 }", () => {
    expect(ClientAction.safeParse({ type: "set_soundscape", sounds: { rain: 0.5 } }).success).toBe(true);
  });

  it("set_soundscape rejects volume above 1, negative volume, and unknown sounds", () => {
    expect(ClientAction.safeParse({ type: "set_soundscape", sounds: { rain: 1.01 } }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "set_soundscape", sounds: { rain: -0.1 } }).success).toBe(false);
    expect(ClientAction.safeParse({ type: "set_soundscape", sounds: { thunderstorm: 0.5 } }).success).toBe(false);
  });

  it("set_scene accepts a known scene id and rejects an unknown one", () => {
    expect(ClientAction.safeParse({ type: "set_scene", sceneId: "koi-pond" }).success).toBe(true);
    expect(ClientAction.safeParse({ type: "set_scene", sceneId: "unknown-scene" }).success).toBe(false);
  });

  it("rejects an unknown action type", () => {
    expect(ClientAction.safeParse({ type: "delete_everything" }).success).toBe(false);
  });
});

describe("scene and sound ids", () => {
  it("SCENE_IDS matches the ids in SPRITE_SCENES", () => {
    const sprite = SPRITE_SCENES.map((s) => s.id).sort();
    expect(new Set(SPRITE_SCENES.map((s) => s.id)).size).toBe(SPRITE_SCENES.length);
    expect([...SCENE_IDS].sort()).toEqual(sprite);
  });

  it("SOUND_IDS has no duplicates", () => {
    expect(new Set(SOUND_IDS).size).toBe(SOUND_IDS.length);
  });
});
