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
- Models are discovered from the gateway's `/v1/models` (cached an hour; the reload button in /admin → 讀書夥伴 asks again at once); `NOOK_AGENT_MODEL` is the default and `NOOK_AGENT_MODELS` an optional allow/deny filter. Daily limits count main-model turns; nudges have their own small budget.

### 5a. Model roles

Each job has its own model, resolved from `/v1/models` plus a light probe of the endpoint it needs (`src/lib/agent/roles.ts`, cached with the model list). An env var pins any role. 設定 → 帳號 → 夥伴用的模型 shows each role's model, or 沒有可用的模型 and what to add to the gateway.

| Role | Env | Picked from the gateway | Probe | Used for |
|---|---|---|---|---|
| chat | `NOOK_AGENT_MODEL` | the default | — | conversation, subagents |
| fast | `NOOK_AGENT_FAST_MODEL` | lite / haiku / mini / flash | — | nudges, titles, memory |
| vision | `NOOK_AGENT_VISION_MODEL` | the chat model, then other image-input models (structured output, quick families first) | a real check: a 160×48 PNG reading "NOOK 483" must be read back (a pass is trusted an hour, a failure or rate limit is retried after 5 minutes; up to 4 candidates) | OCR of scans and photos; without one, local Tesseract |
| embedding | `NOOK_AGENT_EMBED_MODEL` | ids with `embed` | a two-word embedding | meaning search over materials and episodes |
| image | `NOOK_AGENT_IMAGE_MODEL` | `image` / `imagen` / `dall-e` ids | empty POST (400/422 = the route validates), then one real low-quality image (a pass is trusted a day, a failure rechecked hourly) | diagrams for study packs (asks first) |
| transcription | `NOOK_AGENT_ASR_MODEL` | `whisper` / `transcribe` ids | empty POST to `/v1/audio/transcriptions` | lecture recordings → transcript |
| speech | `NOOK_AGENT_TTS_MODEL` | `tts` / `speech` ids | empty POST to `/v1/audio/speech` | reading cards aloud; else the browser's SpeechSynthesis |

On the current gateway: vision = qwen4-35b-a3b (the chat model reads the probe), embedding = gemini-embedding-2 (asked for 768 dimensions). Generation is not on the yuhuanstudio provider yet: gpt-image-2 is listed but a real generation returns 502, and transcription and speech answer 503, so image generation and recording upload are off with that reason shown and cards are read by the browser. The model menu drops the image button for a model whose check says it can't see (a rate limit doesn't count).

### 5b. Study materials (資料夾)

