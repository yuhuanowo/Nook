# The companion (讀書夥伴): a real agent

[中文版](COMPANION_zhtw.md)

The first version was one LLM call per message. It got the transcript and a snapshot of today, and could fire one-way actions at the page. It saw nothing it did, it could not look anything up, it forgot everything between visits except a few hand-written facts, and it never spoke unless spoken to. That is a chatbot with buttons, not a companion. This document is the design of what replaces it.

## What "companion" means here

Someone studying next to you who:

1. **Knows you.** Your subjects, exams, habits, what you said last week, how the last session went. It remembers without being told to.
2. **Acts and checks.** When it adds tasks or starts a timer, it sees what actually happened and carries on from there. It can look things up (your week, a subject's hours, the notes you wrote) instead of guessing.
3. **Notices.** It speaks up at the right moments, not constantly: a session just ended, a break ran long, an exam is close and nothing is planned, the evening review, a streak about to break. It can always be told to be quieter.
4. **Keeps a plan.** It works towards goals over days (exam prep), not message by message. It adjusts the plan when you fall behind and says so plainly.
5. **Is one presence.** The same conversation follows you across devices. What it did and why is visible and undoable.

## Architecture

```
browser                                         server
───────                                         ──────
CompanionSheet (UI)                             /api/agent            (SSE: one run)
  thread, composer, nudges                        └ runAgent()         Agent SDK loop, maxTurns ~12
tool bridge  ◀── tool_call ───────────────────────  tools: read + act + memory + plan
             ─── POST /api/agent/tool ──────────▶   awaits the page's result (timeout 15 s)
observer (events → nudge requests)               /api/agent/nudge     decides whether to speak
                                                  /api/agent/threads   threads + messages (Postgres)
                                                  distill()            after a thread goes quiet
```

### 1. Agent loop (server, `src/lib/agent/`)

- The Claude Agent SDK `query()` with Nook's MCP tools only, `maxTurns` about 12, streaming text, thinking and tool steps as today.
- **Two-way tools through a bridge.** Every tool call is sent to the page as `tool_call {runId, id, name, input}`. The page runs it against its local data (Dexie, the stores) and POSTs the real result to `/api/agent/tool`. The server handler awaits that result, with a timeout and an error if the page went away, and returns it to the model. This works signed out too, because the data lives in the browser.
- **The conversation lives on the server** for signed-in users: `companion_threads` and `companion_messages`, holding text, tool steps and nudges. A run gets the thread id and the new message; the server builds the prompt from:
  - the stored history, compacted (see memory);
  - the profile;
  - relevant episodes;
  - the active plan;
  - a small "now" block (time, page, timer).

  Signed out, the browser keeps the thread locally and sends it, as now.

### 2. Tools

| Kind | Tools |
|---|---|
| Read | `get_today` (tasks, timer, minutes, streak), `get_tasks {from,to,subject?}`, `get_sessions {from,to}` → minutes by day and subject, plus notes, `get_exams`, `get_subjects`, `get_room` (scene, sounds, page, widgets) |
| Act | `add_tasks`, `update_task` (rename, estimate, day, subject), `complete_task`, `reschedule {ids, day}`, `start_focus {minutes?, taskId?}`, `pause_timer`, `set_soundscape`, `set_scene`, `add_exam`, `set_alarm`, `pin_note` |
| Plan | `get_plan`, `save_plan {goal, until, days[{day, items[{subject, minutes, taskIds?}]}]}`, `mark_plan_progress` |
| Memory | `remember {key, value, kind: fact/preference/goal}`, `forget`, `recall {query}` (search episodes and facts) |
| Talk | `ask_choice` (as now), `set_followup {at, why}` (it may come back to you later, e.g. "after this session, ask how chapter 5 went") |

Every act tool returns what really happened (ids, the new state, or why it failed). The UI shows each act as a step with **復原** (undo), and undo is itself a bridge call.

### 3. Memory

- **Profile:** facts, preferences and goals, kept as key/value with a kind and timestamps. Written by the agent with `remember` during a conversation, and by distillation.
- **Episodes:** a short summary of each thread, or each day of a long thread. Each records what was discussed, decided and promised, and the mood. Stored with the thread.
- **Distillation:** when a thread has been quiet for about 20 minutes, or on the next visit, a fast-model pass:
  1. writes the episode summary;
  2. updates the profile (adds, corrects, expires stale facts);
  3. records open promises as follow-ups.
- **Recall:** the prompt always carries the profile and the last 3 episodes. `recall` searches older episodes by keyword: Postgres full-text, no vector database needed.
- Everything is visible and erasable in 設定 → 帳號 → 讀書夥伴記得的事 (facts, episodes, the plan).

### 4. Noticing (nudges)

- **Observer (browser):** turns room events into candidate moments:
  - focus session finished (with its note);
  - break over by more than 5 minutes;
  - first open of the day;
  - 21:00 review if anything was studied;
  - an exam within 7 days with no plan;
  - a streak at risk after 20:00;
  - a due follow-up;
  - a task finished from the plan.
- **Gate (server, `/api/agent/nudge`):** rules first:
  - the user's level: 安靜 (off), 偶爾 (default), 常常;
  - at most one nudge per 30 minutes, none while you type or during a running focus session;
  - no nudges at night unless asked;
  - a daily cap.

  Then the fast model writes one or two sentences, may attach one suggested action (a chip such as "開始下一個 25 分"), and may decide to stay silent.
- **Delivery:** a small bubble next to the companion's dock icon (a person beside you, not a notification banner). It fades after a while and stays in the thread as a nudge. Tapping it opens the thread with the context chip ("剛專注完 25 分 · 微積分").

### 5. Routing

- **Local:** obvious commands are handled in the browser with no model call: "開始專注", "暫停", "換雨聲", "下一首". The thread records them.
- **Fast model:** nudges, distillation, titles.
- **Main model:** conversation. 深入想 switches thinking on.
- Model ids come from env (`NOOK_AGENT_MODEL`, `NOOK_AGENT_FAST_MODEL`, `NOOK_AGENT_MODELS`). Daily limits count main-model turns; nudges have their own small budget.

### 6. Interface

- **Shape:**
  - Desktop: a sheet the full height of the room on the right, `min(560px, 42vw)`. The clock gives way the same way it does for panels.
  - Phone: full screen.
  - A thread switcher (新對話, earlier threads by title) sits in the header; the quota is in a quiet menu, not the header.
- **Messages:**
  - YunUI's composition: your messages are right-aligned bubbles with no label.
  - The companion's replies are full-width text with the avatar and name once per turn, and no model badge per message.
  - Thinking and steps sit in one compact collapsible row above the answer ("想了 3 秒 · 做了 2 件事"); expanding it shows the AgentTimeline with 復原 on each act.
  - Copy, retry and feedback appear on hover, and always on the last answer. Stats go in the row's tooltip or a details popover, not a permanent line.
- **Composer:**
  - one line that grows; attach, 深入想 and the model sit in a single quiet toolbar row;
  - sharing is one control ("看得到：任務、考試…"), opened as a popover, not four chips;
  - `/` and `@` stay.
- **Empty state:** a greeting that uses what it knows ("早，離微積分期中還有 6 天"), and 3 to 4 suggestions built from your real day, not generic ones.
- **Nudges in the thread:** a slim row with the moment chip and the suggested action.

## Build order

1. Server threads, the bridge and read/act tools with real results, plus undo.
2. Memory: profile kinds, episodes, distillation, recall, and the settings page.
3. Plans.
4. Observer, gate, nudge bubble and follow-ups.
5. Interface redesign (can run alongside 1–4, since it consumes the same events).
6. Routing and budgets.

Each step ships with tests: unit tests for the gate rules, distillation parsing and the bridge timeout; e2e tests with a scripted model, covering a tool round trip with undo, a nudge after a session, and a thread on two devices. Each also gets a real-gateway check with screenshots.
