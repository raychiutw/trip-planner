# Tripline

Cloudflare Pages + D1 + React SPA + V2 OAuth. No global admin — owner/permissions + service-token ops scope.

## Development workflow (Matt Pocock official chain)

`/grill-with-docs → /to-spec → /to-tickets → /implement → /code-review`

Follow the applicable steps in this order. Do not implement while shared
understanding, a test seam, or a ticket breakdown is still awaiting user
approval. `/to-spec` and `/to-tickets` are durable multi-session handoff steps;
a small, settled, single-session change may proceed directly to `/implement`.

1. **Clarify — `/grill-with-docs`**: for ambiguous work, ask one question at a
   time, answer repository facts by inspecting the code, and do not implement
   until the user confirms shared understanding. Update `GLOSSARY.md` only for
   settled domain vocabulary; create an ADR only for a hard-to-reverse,
   surprising decision with a real trade-off.
2. **Specify — `/to-spec`**: for work that needs a durable spec, propose the fewest existing,
   highest-level test seams and get user approval. Then synthesize the agreed
   conversation without reopening requirements and publish the PRD to GitHub
   Issues with `ready-for-agent`.
3. **Slice — `/to-tickets`**: use only when multiple context-sized tracer-bullet
   slices are useful. Each ticket must be end-to-end and independently
   verifiable, declare real blockers, and use `ready-for-agent`. Present the
   breakdown and obtain user approval before creating any ticket. Publish
   blockers first and work only the unblocked frontier, one ticket per fresh
   context. Do not manufacture tickets for work that fits one implementation
   session.
4. **Build — `/implement`**: start only from an approved spec or ticket and on a
   feature branch. Use the pre-agreed seams; `/implement` drives `/tdd`
   internally, one red-green behaviour at a time, with targeted tests and
   typechecks during the loop and the full suite at the end.
5. **Review — `/code-review`**: review from a pinned fixed point with Standards
   and Spec findings kept separate, then resolve every accepted finding.

After the official chain, apply Tripline's repository-local release policy:
verify user-facing behaviour, then publish a GitHub PR from a feature branch
with normal `git` / `gh`. The feature-branch, PR, and mockup gates below are
Tripline rules, not upstream Matt Pocock chain steps.

Standalone routing remains available when the full chain is unnecessary:
bugs use `/diagnosing-bugs`; architecture/interface questions use
`/codebase-design`; a concrete, already-settled
single behaviour may use `/tdd` directly.

