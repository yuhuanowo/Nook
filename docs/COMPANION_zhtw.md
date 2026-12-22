# 讀書夥伴：真正的 agent

[English](COMPANION.md)

第一版是每則訊息呼叫一次 LLM。它拿到對話和今天的快照，對畫面發出單向的動作：看不到自己做了什麼、查不了任何東西、除了幾條手動記下的事之外每次都忘光，而且你不開口它就不說話。那是有按鈕的聊天機器人，不是夥伴。這份文件是取代它的設計。

## 這裡的「夥伴」是什麼

坐在你旁邊一起讀書的人：

1. **認識你**：你的科目、考試、習慣、上週說過的話、上一段讀得怎樣。不用你叫它記，它自己記得。
2. **會做也會確認**：它加任務或開計時器，會看到實際發生了什麼，再接著做。它能自己查（你這週、某科讀了幾小時、你寫的筆記），不用猜。
3. **會注意**：在對的時機開口，不吵：
   - 剛專注完一段
   - 休息超時
   - 考試快到了卻沒有計畫
   - 晚上回顧
   - 連續天數快斷了

   隨時可以叫它安靜一點。
4. **有計畫**：朝著幾天後的目標（準備考試）走，不是一則一則地回。你落後了就調整計畫，並直接說出來。
5. **是同一個存在**：同一段對話跟著你換裝置。它做了什麼、為什麼做，都看得到、也都能復原。

## 架構

```
瀏覽器                                           伺服器
CompanionSheet（介面）                           /api/agent          （SSE：一次執行）
  對話、輸入框、主動提醒                             └ runAgent()       Agent SDK 迴圈，maxTurns 60
工具橋接  ◀── tool_call ─────────────────────────   工具：讀取＋行動＋記憶＋計畫
         ─── POST /api/agent/tool ──────────────▶   等頁面回傳結果（逾時 15 秒）
觀察者（事件 → 提醒請求）                          /api/agent/nudge    決定要不要開口
                                                  /api/agent/threads  對話串與訊息（Postgres）
                                                  distill()           對話安靜下來之後
```

### 1. Agent 迴圈（伺服器）

- 用 Claude Agent SDK 的 `query()`：Nook 的 MCP 工具、工作區裡的檔案工具、技能和子代理，`maxTurns` 60，串流文字、思考與工具步驟。
- **雙向工具（橋接）**：
  - 每個工具呼叫都以 `tool_call {runId, id, name, input}` 送到頁面。
  - 頁面用本機資料（Dexie、各個 store）執行，再把真正的結果 POST 到 `/api/agent/tool`。
  - 伺服器端的處理器等這個結果，有逾時；頁面已經離開就回錯誤。
  - 結果回給模型。資料本來就在瀏覽器裡，所以沒登入也能用。
- **對話存在伺服器**（登入時）：`companion_threads`、`companion_messages`，存文字、工具步驟和主動提醒。每次執行帶對話串 id 和新訊息，伺服器組出提示，包含：
  - 存下的歷史（壓縮過，見記憶）
  - 個人檔案
  - 相關的片段記憶
  - 進行中的計畫
  - 一小段「現在」（時間、頁面、計時器）

  沒登入時對話留在瀏覽器，跟現在一樣送出。

### 2. 工具

| 類型 | 工具 |
|---|---|
| 讀取 | `get_today`（任務、計時器、分鐘數、連續天數）、`get_tasks {from,to,subject?}`、`get_sessions {from,to}`（各天、各科分鐘數與筆記）、`get_exams`、`get_subjects`、`get_room`（場景、音景、頁面、小工具） |
| 行動 | `add_tasks`、`update_task`（改名、番茄數、日期、科目）、`complete_task`、`reschedule {ids, day}`、`start_focus {minutes?, taskId?}`、`pause_timer`、`set_soundscape`、`set_scene`、`add_exam`、`set_alarm`、`pin_note` |
| 計畫 | `get_plan`、`save_plan {goal, until, days[…]}`、`mark_plan_progress` |
| 記憶 | `remember {key, value, kind: fact/preference/goal}`、`forget`、`recall {query}`（搜尋片段記憶與事實） |
| 對話 | SDK 內建的 `AskUserQuestion`（顯示為「問你」：2–4 個選項加「其他」）、`set_followup {at, why}`（之後再回來問，例如「這段讀完問第五章讀得怎樣」） |

每個行動工具都回傳實際結果：id、新的狀態，或失敗原因。介面把每個行動列成一步並附 **復原**，復原本身也走橋接。

### 3. 記憶

- **個人檔案**：事實、偏好、目標。key/value 加上種類與時間。對話中由 agent 用 `remember` 寫入，也由蒸餾寫入。
- **片段記憶**：每段對話（長對話則每天）一段短摘要，記下聊了什麼、決定了什麼、答應了什麼、情緒。跟對話串存在一起。
- **蒸餾**：對話安靜約 20 分鐘後，或下次打開時，用快速模型跑一次：
  1. 寫片段摘要
  2. 更新個人檔案（新增、修正、讓過時的事實失效）
  3. 把還沒兌現的約定記成待追蹤
- **回想**：提示裡固定帶個人檔案和最近 3 段片段記憶。`recall` 用關鍵字搜尋更早的片段（Postgres 全文搜尋，中文切成兩個字一組比對）；閘道有 embedding 模型時，也會用語意搜尋（在程式裡算已存 embedding 的 cosine，不需要向量資料庫）。
- 全部在 設定 → 帳號 → 讀書夥伴記得的事 看得到、也刪得掉（事實、片段、計畫）。

### 4. 注意（主動提醒）

- **觀察者（瀏覽器）**：把房間裡的事件變成候選時機：
  - 專注完一段（附筆記）
  - 休息超時 5 分鐘以上
  - 今天第一次打開
  - 21:00 回顧（今天有讀的話）
  - 7 天內有考試但沒有計畫
  - 20:00 後連續天數快斷
  - 到期的待追蹤
  - 計畫裡的任務完成了
