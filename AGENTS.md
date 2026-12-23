# Tripline

## Matt Pocock skill 工作流

程式變更一律走這個流程，不疊用其他 skill 框架。Do not invoke `/tp-team`（已退役）。

`/grill-with-docs → /to-spec → /to-tickets → /implement → /code-review → /pr`

1. **釐清 `/grill-with-docs`**：能從 repo 查到的自己查；擁有者確認共識前不實作。定案的詞彙寫進 `GLOSSARY.md`；難以逆轉、缺脈絡會困惑、有真實取捨三者都成立才開 ADR。
2. **規格 `/to-spec`**：工作需要跨 session 時使用。提出最少、最高層的既有測試 seam，經擁有者同意後發到 GitHub Issues，標 `ready-for-agent`。
3. **拆票 `/to-tickets`**：只在需要多個可獨立驗證的垂直切片時使用。標明 blocking，經擁有者同意才建票。
4. **實作 `/implement`**：在 feature branch 上進行，內部以 `/tdd` 一次一個紅綠切片，最後跑完整測試。整份 spec 一次做完用 `/implement-spec`。
5. **審查 `/code-review`**：從固定的比較點審查，Standards 與 Spec 分開列，處理完所有採納的問題。
6. **出貨 `/pr`**：開 PR，不直接推 `master`。CI 通過且擁有者同意後以 merge commit 合併。部署見 `docs/deploy.md`。

- 單一 session 做得完、已定案的小改動可以直接 `/implement`。
- 步驟 1–3 在同一個 context 完成，不中途 compact；接近上限用 `/handoff`。每張票的 `/implement` 用新的 context。
- **Mockup-first hard gate**：新頁面或新元件（版面有變化）先用 `/prototype` 做可比較的原型，擁有者同意後才寫 React。修 bug、token 修正、只調 prop、不影響 UX 的重構除外。

### 其他入口

| 情境 | 用 |
|---|---|
| Bug、效能退化 | `/diagnosing-bugs`，先建立會變紅的指令再修 |
| 外部進來的 issue | `/triage`；`/to-tickets` 產的票不用再 triage |
| 大到一個 session 裝不下、方向未明 | `/wayfinder`，產出決策後交給 `/to-spec` |
| 單一已定案的行為 | `/tdd` |
| 模組介面、架構 | `/codebase-design`；整體保養用 `/improve-codebase-architecture` |
| 詞彙、ADR | `/domain-modeling` |
| 查資料 | `/research` |
| 建置結束後的回顧 | `/retro` |

### 哪些 skill 可以自主呼叫

- **只能由擁有者輸入 `/name`**：`ask-matt`、`grill-with-docs`、`grill-me`、`to-spec`、`to-tickets`、`implement`、`implement-spec`、`triage`、`wayfinder`、`improve-codebase-architecture`、`handoff`、`retro`、`setup-matt-pocock-skills`、`teach`。
- **agent 可自主呼叫**：`tdd`、`code-review`、`diagnosing-bugs`、`domain-modeling`、`codebase-design`、`prototype`、`research`、`grilling`、`pr`、`wizard`、`writing-for-agents`。
- 沒出現在 session 的 skill 清單不代表沒安裝。Codex 裝在 `~/.agents/skills/`，Claude Code 裝在 `~/.claude/plugins/cache/`。

### 設定

- **Issue tracker**：GitHub Issues（`raychiutw/trip-planner`），用 `gh` 操作。見 `docs/agents/issue-tracker.md`。
- **Triage labels**：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。見 `docs/agents/triage-labels.md`。
- **Domain docs**：single-context，根目錄 `GLOSSARY.md` 與 `docs/adr/`，探索程式碼前先讀。見 `docs/agents/domain.md`。

## 版號規則

格式是 `主版.次版.修訂`（`x.y.z`）。Tripline 四個 repo（Web、API、App、Agent）各自獨立編號，不必相同。

| 遞增 | 什麼時候 |
|---|---|
| 主版 `x` | 舊版不能再用，或產品大改版。由擁有者決定 |
| 次版 `y` | 新功能，或使用者明顯感覺得到的改變；修訂歸零 |
| 修訂 `z` | 修正問題、小幅調整 |

- 一版有多項改動時，取最高的一級。
- 版號只增不減，發過的不重用。
- 只改文件或 CI、使用者不受影響時，不遞增版號。
- 功能 PR 不改版號；發版 PR 集中改版號與 CHANGELOG。只有一個 PR 的版本可以直接在那個 PR 改。
- `CHANGELOG.md` 寫使用者看得懂的變更並附票號。
- 發版要改的檔案與流程：`docs/versioning.md`。改規則時兩邊一起改。