Official upstream references:
[workflow](https://github.com/mattpocock/skills/blob/2ab958093e83e0ec752e6c1c5932da465bf23e0c/docs/engineering/grill-with-docs.md#L42-L50),
[`to-spec`](https://github.com/mattpocock/skills/blob/2ab958093e83e0ec752e6c1c5932da465bf23e0c/docs/engineering/to-spec.md#L13-L37),
[`to-tickets`](https://github.com/mattpocock/skills/blob/2ab958093e83e0ec752e6c1c5932da465bf23e0c/docs/engineering/to-tickets.md#L13-L42),
[`implement`](https://github.com/mattpocock/skills/blob/2ab958093e83e0ec752e6c1c5932da465bf23e0c/docs/engineering/implement.md#L13-L29), and
[`code-review`](https://github.com/mattpocock/skills/blob/2ab958093e83e0ec752e6c1c5932da465bf23e0c/docs/engineering/code-review.md#L13-L31).

When multiple skill frameworks could apply and the user has not named one, use this priority:

1. Matt Pocock engineering skills in `~/.agents/skills/`

Do not stack duplicate workflows. Use a lower-priority framework only when the
Matt Pocock skills do not cover the task or the user explicitly requests it.
`/tp-team` is no longer a required or supported entry gate.

## Hard Rules (sync with CLAUDE.md)

- **Code change → follow the Matt Pocock workflow above first. Do not invoke `/tp-team`.** 行程資料由擁有者的 Bot 透過公開 MCP 處理（ADR-0018）。
- Read `CLAUDE.md` for project facts, naming history, and non-conflicting hard
  rules. If its legacy agent pipeline conflicts with the official Matt Pocock
  chain above, this `AGENTS.md` workflow controls.
- **Mockup-first hard gate**：所有 new page / new component（≥1 layout 變化）→ `/prototype` 的 UI branch 產生可比較 prototype → user sign-off → 才寫 React。Bug fix / token drift / 純 prop tweak / 內部 refactor (無 UX 變化) 例外。
- Feature branch + GitHub PR. Never push master directly.
- Agent tool only for worktree isolation.
- Browser verification: use the repo Playwright e2e; never `mcp__claude-in-chrome__*`.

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

## Naming history

重點:

- **v2.23.0+**: Google Maps Platform — OSM / Nominatim / Overpass / ORS / Haversine 全 ripped out，no fallback
- **v2.27.0+ (migration 0057+0058)**: `trip_entry_pois` junction table (1 entry × N POI: master sort_order=1 + alternates)
- **v2.29.x (migration 0061-0063)**: `trip_pois` 整表 + `saved_pois` 全 DROP，metadata 改 `pois` master / `trip_entry_pois` / `trip_days.hotel_poi_id`
- **v2.31.13-15-27 bug 家族**: camelCase 對齊 — backend `deepCamel` 回 camelCase，frontend type 寫 snake → 永遠讀 undefined → silent filter 0 result。**寫 type 前確認 backend response shape**
- **v2.33.5x-67**: 完整 code review sweep (rounds 1-17) — OAuth security / CSP / sqlite_sequence / vitest workspace / shared factory defer 等

## Layout

`src/` SPA · `functions/s`、`functions/trip` Pages Functions（僅 OG meta，不是 API；API 在 trip-planner-api，舊入口已於 #1627 刪除）· `migrations/` D1 · `tests/` · `css/tokens.css` Tailwind 4.

Desktop ≥1024px: 2-col timeline + sticky map. Mobile: 5-tab nav + account header sheet.

## Dev

```bash
npm run dev:init   # local SQLite
npm run dev        # vite 5173 + wrangler 8788
```

本機不需要 `.dev.vars`：舊入口與 mock auth 已刪除（#1627），Pages Functions 只用 `DB` binding。
Prod `TRIPLINE_API_URL`: funnel listens `:443`, not `:8443`.

## Deploy（stage／production 分流，#1825）

**合併 master 只部署 stage，正式上線只能手動觸發 `deploy-production.yml`。** 流程、守門、發版步驟與回退都在 [`docs/deploy.md`](docs/deploy.md)。要點：

- `public/_headers` 的 CSP `connect-src` 只寫佔位符 `__API_ORIGIN__`，build 時依 mode 取代；`src/lib/accessTokens.ts` 的 `publicMcpUrl()` 由 `VITE_API_BASE_URL` 推導，**不要在原始碼寫死任何環境的 api 網址**（`scripts/scan-dist.sh` 零例外）。
- 部署 workflow 的結構以 YAML 語法樹守門（`scripts/workflow-guards.rb` 與 purrdr.ios 同一份實作、`scripts/workflow-spec-*.rb`），測試與 mutation 在 `scripts/tests/`，CI 的 `release-guards` 跑。改 workflow 結構要同步改守門與測試。
- 發版：遞增 `package.json` 版本並寫 `CHANGELOG.md` 段落 → 合併 → stage 驗證 → 手動觸發 production。

## Design SoT

For this Web/PWA, apply WCAG 2.2 to web accessibility acceptance, Apple HIG as the iOS/macOS interaction reference, and the owner-approved decisions in `DESIGN.md` to product styling (the old mockup files were removed). Native pt values are not CSS px requirements. See [`DESIGN.md` — Web 設計驗收與來源](DESIGN.md#web-設計驗收與來源) for source-specific thresholds, brand exceptions, and unresolved cases. Do not copy AI-generated example imagery as a visual specification. Resolve conflicts with the owner before changing a settled design; the prototype gate above applies to new layout regardless of old project exemptions.

## Skill Routing

Match → invoke the Matt Pocock `Skill` first.

- Requirements / decisions + docs → `/grill-with-docs`
- Existing discussion needing a durable handoff → `/to-spec`
- Multi-session, multi-slice delivery plan → `/to-tickets`
- Bug / regression → `/diagnosing-bugs`
- Approved spec / ticket, or settled single-session change → `/implement`（internally drives `/tdd`）
- Concrete single behaviour without a full spec → `/tdd`
- Module architecture / interface alternatives → `/codebase-design`
- Throwaway UI or logic validation → `/prototype`
- Code review → `/code-review`
- User-facing verification / durable issue filing → repository tests or browser + normal `gh`


Detail: `ARCHITECTURE.md`, `GEMINI.md`, `DESIGN.md`, `docs/agents/`.
Prod: https://trip-planner-dby.pages.dev/

## Agent skills

### Issue tracker

Issues and PRDs are tracked in GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default mattpocock/skills triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Use the single-context domain docs layout. See `docs/agents/domain.md`.