- **把關（伺服器，`/api/agent/nudge`）**：先跑規則：
  - 使用者設定的程度：安靜（關）、偶爾（預設）、常常
  - 30 分鐘最多一次；打字中、專注計時中都不說
  - 晚上不說（除非你要它說）
  - 每天有上限

  規則通過後，快速模型寫一兩句話，可以附一個建議動作（例如「開始下一個 25 分」的小按鈕），也可以決定不說。
- **呈現**：在 dock 夥伴圖示旁冒出一個小泡泡，像旁邊的人跟你說話，不是通知橫幅。一陣子後淡出，留在對話裡標成主動提醒。點一下打開對話，附上時機標籤（「剛專注完 25 分 · 微積分」）。

### 5. 分流

- **本機處理**：明顯的指令直接在瀏覽器處理，不呼叫模型：「開始專注」「暫停」「換雨聲」「下一首」。對話會記下來。
- **快速模型**：主動提醒、蒸餾、對話標題。
- **主模型**：對話。腦袋圖示可以選思考多久：關閉、低、中（預設）、高、最高。
- 模型從閘道的 `/v1/models` 自動找（快取一小時；/admin → 讀書夥伴 的重新讀取按鈕會立刻再問一次）；`NOOK_AGENT_MODEL` 是預設，`NOOK_AGENT_MODELS` 是可選的篩選。每日上限計算主模型的回合，主動提醒有自己的小額度。

### 5a. 模型分工

每種工作用自己的模型：依 `/v1/models` 決定，也就是閘道說每個模型能做什麼（`capabilities.image_input`）和它列出的名稱；需要端點的工作，另外送一個空請求確認路由在（不花錢）。不會為了確認而叫模型讀圖、算 embedding 或生圖。實際工作時被明確拒絕（4xx，不是限流或逾時）的模型，這項工作會先換下一個一小時（`reportRoleFailure`，`src/lib/agent/roles.ts`，跟模型清單一起快取）。每一項都能用環境變數指定。設定 → 帳號 → 夥伴用的模型 會列出每一項用的模型，沒有的就寫「沒有可用的模型」和閘道要加什麼。

| 分工 | 環境變數 | 從閘道挑 | 確認方式 | 用途 |
|---|---|---|---|---|
| 聊天 | `NOOK_AGENT_MODEL` | 預設模型 | — | 對話、子代理 |
| 快速 | `NOOK_AGENT_FAST_MODEL` | lite／haiku／mini／flash | — | 主動提醒、標題、記憶 |
| 看圖 | `NOOK_AGENT_VISION_MODEL` | 先試聊天模型，再試其他能看圖的模型（結構化輸出、快的優先） | 不另外測：清單上標了 `image_input` 就算；實際讀圖被拒絕就先換一小時 | 掃描檔和照片的 OCR；沒有就用本機 Tesseract |
| 語意搜尋 | `NOOK_AGENT_EMBED_MODEL` | 名稱有 `embed` 的 | 對 `/v1/embeddings` 送空的 POST；實際使用被拒絕就先換 | 資料和對話摘要的語意搜尋 |
| 生圖 | `NOOK_AGENT_IMAGE_MODEL` | `image`／`imagen`／`dall-e` | 送空的 POST（400／422 表示路由在） | 複習包的示意圖（先問） |
| 語音辨識 | `NOOK_AGENT_ASR_MODEL` | `whisper`／`transcribe` | 對 `/v1/audio/transcriptions` 送空的 POST | 上課錄音 → 逐字稿 |
| 朗讀 | `NOOK_AGENT_TTS_MODEL` | `tts`／`speech` | 對 `/v1/audio/speech` 送空的 POST | 唸單字卡；沒有就用瀏覽器的 SpeechSynthesis |

目前的閘道：看圖＝qwen4-35b-a3b（聊天模型，清單上標了能看圖），語意搜尋＝gemini-embedding-2（要 768 維）。語音辨識和朗讀回 503，所以錄音上傳會關掉並寫出原因，單字卡由瀏覽器唸。閘道清單上標了能看圖的模型，選單上才有附圖按鈕。

### 5b. 讀書資料（資料夾）

- **位置：** 工具列的「資料夾」面板（快捷鍵 `L`）。每個科目一個資料夾（同步的科目），加上未分類。拖進去或點一下上傳；每個檔案 25 MB、每人 300 MB。
- **儲存：** `study_files`（資料、狀態、每頁怎麼讀的和把握度）、`study_blobs`（檔案本身，放 Postgres，不需要 volume）、`study_chunks`（按頁切的段落，`real[]` embedding）、`study_jobs`（背景工作）。migration 0007。
- **讀取**（`src/lib/study/`）在背景跑，面板上看得到步驟和進度：
  - PDF：每頁的文字層（`unpdf`）；幾乎沒字、或是亂碼（字型沒有對應）的頁，用 `@napi-rs/canvas` 以 2 倍渲染，交給看圖模型。
  - PPTX：每張投影片的標題、條列，再加講者備註。DOCX：段落、標題、清單。文字檔照原樣。
  - 圖片：直接 OCR。
  - 每頁的 OCR 引擎：通過實測的看圖模型；沒有、或某頁失敗（限流、逾時）時用本機 Tesseract（`tesseract.js` WebAssembly，`chi_tra` 模型來自 `@tesseract.js-data`（它也讀得了英文和算式；加 `eng` 反而載入失敗或讓中文變差），不用連網；只有一個 worker，用到才載入，閒置 5 分鐘關掉，開著約 400 MB）。每頁記下是誰讀的，面板上安靜地標「模型辨識／本機辨識」。
  - 本機辨識的品質（照實說，用測試檔）：印刷字讀得不錯（標題、條列、句子；把握約 0.7），但公式和表格的結構會不見，手寫很粗糙（每行錯好幾個字）。模型會保留版面、LaTeX 和表格，手寫也幾乎全對。
  - 模型 OCR：一次一頁，提示保留版面（標題、清單、LaTeX、Markdown 表格，看不清的寫 `[?]`），用強制的工具呼叫拿到結構化結果 `{markdown, confidence, kind}`；每個 `[?]` 會降低把握度。每頁的結果和把握度都保留並顯示。
  - 錄音：`/v1/audio/transcriptions` → 逐字稿放進資料夾。沒有語音辨識模型時直接說明並拒絕。