- **Where:** the 資料夾 tool panel (dock, `L`). A folder per subject (the synced subjects), plus 未分類. Upload by drop or click; 25 MB a file, 300 MB a student.
- **Storage:** `study_files` (metadata, status, per-page method and confidence), `study_blobs` (bytes, in Postgres so no volume is needed), `study_chunks` (text pieces by page, `real[]` embedding), `study_jobs` (background work). Migration 0007.
- **Reading** (`src/lib/study/`), as a background job with steps and progress in the panel:
  - PDF: the text layer per page (`unpdf`); a page with almost no text, or a garbled one (unmapped glyphs), is rendered at 2× (`@napi-rs/canvas`) and read by the vision model.
  - PPTX: each slide's title and bullets, then its speaker notes. DOCX: paragraphs with headings and lists. Text files as they are.
  - Images: straight to OCR.
  - OCR engine per page: the verified vision model; when there is none, or it fails on a page (rate limit, timeout), local Tesseract (`tesseract.js` WebAssembly with the `chi_tra` + `eng` models shipped in `@tesseract.js-data`, no network; one worker, lazy, closed after 5 idle minutes, ~400 MB while open). Each page records which engine read it; the panel shows 模型辨識 / 本機辨識 quietly.
  - Local quality (honest, on the fixtures): printed text reads well (headings, lists, sentences; ~0.7 confidence), but formulas and tables lose their structure and handwriting comes out rough (several wrong characters per line). The model keeps layout, LaTeX and tables and reads the handwriting nearly perfectly.
  - Model OCR: one page per call, a layout-preserving prompt (headings, lists, LaTeX, Markdown tables, `[?]` for what it can't read) and a forced tool call for structured output: `{markdown, confidence, kind}`; confidence is lowered per `[?]`. Per-page results and confidence are kept and shown.
  - Recordings: `/v1/audio/transcriptions` → a transcript in the folder. Refused with a plain reason when there is no transcription model.
- **Search:** meaning (cosine over chunk embeddings, in the app; Postgres here has no pgvector) blended with keywords (Postgres full text for Latin words, 2-character pieces for CJK). Without an embedding model it is keyword-only and the panel says so. `recall` also searches episodes by meaning (episodes are embedded when written).
- **The agent's tools:** `list_materials {subject?}`, `read_material {id, from, to}` (Markdown by page, capped), `search_materials {query, subject?}`. The prompt asks it to cite "file, page" and to say when the answer isn't in the student's materials.
- Each file's menu: 請夥伴整理重點, 請夥伴出題, 開啟原檔, 移到…, 刪除.

### 6. Interface

- **Shape:**
  - One of the tool panels: the same material, header and entrance as the others, opened from the dock's companion button and anchored above the dock. It is wider (`min(520px, 100vw - 32px)`) and its height follows the conversation up to the panels' cap.
  - Phone: the same bottom panel above the dock, full width.
  - The clock gives way as it does for panels; widgets it actually covers step out.
  - A thread switcher (新對話, earlier threads by title) sits in the header; the quota is in a quiet menu, not the header.
  - Signed out: one sentence, three things it does (記得你、幫你排、會主動陪你) and 登入或註冊.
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

### 5d. What the student keeps (B2)

- **Notes and study packs** (讀書指南 / 複習包): the companion's `save_note` / `save_pack` write Markdown (headings, LaTeX, tables, sources) to `study_items`, indexed into `study_chunks` like the files (searchable, embedded when there is a model). The turn shows a YunUI `ArtifactCard` (open, export); the viewer renders them with YunUI's `MarkdownRenderer` (KaTeX); export as Markdown (`/api/study/items/[id]/export`) or print / save as PDF (`/study/print/[id]`, a light paper layout that opens the print dialog).
- **Quizzes**: `make_quiz` (single, multi, true/false, short; each with an explanation and a source) appears in the thread as YunUI's `QuizCard`. The page never gets the answer key before handing in; grading is on the server (exact for closed questions; short answers by the fast model, with a one-line reason; without one, a non-exact answer is marked to check). Attempts go to `quiz_attempts`.
- **錯題本**: every wrong answer goes to `study_mistakes` (counted again when missed again) and graduates after two right answers in a row. 資料夾 → 錯題 shows what was answered and the answer, 用錯題出一份測驗 (no model needed) and 請夥伴講解; the companion reads it with `get_mistakes`.
- **Flashcards**: the page tool `add_flashcards` fills the 單字卡 widget (skipping fronts it already has; a widget is put on 主畫面 when there is none), with 復原. The card reads aloud (speech model, else the browser's voice).
- 資料夾 has tabs 資料 / 筆記 / 測驗 / 錯題; `list_study_items` / `read_study_item` let the companion find and build on what was saved.

### 5e. Background work (B3)

- **When:** work that reads several files and takes minutes ("把這三份講義整理成期中複習包", a whole handout into notes, 20 questions from a chapter). The companion calls `start_study_job {kind: pack | note | quiz, title, brief, files?, subject?}` and answers in a sentence; the student keeps using Nook. At most two at a time per person.
- **How** (`src/lib/study/agent-job.ts`): a job row (`study_jobs`, steps 讀「file」… → 寫… → 存好) and its own Agent SDK `query()` with the shared study tools (`src/lib/agent/study-tools.ts`, the same ones the conversation uses): it reads every file with `read_material`, writes, and saves with `save_pack` / `save_note` / `make_quiz`. Tool calls move the steps. It runs on the key and the model of the turn that started it; files still being read are waited for. Usage goes to the ledger (kind `job`) and Nook's quota on Nook's key.
- **In the thread:** a job card (YunUI `AgentTimeline` task rows, progress, 停止) follows it; when it's done the card shows the result, a message 「背景工作完成：…」 with the note / pack / quiz lands in the thread, and the live session is told, so "改一下剛才那份" works.
- **Elsewhere in Nook:** a watcher notices the job finishing and says so in the companion's bubble by its dock icon (or a toast while the panel is open); jobs that finished while the page was closed are announced on the next visit (`seen`). A job cut off by a restart is marked failed after 10 minutes.

### 5f. Scheduled reminders (B4)

- **Opt-in:** 設定 → 帳號 → 定時提醒, all off until turned on (`study_schedules`, per person, in their IANA time zone from the browser, so daylight saving is right):
  - 每日回顧 at a chosen time: the fast model writes 2–3 sentences from today's synced numbers (focus minutes, tasks done and open, mistakes due). Uses a model.
  - 每週計畫檢查 on a weekday and time: the plan's progress and the week's minutes by subject, and a question about next week. Uses a model.
  - 複習提醒: mistakes whose spaced-repetition day has come, plus the 單字卡 still 不熟 on this device. No model.
- **Spaced repetition:** each mistake has a Leitner box and a due time: missed → due in 1 day; right → 3, 7, 14 days; two right in a row graduates it. 用錯題出一份測驗 and the reminder's 做錯題複習 take the due ones first.
- **When it runs:** a once-a-minute tick in the server (started from instrumentation in production; `NOOK_SCHEDULER=0` turns it off), and a catch-up when the student opens Nook (`/api/study/schedules/inbox`), so nothing is lost while no server runs. A run is claimed per local day, so it never repeats.
- **Cost:** only the reminders a student turned on run a model. On Nook's key a model run counts as one turn and its cost against their quota; out of quota, the daily and weekly reminders fall back to the plain numbers. On their own key it's theirs.
- **Where it lands:** a delivery shown once as the companion's bubble with a one-tap action (做錯題複習 opens a review quiz, 翻單字卡 goes to 主畫面, 跟夥伴聊聊), and a nudge in their latest thread. A review reminder with nothing due and no weak cards stays quiet.
- Development: `POST /api/study/schedules/run {kind, daysAhead?}` runs one now, as if days had passed (404 in production).

### 5g. Research and kept sources (B5)

- **Search:** the provider's `web_search` when the model has it; else `search_web` with tavily / brave / searxng, or, with nothing configured, Wikipedia's own search API (no key; zh first for a Chinese query, titles labelled 維基百科). `NOOK_SEARCH_PROVIDER=none` turns it off.
- **The flow the prompt asks for:** the student's own materials first (`search_materials`), then the web (search, then `WebFetch` the page itself); every claim from the web is cited with its URL (citations under the reply, StreamingText sources); pages worth keeping are saved with `save_source {url, subject?, note}` (behind approval, like reading the web).
- **Kept sources** (`study_sources`, `src/lib/study/sources.ts`): the server fetches the page — the same SSRF guard as any address a person types, every redirect re-checked, 3 MB / 15 s caps, a generic client name — and keeps the readable text (Mozilla Readability over linkedom; PDFs through their text layer), cut into `study_chunks` and embedded, so `search_materials` and 資料夾's search find it (as a web page with its URL). `list_sources` / `read_source` bring it back later. 資料夾 → 來源 lists them with the note, the domain and the subject.

### 5c. Keys, admin and usage

- **Two modes side by side.** By default the companion runs on Nook's key (`ANTHROPIC_BASE_URL` + key) within the free quota. A student can instead bring their own key: 設定 → 帳號 → 用自己的金鑰 (an Anthropic-compatible key + gateway URL, 測試連線 calls its `/v1/models`).
  - The key is sealed with AES-256-GCM (key derived from `BETTER_AUTH_SECRET`, purpose `nook-byok`, the CalDAV scheme) in `user_ai_settings`, never sent back (••••last4), replaceable and removable. The URL gets the CalDAV SSRF guard (https, no private addresses; `NOOK_CALDAV_ALLOW_PRIVATE=1` is development only) and redirects are refused.
  - `src/lib/agent/creds.ts`: each request runs inside `withCreds()` (AsyncLocalStorage). The SDK session's `env`, model discovery, model roles, OCR, embeddings, fast jobs, web-search probes and the usage ledger read `creds()`, so a student on their own key gets their own model list and roles (cached per gateway + key) and every job started for them, background ones included, uses their key. A switch closes the live session so the next turn starts on the right key.
  - Their own key's work never counts against Nook's quota. If their key fails, the error says so (`own_key`) with 改用 Nook 提供的; there is no silent fallback.
- **Admin** (`NOOK_ADMIN_EMAILS`, `src/lib/auth/admin.ts`, routes `/api/admin/companion/*`, components `src/features/admin/CompanionAdmin.tsx` and `AiUsage.tsx`, mounted in the /admin console under 讀書夥伴; changes are written to the audit log):
  - which gateway models are open to everyone (ModelAvatar + switch per model, or 全部開放), the default and fast model, the default daily limits, per-person limits and a pause; stored in `site_settings` (env values are the first defaults) and read from a 30-second cache;
  - usage across everyone: today / 7 / 30 days, by model, tokens and cost, Nook's key vs people's own, the top people, a daily chart.
- **Usage, for the student** (設定 → 帳號 → 用量): today and this month, calls / tokens / cost by model, split into Nook 提供 and 你的金鑰, plus what is left of today's free quota.
  - Ledger `ai_usage`: every model call with who paid. Turns record the SDK's `modelUsage` per model; the SDK reports it as running totals per session (a resumed session starts from its saved total), so the last totals are kept on the thread (`usage_totals`) and each turn records only its own share. Fast jobs (titles, nudges, memory, grading) record their `modelUsage`; OCR, embeddings and capability checks record tokens from the gateway's response, with no price (shown as —).

## Claude Agent SDK capabilities

The companion is built on `@anthropic-ai/claude-agent-sdk` 0.3.333. Every capability the SDK offers is listed below, with how Nook uses it or why it doesn't. Code: `src/lib/agent/session.ts` (the session), `agents.ts`, `env.ts`, `session-store.ts`, `search.ts`, `fast.ts`, `agent-plugin/`.

| Capability | In Nook | How, or why not |
|---|---|---|
| `query()` with streaming input (`AsyncIterable<SDKUserMessage>`) | **Used** | One long-lived session per thread; each message is pushed into its input stream, so the SDK carries the conversation itself (no re-sent transcript). |
| `sessionId` / `resume` | **Used** | A new thread gets its own session id; the thread row keeps it; any server, after a restart or from another device, resumes it. |
| `sessionStore` (SessionStore adapter) | **Used** | `postgresSessionStore()`: transcripts mirrored to `companion_session_entries`, so sessions survive deploys without a volume. Signed-out threads get a signed session handle. |
| `forkSession()` / `forkSession` option | **Used** | "從這裡分岔" on a reply: `forkSession(id, { upToMessageId })` + a copied thread. |
| `continue` | Not used | It resumes "the most recent session in this directory"; with many students sharing one server that is the wrong session. `resume` with an explicit id does the job. |
| `resumeSessionAt` / `resumeDropsTurn` | Not used | Branching is done with `forkSession(upToMessageId)`, which leaves the original thread untouched. |
| Auto-compaction | **Used** (SDK default) | Long threads compact themselves; a `PreCompact` hook distils the thread into an episode first, so nothing is lost to memory. |
| `interrupt()` | **Used** | Stop button / closing the request. |
| `setModel()` | **Used** | Switching the model mid-thread. |
| `setMaxThinkingTokens()` / `thinking` | **Used** | Sessions start with thinking off (fast everyday talk); 深入想 turns it on for that turn. Models whose gateway listing says no thinking never get it. |
| `setPermissionMode()` / `permissionMode` | **Used** | 大改動先問 (`default`), 放手做 (`default` + auto-allow in `canUseTool`), 只給建議 (`plan`, with `planModeInstructions`). Read tools are annotated `readOnlyHint` so plan mode can still look things up. |
| `canUseTool` | **Used** | Real approval in the UI (ApprovalQuestion: 這次可以 / 這個對話都可以 / 不要) for bulk reschedules (≥3), big batches of tasks (≥6), a new plan, reading or searching the web. "Always" returns the SDK's `suggestions` as `updatedPermissions`. |
| `AskUserQuestion` (built-in) | **Used** | Answered through `canUseTool` (`updatedInput.answers`); rendered with ApprovalQuestion, including "其他". Replaces the old custom ask tool. |
| `toolConfig.askUserQuestion.previewFormat` | Not used | Options are short study choices; there is nothing to preview. |
| Task list tools (`TaskCreate` / `TaskUpdate` / `TaskList`) | **Used** | The live checklist under a reply. (This CLI ships these instead of `TodoWrite`.) |
| `TodoWrite` | Not available | Not in this CLI version's tool set; the task list tools above are its successor. |
| `WebFetch` | **Used** | Behind approval; pages read become citations (StreamingText sources). The CLI's summarising call runs on the fast model (`ANTHROPIC_DEFAULT_HAIKU_MODEL`). |
| `WebSearch` (provider `web_search` server tool) | **Used when the provider has it** | Probed per model (`search.ts`, a tiny request with the tool; a 400 "does not support web_search" = no), cached a day. On the current gateway qwen and gpt answer no; a GLM-style endpoint or Anthropic says yes. The gateway owner can enable web_search for the `yuhuanstudio` provider. |
| Nook `search_web` (MCP) | **Used otherwise** | `NOOK_SEARCH_PROVIDER` = tavily / brave / searxng, so every model can search. Results become citations. |
| `agents` (subagents) + Task/`Agent` tool | **Used** | 規劃師 `planner`, 家教 `tutor`, 記憶整理 `curator` (fast model). Shown nested in the timeline (`parent_tool_use_id`, `task_progress` summaries). |
| Built-in subagents (general-purpose, Explore, fork) | **Off, on purpose** | They are coding agents that need Read/Glob/Bash in a project folder; with those off they loop (seen on qwen). `CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS=1`, and a PreToolUse policy only lets our three be called (no nesting). |
| `agentProgressSummaries` | **Used** | Subagent rows show what they are doing. |
| `forwardSubagentText` | Not used | The nested timeline shows a subagent's steps; its full text would double the reply. |
| `hooks` | **Used** | `SessionStart` (profile, episodes, plan, follow-ups), `UserPromptSubmit` (now block, what is shared, due follow-ups), `PreToolUse` (subagent policy, search availability after a model switch, tool-use ids for the bridge), `PostToolUse` / `PostToolUseFailure` (steps, checklist, sources), `SubagentStart`, `PreCompact` (distil to memory), `Stop` (schedule distillation), `SessionEnd`, `Notification` (shown in the thread). |
| Other hooks (`PermissionRequest`, `PermissionDenied`, `PreModelSwitch`, `TaskCreated`, `Elicitation`, `FileChanged`, `WorktreeCreate`, …) | Not used | Covered by `canUseTool` and the stream, or about files, worktrees and MCP auth that the companion doesn't have. |
| In-process MCP server (`createSdkMcpServer`, `tool()`) | **Used** | Nook's tools: the page tools over the bridge (real results, undo), memory, recall, plans, follow-ups, search. |
| `mcpServers` from config / stdio / HTTP, `setMcpServers` | Not used | Everything the companion needs is in-process; no third-party servers are trusted with a student's data. |
| `plugins` + `skills` (Skill tool, slash commands) | **Used** | `agent-plugin/` with skills `nook:plan`, `nook:split`, `nook:quiz`, `nook:explain`, `nook:review`; the composer's /計畫 /拆任務 /考我 /解釋 /回顧 send them. |
| `outputFormat` (json_schema) | **Used** | Nudges, distillation and thread titles (`structured()` on the fast model). |
| `promptSuggestions` | **Used** | The suggested next question appears as a follow-up chip under the last answer. |
| `includePartialMessages` | **Used** | Streaming text and thinking. |
| `maxTurns` | **Used** | 24 per turn. |
| `maxBudgetUsd` | **Used** | Per session (`NOOK_AGENT_SESSION_USD`, default 3). |
| `fallbackModel` | **Used** | `NOOK_AGENT_FALLBACK_MODEL`, else the next offered model. |
| `total_cost_usd` / `usage` on results | **Used** | Feeds the daily budget (`agent_usage.cost_micros`, `NOOK_AGENT_DAILY_USD`) next to the turn count. |
| `taskBudget` | Not used | Alpha, needs a beta header the gateway does not pass through. |
| `systemPrompt` (custom string) | **Used** | The persona + memory rules; a custom prompt instead of Claude Code's coding prompt. |
| `settingSources: []`, own `cwd` and `CLAUDE_CONFIG_DIR` | **Used** | The CLI never sees the app's files, the server's ~/.claude or user skills (`NOOK_AGENT_DIR`). |
| `env` | **Used** | Model aliases to the configured models, built-ins off, telemetry and non-essential traffic off. |
| Bash, Read, Write, Edit, Glob, Grep, NotebookEdit | **Off, on purpose** | A study companion has no business with the server's shell or files; the student's data lives in the browser and comes through Nook's own tools. |
| `sandbox` | Not needed | Nothing runs commands. |
| `enableFileCheckpointing` / `rewindFiles` | Not used | No files. Undo is Nook's own journal (each act returns how to take it back). |
| Cron/ScheduleWakeup/Monitor/RemoteTrigger | Not used | Coming back later is done by Nook's follow-ups + the observer, which also respect the nudge gate and work when the session is closed. |
| `onElicitation`, `onUserDialog` | Not used | No MCP server asks for credentials; no CLI dialogs are declared. |
| `agent` (main-thread agent) | Not used | The main thread is the companion itself (custom system prompt). |
| `listSessions`, `getSessionMessages`, `renameSession`, `tagSession`, archive | Not used | Threads, titles and messages live in Nook's own tables (they hold the UI's steps and undo state, which transcripts don't). |
| `spawnClaudeCodeProcess`, `pathToClaudeCodeExecutable`, `executable` | Not used | The bundled CLI binary runs in the same container. |
| `betas` | Not used | No beta the gateway supports is needed. |

### Through the gateway

- Every capability above was checked with `qwen4-35b-a3b` (main) and `gemini-3.5-flash-lite` (fast), using `scripts/dev/companion-smoke.mts`.
- When a model can't do something, it degrades explicitly:
  - no thinking: 深入想 is hidden;
  - no images: attaching is disabled;
  - no provider search: `search_web`, or the tutor says it can't browse.

## Build order

1. Server threads, the bridge and read/act tools with real results, plus undo.
2. Memory: profile kinds, episodes, distillation, recall, and the settings page.
3. Plans.
4. Observer, gate, nudge bubble and follow-ups.
5. Interface redesign (can run alongside 1–4, since it consumes the same events).
6. Routing and budgets.

Each step ships with tests: unit tests for the gate rules, distillation parsing and the bridge timeout; e2e tests with a scripted model, covering a tool round trip with undo, a nudge after a session, and a thread on two devices. Each also gets a real-gateway check with screenshots.