- **搜尋：** 按意思（段落 embedding 的 cosine，在程式裡算；這裡的 Postgres 沒有 pgvector）加上關鍵字（拉丁字用 Postgres 全文檢索，中文切成兩字一組）。沒有 embedding 模型時只用關鍵字，面板會寫出來。`recall` 也會按意思搜對話摘要（寫入時就 embedding）。
- **夥伴的工具：** `list_materials {subject?}`、`read_material {id, from, to}`（按頁的 Markdown，有上限）、`search_materials {query, subject?}`。提示要它註明「檔名、第幾頁」，資料裡沒有時要說清楚。
- 每個檔案的選單：請夥伴整理重點、請夥伴出題、開啟原檔、移到…、刪除。

### 6. 介面

- **外形**：
  - 跟其他工具面板同一族：同樣的材質、標頭和出現動畫，從工具列的夥伴按鈕打開、在工具列上方。比較寬（`min(520px, 100vw - 32px)`），高度跟著對話長、到面板的上限為止。
  - 手機：同樣在工具列上方的面板，滿寬。
  - 時鐘照面板的方式讓位；只有真的被蓋到的小工具會退開。
  - 沒登入：一句話、它會做的三件事（記得你、幫你排、會主動陪你）和「登入或註冊」。
  - 標頭有對話串切換（新對話、之前的對話標題）；剩餘次數收在安靜的選單裡，不放標頭。
- **訊息**：
  - 照 YunUI 的組合：你的訊息是靠右的泡泡、不加標籤。
  - 夥伴的回答是滿寬的文字，頭像和名字每一輪只出現一次，不在每則訊息掛模型名稱。
  - 思考和步驟收在回答上方一列可展開的小列（「想了 3 秒 · 做了 2 件事」），展開是 AgentTimeline，每個行動附復原。
  - 複製、重答、回饋在滑過時出現，最後一則固定顯示。統計放在提示或詳細資料裡，不常駐一行。
- **輸入框**：
  - 一行、會長高；附圖、思考、模型放在同一列安靜的工具列。
  - 分享是一個控制（「看得到：任務、考試…」），點開是小選單，不是四個標籤。
  - `/` 和 `@` 保留。
- **空白狀態**：用它知道的事打招呼（「早，離微積分期中還有 6 天」），三到四個依你今天實際狀況產生的建議，不放通用的句子。
- **主動提醒在對話裡**：一列細的，附時機標籤和建議動作。

### 5d. 學生留下的東西（B2）

- **離開頁面也繼續做**：登入時，串流斷掉（關分頁、手機休眠、網路斷線）不會停掉這一輪。伺服器把它做完、回覆存進對話；之後需要頁面的事（頁面工具、問問題、請求同意）會附上原因被拒絕，夥伴繼續做其他的（工作區、檔案、資料）。回來時對話會顯示還在做（`thread.busy`），每幾秒看一次，回覆就會出現。只有按停止才會停（`POST /api/agent/stop`，任何裝置都可以）。沒登入時沒有對話可以回來看，所以串流斷了就停。
- **工作區**：每個登入的人，夥伴都有自己的資料夾（CLI 的工作目錄），SDK 的 `Read`、`Write`、`Edit`、`Glob`、`Grep` 在裡面運作（`src/lib/agent/workspace.ts`）。PreToolUse 守門用真實路徑比對，資料夾以外和 `.claude/` 底下一律拒絕（子 agent 也一樣）。檔案存在 Postgres（`user_workspace_files`，單檔 25 MB、總共 200 MB），每輪開始前放到磁碟、結束後存回去，所以換伺服器、換裝置都還在；資料匯出時放在 `workspace/` 底下，刪帳號時一起刪。對話裡附上的檔案也會複製一份到 `附件/`。一輪裡寫出或改過的檔案都會在對話裡變成卡片（PDF 和圖片在瀏覽器打開，其他直接下載）；面板標題列的「工作區」可以看全部、放檔案進去、下載、刪除。沒登入時資料夾只留到這次對話結束。
- **跑程式**（`run_code`，`src/lib/agent/run-code.ts`）：JavaScript 跑在編成 WebAssembly 的 QuickJS 裡，在伺服器的程序內，但有自己的記憶體，碰不到 Node 的任何東西：沒有檔案系統、網路、process、模組、計時器。只能讀這次依路徑交給它的工作區檔案，寫出的檔案存回工作區（跟檔案工具一樣檢查路徑）；最多 5 秒、64 MB。用來計算、統計、整理 CSV、算圖表的數字、驗算答案。真正的 shell 看下面的 `bash`：在獨立的容器裡執行，不在這台伺服器上。
- **Office 檔案和 PDF**：`make_pdf`（Markdown → A4、有頁碼的 PDF：在伺服器上用 pdfkit 排版，見 `src/lib/agent/make-pdf.ts`；字型是內附的 Noto Sans TC（`server-assets/fonts`），公式由 MathJax 畫、跟文字排在同一行；做的過程不會把內容送到任何地方）、`make_docx`（Markdown → Word：標題、條列、表格、引用、程式碼，公式經 KaTeX MathML → `mathml2omml` 變成真正的 Word 方程式）、`make_pptx`（標題頁，之後一張一個重點：條列、表格，或 PowerPoint 原生的長條／折線／圓餅圖，打開後還能編輯；附講者備註）、`make_xlsx`（工作表的表頭粗體凍結，數字保持數字）在 Node 裡做出檔案（`src/lib/agent/make-files.ts`；`docx`、`pptxgenjs`、`exceljs`），放進工作區。模型寫的東西不會被當成程式執行。
- **自己的技能**（設定 → 帳號 → 技能）：做法跟 Claude Code 一樣，為它寫的技能拿來就能用。可以上傳 `SKILL.md`，或 `.zip`／`.skill`：一個技能的資料夾，或裡面有好幾個技能的 repo、plugin（`src/lib/agent/user-skills.ts`；每個最多 200 個檔案、8 MB，最多 30 個技能；字型和圖片也收）。
  - **怎麼用**：輸入框打 `/名字 要做什麼`（`/` 選單邊打邊篩，Enter 或 Tab 選最符合的）。跟 Nook 內建同名時，自己的優先。開頭連打幾個（`/a /b 主題`）會一起用；寫在句子中間的 `/名字` 代表允許用那個技能。都沒打時，夥伴看 `description` 和 `when_to_use` 自己挑。
  - **Front matter**（`src/lib/agent/skill-md.ts`）：`name`（沒寫就用資料夾名）、`description`（沒寫就用第一行）、`when_to_use`、`argument-hint`、`arguments`、`disable-model-invocation`、`user-invocable`、`effort`、`context: fork` 和 `agent`、`disallowed-tools`；內文可用 `$ARGUMENTS`、`$0`、`$名字`、`${CLAUDE_SKILL_DIR}`。中文名字也能用：SDK 會把這些字變成橫線，所以在 SDK 裡另外給代號。
  - **不一樣的地方**：`hooks`、`shell`、`allowed-tools`、`model` 不採用（檔案不能在這台伺服器上執行指令、自己給自己權限或換模型），`paths` 沒有作用。要先執行的指令（`` !`…` ``）改成由夥伴在沙盒裡執行。
  - 存在 Postgres（`user_skills`；資料匯出時放在 `skills/<名字>/`，資料夾原樣就能再上傳），對話開始時寫成一個叫 `mine` 的 plugin，放在工作區旁邊。改了技能，閒著的對話會重開，下一則訊息就用新的。技能資料夾檔案工具可以讀，不能寫。技能只影響自己的夥伴，也只能用夥伴本來就有的工具。
- **筆記和複習包**（讀書指南／考前複習包）：夥伴的 `save_note`／`save_pack` 把 Markdown（標題、LaTeX、表格、出處）存進 `study_items`，也切段放進 `study_chunks`（跟檔案一樣搜得到，有模型時做 embedding）。對話裡出現 YunUI 的 `ArtifactCard`（打開、匯出）；檢視器用 YunUI 的 `MarkdownRenderer`（KaTeX）顯示；可以匯出 Markdown（`/api/study/items/[id]/export`）或列印／存成 PDF（`/study/print/[id]`，淺色紙張版面，打開就跳出列印）。
- **測驗**：`make_quiz`（單選、複選、是非、簡答；每題附解析和出處）在對話裡以 YunUI 的 `QuizCard` 出現。交卷前頁面拿不到答案；在伺服器改分（選擇題比對；簡答交給快速模型判斷並附一句理由；沒有模型時不完全相同的答案會標成「請對照答案」）。每次作答存在 `quiz_attempts`。
- **錯題本**：答錯的題目進 `study_mistakes`（再錯會累計次數），連續答對兩次就畢業。資料夾 → 錯題 顯示你的答案和正確答案，有「用錯題出一份測驗」（不用模型）和「請夥伴講解」；夥伴用 `get_mistakes` 讀。
- **單字卡**：頁面工具 `add_flashcards` 把卡片加進「單字卡」小工具（已有的正面會略過；沒有小工具時放一個到主畫面），可以復原。卡片可以唸出來（語音模型，沒有就用瀏覽器的聲音）。
- 資料夾分成 資料／筆記／測驗／錯題 四個分頁；夥伴用 `list_study_items`／`read_study_item` 找到並延續之前存的東西。

### 5e. 背景工作（B3）

- **什麼時候：** 要讀好幾份資料、要花幾分鐘的整理（「把這三份講義整理成期中複習包」、把整份講義做成筆記、從一章出 20 題）。夥伴呼叫 `start_study_job {kind: pack | note | quiz, title, brief, files?, subject?}`，回一句話就好，學生可以繼續用 Nook。每人同時最多兩件。
- **怎麼做**（`src/lib/study/agent-job.ts`）：一筆工作紀錄（`study_jobs`，步驟是 讀「檔名」… → 寫… → 存好），加上它自己的 Agent SDK `query()`，用共用的讀書工具（`src/lib/agent/study-tools.ts`，跟對話用的是同一套）：用 `read_material` 讀完每個檔案、寫好、再用 `save_pack`／`save_note`／`make_quiz` 存起來。工具呼叫會推進步驟。它用啟動它的那一輪的金鑰和模型；還在讀取中的檔案會等它讀完。用量記進紀錄表（kind `job`），用 Nook 金鑰時算進額度。
- **在對話裡：** 一張工作卡（YunUI `AgentTimeline` 的步驟列、進度、停止）跟著進度；完成後卡片顯示成果，對話裡出現一則「背景工作完成：…」附上筆記／複習包／測驗，正在跑的 session 也會被告知，所以「改一下剛才那份」行得通。
- **在 Nook 其他地方：** 有一個監看器發現工作完成時，會在夥伴的工具列圖示旁冒出提醒（面板開著時用 toast）；頁面關著時完成的工作，下次打開時再提醒（`seen`）。伺服器重啟中斷的工作，10 分鐘後標成失敗。

### 5f. 定時提醒（B4）

- **自己打開才有：** 設定 → 帳號 → 定時提醒，預設全關（`study_schedules`，每人一份，用瀏覽器給的 IANA 時區，所以日光節約時間也對）：
  - 每日回顧，在選的時間：快速模型用今天同步過的數字（專注分鐘、完成和沒完成的任務、到期的錯題）寫兩三句。用模型。
  - 每週計畫檢查，選星期幾和時間：計畫的進度和這週每科讀了多少，問他要不要調整下週。用模型。
  - 複習提醒：到了間隔複習日子的錯題，加上這台裝置上還不熟的單字卡。不用模型。
- **間隔複習：** 每題錯題有萊特納盒和到期時間：答錯 → 1 天後；答對 → 3、7、14 天後；連續答對兩次就畢業。「用錯題出一份測驗」和提醒裡的「做錯題複習」都先出到期的。
- **什麼時候跑：** 伺服器每分鐘檢查一次（正式環境由 instrumentation 啟動；`NOOK_SCHEDULER=0` 關掉），學生打開 Nook 時也會補跑（`/api/study/schedules/inbox`），所以伺服器沒在跑時也不會漏。每個本地日只會跑一次。
- **花費：** 只有學生打開的提醒才會呼叫模型。用 Nook 的金鑰時，每次算一次對話和它的花費；額度用完時，每日和每週提醒改成只給數字。用自己的金鑰就是他自己付。
- **出現在哪：** 一則提醒只用夥伴的泡泡顯示一次，附一鍵動作（「做錯題複習」開一份複習測驗、「翻單字卡」到主畫面、「跟夥伴聊聊」），也放進他最近的對話當作主動提醒。沒有到期錯題也沒有不熟單字卡時，複習提醒不說話。
- 開發用：`POST /api/study/schedules/run {kind, daysAhead?}` 立刻跑一次，可以假裝過了幾天（正式環境 404）。

### 5g. 查資料與留下的來源（B5）

- **搜尋：** 模型的 provider 有 `web_search` 就用它；沒有就用 `search_web`，接 tavily／brave／searxng，什麼都沒設定時用維基百科自己的搜尋 API（不用金鑰；中文查詢先查中文版，標題標「維基百科」）。`NOOK_SEARCH_PROVIDER=none` 關掉。
- **提示要求的流程：** 先找學生自己的資料（`search_materials`），不夠再上網（搜尋，再用 `WebFetch` 讀原文）；網路來的說法都要附網址（回覆下方的引用）；值得留的頁面用 `save_source {url, subject?, note}` 存起來（跟讀網頁一樣要先問）。
- **留下的來源**（`study_sources`、`src/lib/study/sources.ts`）：由伺服器抓網頁——跟使用者輸入的網址一樣套用 SSRF 防護，每次轉址都重新檢查，3 MB／15 秒上限，用一般的客戶端名稱——保留可讀的文字（linkedom 上跑 Mozilla Readability；PDF 用文字層），切段放進 `study_chunks` 並做 embedding，所以 `search_materials` 和資料夾的搜尋找得到（顯示成網頁和網址）。之後用 `list_sources`／`read_source` 再拿出來。資料夾 → 來源 列出它們，附上 note、網域和科目。

### 5c. 金鑰、管理與用量

- **兩種方式並存。** 預設用 Nook 的金鑰（`ANTHROPIC_BASE_URL`＋金鑰），在免費額度內。學生也可以用自己的金鑰：設定 → 帳號 → 用自己的金鑰（相容 Anthropic 的金鑰＋閘道網址，「測試連線」會呼叫它的 `/v1/models`）。
  - 金鑰用 AES-256-GCM 加密（金鑰由 `BETTER_AUTH_SECRET` 推導、用途 `nook-byok`，跟 CalDAV 同一套）存在 `user_ai_settings`，不會傳回瀏覽器（只顯示 ••••後四碼），可以更換和移除。網址套用 CalDAV 的 SSRF 防護（https、不能是內部位址；`NOOK_CALDAV_ALLOW_PRIVATE=1` 只限開發），也不跟隨轉址。
  - `src/lib/agent/creds.ts`：每個請求都在 `withCreds()`（AsyncLocalStorage）裡跑。SDK session 的 `env`、模型清單、模型分工、OCR、embedding、快速工作、網路搜尋探測、用量紀錄都讀 `creds()`，所以用自己金鑰的學生有自己的模型清單和分工（依閘道＋金鑰分開快取），替他啟動的工作（包括背景工作）都用他的金鑰。切換時會關掉正在跑的 session，下一輪就用對的金鑰。
  - 自己金鑰的用量不算 Nook 的額度。他的金鑰失敗時會直接說（`own_key`），並提供「改用 Nook 提供的」；不會悄悄換回 Nook 的。
- **管理**（`NOOK_ADMIN_EMAILS`、`src/lib/auth/admin.ts`、路由 `/api/admin/companion/*`、元件 `src/features/admin/CompanionAdmin.tsx` 和 `AiUsage.tsx`，掛在 /admin 主控台的「讀書夥伴」，改設定會記進操作紀錄）：
  - 開放哪些閘道模型（每個模型一個 ModelAvatar＋開關，或「全部開放」）、預設和快速模型、預設的每日額度、個人額度和暫停；存在 `site_settings`（環境變數是第一次的預設），讀取有 30 秒快取；
  - 所有人的用量：今天／7 天／30 天，依模型、tokens 和費用、Nook 的金鑰 vs 自己的金鑰、用最多的人、每天的圖表。
- **學生看得到的用量**（設定 → 帳號 → 用量）：今天和這個月，依模型的次數／tokens／費用，分成「Nook 提供」和「你的金鑰」，還有今天剩下的免費額度。
  - 紀錄表 `ai_usage`：每次呼叫模型和誰付的。對話用 SDK 的 `modelUsage`（每個模型）；SDK 回報的是整個 session 的累計（接回的 session 從存下的總數開始），所以把上次的總數存在 thread 上（`usage_totals`），每輪只記自己那一份。快速工作（標題、主動提醒、記憶、改簡答）記它們的 `modelUsage`；OCR、embedding、能力檢查記閘道回應裡的 tokens，沒有價格（顯示 —）。

## Claude Agent SDK 能力對照

夥伴建立在 `@anthropic-ai/claude-agent-sdk` 0.3.333 上。下表列出 SDK 的每一項能力：Nook 怎麼用，或為什麼刻意不用。程式碼在 `src/lib/agent/session.ts`（session 本體），以及 `agents.ts`、`env.ts`、`session-store.ts`、`search.ts`、`fast.ts`、`agent-plugin/`。

| 能力 | Nook | 怎麼用／為什麼不用 |
|---|---|---|
| `query()` 串流輸入（`AsyncIterable<SDKUserMessage>`） | **使用** | 每個對話一個長駐 session；每則訊息推進它的輸入串流，由 SDK 自己帶著對話脈絡，不必每次重送逐字稿。 |
| `sessionId`／`resume` | **使用** | 新對話有自己的 session id，記在對話資料列上；重啟之後、換台伺服器或換裝置都能 resume 同一個 session。 |
| `sessionStore` | **使用** | `postgresSessionStore()` 把逐字稿鏡像到 `companion_session_entries`，部署後 session 還在，不需要 volume。沒登入的對話拿到一個簽名過的 session 憑證。 |
| `forkSession()` | **使用** | 回覆上的「從這裡分岔」：`forkSession(id, { upToMessageId })`，再複製一份對話。 |
| `continue` | 不用 | 它接的是「這個資料夾最近的 session」。很多學生共用一台伺服器時，那會是別人的。改用帶明確 id 的 `resume`。 |
| `resumeSessionAt`／`resumeDropsTurn` | 不用 | 分岔用 `forkSession(upToMessageId)`，原本的對話不受影響。 |
| 自動壓縮（compaction） | **使用**（SDK 預設） | 長對話自己壓縮。壓縮前 `PreCompact` hook 先把對話整理成一段紀錄存進記憶，不會因此忘事。 |
| `interrupt()` | **使用** | 停止鍵，或請求中斷時。 |
| `setModel()` | **使用** | 對話中途換模型。 |
| `setMaxThinkingTokens()`／`thinking`／`effort` | **使用** | 學生選關閉或強度。關閉會明確送出 `thinking: disabled`（`CLAUDE_CODE_EXTRA_BODY`，`models.ts` 的 `thinkEnv`）：SDK 只是不送這個欄位，預設會思考的模型就會繼續想。閘道清單上標明不支援思考的模型不會開。 |
| `setPermissionMode()`／`permissionMode` | **使用** | 大改動先問（`default`）、放手做（`default`，加上 `canUseTool` 自動放行）、只給建議（`plan`，搭配 `planModeInstructions`）。讀取工具標了 `readOnlyHint`，所以「只給建議」也能查資料。 |
| `canUseTool` | **使用** | 介面上真的問學生同不同意（ApprovalQuestion：這次可以／這個對話都可以／不要）。會問的情況：一次改 3 項以上任務的日期、一次加 6 項以上任務、建立計畫、讀網頁或上網搜尋。選「都可以」時，把 SDK 給的 `suggestions` 當 `updatedPermissions` 回傳。 |
| `AskUserQuestion`（內建） | **使用** | 透過 `canUseTool` 回答（`updatedInput.answers`），用 ApprovalQuestion 顯示，含「其他」。取代舊的自訂選擇題工具。 |
| `toolConfig.askUserQuestion.previewFormat` | 不用 | 選項都是很短的讀書選擇，沒東西可以預覽。 |
| 清單工具（`TaskCreate`／`TaskUpdate`／`TaskList`） | **使用** | 回覆下方的即時清單。這版 CLI 用它們取代 `TodoWrite`。 |
| `TodoWrite` | 沒有 | 這版 CLI 的工具裡沒有，上面的清單工具就是它的後繼。 |
| `WebFetch` | **使用** | 要先問過學生；讀過的網頁變成引用來源（StreamingText sources）。CLI 用來摘要網頁的那次呼叫走快速模型（`ANTHROPIC_DEFAULT_HAIKU_MODEL`）。 |
| `WebSearch`（provider 自己的 `web_search`） | **provider 有就用** | 每個模型用一個很小的請求探測一次（`search.ts`），結果快取一天；回 400「does not support web_search」就是沒有。目前閘道上 qwen、gpt 都回沒有；GLM 那類端點或 Anthropic 本身有。閘道管理者可以替 `yuhuanstudio` provider 開啟 web_search。 |
| Nook 的 `search_web`（MCP） | **其他情況使用** | `NOOK_SEARCH_PROVIDER` 設成 tavily／brave／searxng，任何模型都能搜尋；結果變成引用來源。 |
| `agents`（子代理）＋ Task／`Agent` 工具 | **使用** | 規劃師 `planner`、家教 `tutor`、記憶整理 `curator`（快速模型）、閱讀助手 `reader`（讀長資料，交回有出處的重點）。登入時家教和閱讀助手可以讀學生的資料和工作區（不能寫）。在時間軸上巢狀顯示（`parent_tool_use_id`，加上 `task_progress` 的摘要）。 |
| 內建的子代理（Explore、Plan、fork） | **刻意關掉** | 它們是寫程式用的。`CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS=1`；Nook 有自己的 `general-purpose`（工作區、資料、沙盒），技能指定了 Nook 沒有的助手就交給它。不能再往下派。 |
| `agentProgressSummaries` | **使用** | 子代理那一列會顯示它正在做什麼。 |
| `forwardSubagentText` | 不用 | 巢狀時間軸已經顯示子代理的每一步；把它的全文也轉出來會和回答重複。 |
| `hooks` | **使用** | `SessionStart`：個人資料、近期紀錄、計畫、待回頭的事。`UserPromptSubmit`：現在的狀態、分享了什麼、到期的事。`PreToolUse`：子代理規則、換模型後搜尋還能不能用、記下 tool-use id 給 bridge 對應結果。`PostToolUse`／`PostToolUseFailure`：步驟、清單、來源。`SubagentStart`。`PreCompact`：整理進記憶。`Stop`：說做了卻沒做的回覆退回一次（`claims.ts`）、排定整理。`SessionEnd`。`Notification`：顯示在對話裡。 |
| 其他 hook（`PermissionRequest`、`PermissionDenied`、`PreModelSwitch`、`TaskCreated`、`Elicitation`、`FileChanged`、`WorktreeCreate`…） | 不用 | 這些已經由 `canUseTool` 和串流處理，或是關於檔案、worktree、MCP 授權，夥伴都用不到。 |
| 同程序 MCP server（`createSdkMcpServer`、`tool()`） | **使用** | Nook 自己的工具：透過 bridge 在頁面上執行的工具（回傳真實結果、可復原）、記憶、回想、計畫、待回頭的事、搜尋。 |
| 設定檔／stdio／HTTP 的 `mcpServers`、`setMcpServers` | 不用 | 需要的工具都在同一個程序裡；學生的資料不交給第三方 server。 |
| `plugins`＋`skills`（Skill 工具、斜線指令） | **使用** | `agent-plugin/` 裡有 `nook:plan`、`nook:split`、`nook:quiz`、`nook:explain`、`nook:review`。輸入框打 /計畫 /拆任務 /考我 /解釋 /回顧 會送出對應的技能。 |
| `outputFormat`（json_schema） | **使用** | 主動提醒、整理記憶、對話標題，都用快速模型產生結構化輸出（`structured()`）。 |
| `promptSuggestions` | **使用** | 預測的下一個問題，顯示成最後一則回答下面的「接著問」。 |
| `includePartialMessages` | **使用** | 串流顯示文字與思考。 |
| 模型大小（`CLAUDE_CODE_MAX_OUTPUT_TOKENS`、`…_MAX_CONTEXT_TOKENS`、`…_AUTO_COMPACT_WINDOW`） | **使用** | Claude 以外的模型都照閘道模型清單的 `max_tokens`、`max_input_tokens` 設（`models.ts` 的 `sizeEnv`）；不設的話，SDK 會當成上下文 1M、一次最多寫 32,000 token。SDK 自己的上限是 128,000。 |
| `maxTurns` | **使用** | 每一輪最多 60 步（`NOOK_AGENT_MAX_TURNS`），真正的上限是花費。到上限時會說做好的都在工作區，說「繼續」就接著做。 |
| `maxBudgetUsd` | **使用** | 每個 session 的上限（`NOOK_AGENT_SESSION_USD`，預設 3）。 |
| `fallbackModel` | **有指定才用** | 只看 `NOOK_AGENT_FALLBACK_MODEL`。以前沒設就用清單上的下一個，模型忙線時會由別的模型、以別的價格、掛著原本的名字回答。 |
| 回傳結果裡的 `total_cost_usd`／`usage` | **使用** | 和次數一起算進每日額度（`agent_usage.cost_micros`、`NOOK_AGENT_DAILY_USD`）。 |
| `taskBudget` | 不用 | 還是 alpha，需要的 beta header 閘道不會轉送。 |
| `systemPrompt`（自訂字串） | **使用** | 夥伴的個性和記憶規則；用自訂提示，不用 Claude Code 寫程式用的提示。 |
| `settingSources: []`、自己的 `cwd` 與 `CLAUDE_CONFIG_DIR` | **使用** | CLI 看不到這個 app 的檔案、伺服器的 ~/.claude 或使用者的技能（`NOOK_AGENT_DIR`）。 |
| `env` | **使用** | 把模型別名指向設定好的模型、關掉內建代理、關掉遙測和非必要連線。 |
| Read、Write、Edit、Glob、Grep | **使用：登入後、只限工作區** | PreToolUse 守門用真實路徑比對，工作區以外和 `.claude/` 底下一律拒絕（見上方「工作區」）。房間的資料仍然透過 Nook 自己的工具存取。 |
| Bash | **換成 `bash`** | Nook 自己的工具，用途一樣（`src/lib/agent/sandbox.ts`）：指令在另一個沒有網路和金鑰的容器裡執行（`runner/`），每個人用自己的系統使用者，路徑跟工作區相同。要設 `NOOK_RUNNER`；沒設就沒有 shell，夥伴會照實說。NotebookEdit 關掉。 |
| `sandbox` | 不用 | 它需要 bubblewrap，預設的 Docker 會擋；由獨立的容器負責。 |
| `enableFileCheckpointing`／`rewindFiles` | 不用 | 房間的復原用 Nook 自己的紀錄（每個動作都會回報怎麼撤回）；工作區檔案每輪結束後存回 Postgres。 |
| Cron／ScheduleWakeup／Monitor／RemoteTrigger | 不用 | 「之後再來找你」由 Nook 的 follow-up 加上觀察者處理。這樣也會遵守提醒的頻率限制，而且 session 關掉了也照樣運作。 |
| `onElicitation`、`onUserDialog` | 不用 | 沒有 MCP server 會要帳密，也沒有宣告任何 CLI 對話框。 |
| `agent`（主執行緒代理） | 不用 | 主執行緒就是夥伴本身（自訂系統提示）。 |
| `listSessions`、`getSessionMessages`、`renameSession`、`tagSession`、archive | 不用 | 對話、標題和訊息存在 Nook 自己的資料表裡。這些資料表還記著介面需要的步驟與復原狀態，逐字稿裡沒有。 |
| `spawnClaudeCodeProcess`、`pathToClaudeCodeExecutable`、`executable` | 不用 | 內建的 CLI 執行檔就在同一個容器裡跑。 |
| `betas` | 不用 | 不需要閘道支援的任何 beta 功能。 |
| `toolAliases` | **有沙盒時使用** | `Bash` 轉到 Nook 的 `bash`，為 Claude Code 寫的技能照原樣就能跑。 |
| `settings` | **使用** | `disableAllHooks`、`disableSkillShellExecution`：技能檔案寫什麼都不能在這台伺服器上執行指令（上面的 hooks 是函式，不是指令）。上傳的 SKILL.md 裡會執行指令或給權限的欄位也會拿掉（`skill-md.ts`）。 |
| `strictMcpConfig` | **使用** | 只有程序內的伺服器，不接檔案裡寫的 MCP 伺服器。 |
| `stderr` | **使用** | CLI 自己停掉時，把最後幾行寫進紀錄。 |
| 訊息：`api_retry`、`status`（壓縮中）、`compact_boundary`、`task_progress`、`model_refusal_*`、`mirror_error`、`session_writes_lost`、`permission_denied`、`prompt_suggestion` | **使用** | 前幾種和拒答會在回覆裡說；資料沒存到、工具被拒的寫進伺服器紀錄。 |
| 訊息：`tool_progress`、`task_started`／`updated`／`notification`、`hook_*`、`tool_use_summary`、`session_state_changed`、`thinking_tokens`、`notification`、`informational`、`commands_changed`… | 不用 | 畫面上的步驟已經有同樣的資訊，或屬於背景任務、終端機、claude.ai 帳號（`rate_limit_event`、`auth_status`）。 |
| `accountInfo()`、`supportedModels()`、`supportedCommands()`、`supportedAgents()`、`mcpServerStatus()`、`initializationResult()` | 不用 | 模型、指令、助手由 Nook 決定；用量每次結果都會附上。 |
| `/compact`、`getContextUsage()` | **使用** | 輸入框的 `/compact`（整理對話）和 `/context`（對話用量），`src/lib/agent/commands.ts`。`/clear`、`/usage`、`/help` 在網頁這邊做。 |
| hooks `PostToolBatch`、`UserPromptExpansion`、`StopFailure`、`SubagentStop`、`PostCompact`、`PostModelSwitch`、`MessageDisplay`、`InstructionsLoaded`、`ConfigChange`、`Setup`、`PreSkillShellCommand`、`TaskCompleted` | 不用 | 它們報告的事訊息裡就有，或是跟設定檔、技能的 shell 指令有關，那些 Nook 本來就不開放。 |
| hooks `TeammateIdle`、`WorktreeRemove`、`CwdChanged`、`DirectoryAdded`、`ElicitationResult` | 不用 | 多終端機的團隊、git worktree、外部 MCP 伺服器，這裡都沒有。 |
| 訊息 `task_notification`、`task_updated`、`background_tasks_changed` | 不用 | 助手一律在這一輪裡跑完（`run_in_background: false`），結果就是工具的結果。跨輪的工作用 Nook 自己的背景工作。 |
| 訊息 `hook_*`、`local_command_output`、`plugin_install`、`files_persisted`、`memory_recall`、`conversation_reset`、`worker_shutting_down`、`control_request_progress`、`elicitation_complete` | 不用 | 給終端機、遠端 worker，或上面已關掉的功能用的。 |
| `reconnectMcpServer()`、`toggleMcpServer()`、`setMcpPermissionModeOverride()`、`streamInput()`、`seedReadState()`、`reloadOutputStyles()`、`supportedDialogKinds`、`maxThinkingTokens`、子代理的 `initialPrompt`、`omitClaudeMd`、`autoCompactWindow` 和實驗性欄位 | 不用 | 只有一個在程序內的 MCP 伺服器和一條輸入；思考用 effort 控制；不載入 CLAUDE.md。 |
| `reloadSkills()`、`reloadPlugins()`、`updateSettings()`、`reinitialize()`、MCP 伺服器開關、`readMcpResource()` | 不用 | 技能、模型大小、思考開關改變時重開 session（從存檔接續），連不能就地改的也一起處理。 |
| `stopTask()`、`backgroundTasks()`、`perTaskStopAffordance` | 不用 | 助手在那一輪裡跑完；長工作是 Nook 自己的背景工作，有自己的停止。 |
| `disallowedTools`、`additionalDirectories`、`permissionPrompts`、`permissionPromptToolName`、`allowDangerouslySkipPermissions` | 不用 | `tools` 已經列出僅有的工具，其餘由 PreToolUse 檢查和 `canUseTool` 決定；從不跳過權限。 |
| `extraArgs`、`executableArgs`、`managedSettings`、`projectConfigRoot`、`pluginDelivery`、`mcpServersDelivery`、`verbatimPrompts`、`includeHookEvents`、`debug`、`debugFile`、`sessionStoreFlush`、`loadTimeoutMs` | 不用 | 一個對話配一個內附的 CLI，預設值就對。（開 `verbatimPrompts` 會讓斜線指令失效。） |

### 經過閘道

- 上面每一項都用 `qwen4-35b-a3b`（主要模型）和 `gemini-3.5-flash-lite`（快速模型）對著真的閘道手動檢查過。
- 模型做不到的事會明確降級：
  - 不支援思考：不顯示思考選單。
  - 不支援圖片：不能附圖。
  - provider 沒有搜尋：改用 `search_web`；連那個也沒有時，家教會直說他不能上網查。

## 順序

1. 伺服器對話串、橋接、會回傳真實結果的讀取與行動工具，加上復原。
2. 記憶：個人檔案種類、片段、蒸餾、回想、設定頁。
3. 計畫。
4. 觀察者、把關、提醒泡泡、待追蹤。
5. 介面重設計（可以和 1–4 並行，用的是同一組事件）。
6. 分流與額度。

每一步都附測試：
- 單元測試：把關規則、蒸餾解析、橋接逾時。
- 端對端（用腳本模擬模型）：工具來回加復原、專注後的主動提醒、兩台裝置同一個對話串。
- 真的接上 gateway 跑一次並截圖。
