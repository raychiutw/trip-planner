# Design System — Tripline（V2 柔褐三色）

> **設計來源與適用範圍**：這是 Web/PWA。網頁的可測驗收以 [WCAG 2.2](https://www.w3.org/TR/WCAG22/) 的適用成功準則為準；Apple HIG 是 iOS/mobile 與 macOS/desktop 互動的設計參考，不能把 native pt 數值或平台 API 直接當成 Web/CSS 要求。`DESIGN.md` 記錄本專案已拍板的版面、品牌與高於標準的目標；`css/tokens.css` 是現行 token 值的權威。若來源衝突，先辨明「網頁要求／原生建議／owner 決策」並討論，不默默覆寫 owner 決策。具體口徑見下方「Web 設計驗收與來源」。
> **歷史決策（2026-07-23，grill v2）**：owner 採 Apple HIG 作為平台互動方向，合規計畫見 `docs/plans/apple-hig-compliance/`（W0–W15 已完成）。品牌例外為 terracotta 受控 tint、Inter web font、timeline editorial no-glass。**該已完成 effort 的 mockup 豁免只適用當時工作；新 page/component 有 layout 變化仍須依 `AGENTS.md` 先做可比較 `/prototype`、取得 user sign-off。**
> grill v2 五決策：① 平台模型 **C**（web 鏡像 app #82，桌機輸入走 macOS）｜② IA **4-tab + 帳號 header sheet**（supersede 同日 #1120 五-tab；2026-12-20 起主 tab 改為五個，加入分帳，見 [ADR-0017](docs/adr/0017-five-root-tabs-with-expense.md)）｜③ 色彩 **system 語意色底 + terracotta 受控 tint**｜④ 刪除 **無 undo + server-confirm-before-remove + 高影響 reauth**｜⑤ 平台翻譯 SF-風描邊 icon／`backdrop-filter` glass+fallback／省 haptic／系統返回／留 Inter。

## Web 設計驗收與來源

| 問題 | 官方來源與適用範圍 | Tripline 的執行方式 |
|---|---|---|
| 指標尺寸 | [Apple HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) 表列 iOS/iPadOS **預設 44×44 pt、最小 28×28 pt**；macOS **預設 28×28 pt、最小 20×20 pt**。這些是原生 point，不是 CSS pixel。[WCAG 2.2 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum) 的 Web AA 門檻為 **24×24 CSS px**，附 spacing、equivalent、inline 等例外；[2.5.5](https://www.w3.org/TR/WCAG22/#target-size-enhanced) 的 **44×44 CSS px 是 AAA**，亦有例外。 | 既有 mobile 主操作 **44×44 CSS px** 是 owner 採用的舒適度目標，非一項 HIG/WCAG AA「最小值」。小圖示可有較大的實際 hit area；對低於目標的既有例外，逐項驗 WCAG 2.5.8 的尺寸、間距或等效入口，不能因稱作 drag handle 就自動豁免。桌機也驗 Web AA，並依密度與操作情境採用已拍板的設計值。 |
| 文字與圖形對比 | [WCAG 2.2 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum)：AA 一般文字 **4.5:1**，大字 **3:1**；[large scale 定義](https://www.w3.org/TR/WCAG22/#dfn-large-scale) 為至少 **18 pt** 或 **14 pt bold**（CJK 可用等效尺寸），不能套成「任何 bold 都 3:1」。[1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast)：辨識 UI 元件／狀態或理解內容所必需的圖形 **3:1**，純裝飾不在此範圍。[Apple HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) 的 native 對比表另列 bold 3:1；它是 Apple app 指引，不取代 Web 門檻。 | Web 交付按實際字體大小、粗細、背景與用途驗 WCAG AA；品牌文字、插畫附帶文字和圖示逐項判斷是否屬 logo、裝飾或承載資訊。`5.0:1` 是部分 token 的內部安全邊際，非標準。已核准但低於 Web 門檻的視覺例外要記錄替代資訊和待決風險，不得宣稱合規。 |
| 鍵盤焦點 | [WCAG 2.2 2.4.7](https://www.w3.org/TR/WCAG22/#focus-visible) 要求可見焦點（AA）；[2.4.11](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) 要求焦點不完全被遮住（AA）；[2.4.13](https://www.w3.org/TR/WCAG22/#focus-appearance) 的幾何／對比是 AAA。辨識焦點所必需的視覺資訊亦依 [1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast) 檢查。 | 保留現行 `--color-focus-ring` 與 2px outline/offset 的 owner 選擇，驗證各背景與縮放下可見且不被遮住；不要稱作者自訂 CSS outline 為「系統效果」或把 2.4.13 說成 AA。 |
| 地圖歸因 | [Google Maps JavaScript API policies](https://developers.google.com/maps/documentation/javascript/policies) 要求保留、不得遮蔽 Maps 內建歸因；Google Map 已可見歸因時無須另加一份。 | 版面、玻璃層與浮動 controls 不得蓋住內建 Google Maps logo／文字歸因；地圖內容在非 Google Map 呈現時另按來源政策檢查。 |

**視覺範例的角色**：AI 產生的示意圖片只能幫助討論，不能當視覺 SoT 或照圖複製。實作以 owner 已核准的 mockup、此文件、現行 tokens 及可測的 Web 行為為準；檢視真實 mobile/desktop、字級縮放、對比、焦點、目標尺寸與地圖歸因。維持下方已拍板的暖色 editorial 方向與品牌例外，不以示意圖新增另一套風格政策。新 layout 依 `AGENTS.md` 的 prototype gate。

**跨寬度版面守門與字級規則（#1445，2026-10-26 設計審查）**：`tests/e2e/design-review-guard.spec.js` 以一份頁面清單 × 195／360／390／1440 寬 × 淺色／深色／手動深色載入頁面，斷言浮層在視窗內、內容不被浮動 tab bar 蓋住、axe 對比與連結辨識、Esc 關閉並還焦、大字型標題等比放大、tab bar 不超出視窗、手機點擊區 ≥44px、Day tab 溢出時有捲動提示、地圖頁玻璃層數 ≤6、每頁恰好一個 h1。新頁面加進清單即被涵蓋。**字級**：標題、主要資訊、marker 與地圖卡片一律用 rem（隨使用者字級放大）；手機 root 是 106.25%（17px），為使 100% 下尺寸不變，手機值寫 px÷17（`css/tokens.css` 檔尾的 `max-width: 760px` 區塊與 `--marker-font-size`）。10px eyebrow 等小字的最小字級口徑仍待 owner 決定（HIG 11 pt vs CSS px vs WCAG）。

**待決／逐頁驗證**：`LandingPage` 插畫白色數字的低對比已由 owner 選擇保留（下方 Day palette 記錄），但應按該 SVG 在實際頁面的語意與 WCAG 1.4.3 適用例外另行判定，不能僅憑 `aria-label` 宣稱視覺對比通過。24px drag handle、`prefers-contrast: more` 自訂色（#1176）與各地圖 overlay 對歸因的遮擋也須在實際頁面驗證。本票不更改上述已拍板視覺或替 owner 核准新的豁免。

## Product Context
- **What this is:** 行程共享網站 — 旅伴可以瀏覽精美行程表（時間軸、餐廳推薦、飯店、地圖導航）
- **Who it's for:** 旅伴（家人朋友），非技術人員，旅行中在手機上使用
- **Space/industry:** 旅行行程規劃，偏向個人/小團體（非商業旅遊平台）
- **Project type:** Mobile-first PWA（React SPA + Cloudflare Pages）

## Aesthetic Direction
- **Direction:** Warm editorial — 明信片／旅遊雜誌的暖色排版，cream-paper + 焦糖陶土
- **Decoration level:** Restrained — 靠排版、留白、hairline、柔褐三色（主柔褐 + sage + 粉）支撐畫面，不靠裝飾 SVG
- **Mood:** 旅途上的溫度、紙本旅遊書的安心感。奶油底（`#FFFBF5`）+ 柔褐 焦糖（`#8A6038`，淺色全站唯一品牌色，#1572）accent 把行程資訊保持主角，避免 SaaS 冷藍感
- **Differentiation:** 暖調 V2 柔褐三色（主柔褐 + sage 交通 + 粉 活動/收藏；非六主題切換、非冷色 Ocean）、Airbnb 式三層陰影但 rgba 用暖棕（`rgba(42, 31, 24, …)`）、Inter + Noto Sans TC 排版
- **Reference sites:** Airbnb（card + shadow）、Apple HIG（tap target、subheadline）、Anthropic Claude Design 稿（Okinawa Trip Redesign/Mobile）、`docs/design-sessions/mockup-trip-v2.html`（V2 canonical mockup）

> **⚠️ V3 Apple Music 改版進行中（2026-07-17，桌機 React）。** 語意三色（sage 交通 / 粉 收藏活動）**退場**。SoT 轉移到 `trip-planner.flutter/docs/discovery/design.md` §2 + 桌機 mockup `docs/design-sessions/2026-07-15-v3-apple-music-desktop.html`。**Phase 1（v2.55.88）已 ship**：`--color-accent-2/-3` 在 tokens.css 收斂成單一柔褐 accent（全站不再彩虹）+ dark mode 換中性深灰（**v2.56.4 owner「全黑太多、tab 也黑，參考 HIG」→ 整條 iOS system gray 往上抬一階**：base `#1C1C1E`/surface `#2C2C2E`/tertiary `#3A3A3C`/hover `#48484A` + accent `#D0A576`（2026-11-14 #1702 由 `#CBA06E` 改 App 單一值），取代原近黑 `#121214` 系與下方舊暖褐 dark 表）。**卡片 neutral surface + 去封面/常駐 sidebar/單層 DAY selector 是後續 Phase**——下方三色表為歷史，逐 Phase 改寫。見 memory `project_v3_desktop_redesign`。

## Palette — V2 柔褐三色（canonical source: tokens.css `@theme`）
| Token | Hex | 用途 |
|-------|-----|------|
| `--color-accent` | `#8A6038` | UI chrome 唯一主色（active 指示、邊框、裝飾圖示、tint 底），淺色全部 accent 系列 token 同值（#1572 收斂） |
| `--color-accent-deep` | `#8A6038` | hover / pressed |
| `--color-accent-text` | `#8A6038` | 疊頁面／表面色（`-background`／`-secondary`／`-tertiary`／`-hover`）的**文字色** |
| `--color-accent-text-on-tonal` | `#8A6038` | 疊同色系 tint（`-subtle`／`-bg`）的**文字色** |
| `--color-accent-fill` | `#8A6038` | 實心填色面（主要按鈕等）+ `--color-accent-foreground` 白字；**不再用於 tab 選中**（見 [ADR-0013](docs/adr/0013-selection-style-tonal-bg-solid-icon.md)） |
| `--color-switch-thumb` | `#FFFFFF` | 開關（switch）的圓鈕，深淺色都維持白色（iOS 慣例） |
| `--color-selected-fg` | 淺 `#6F4C2C`／深 `#D0A576` | **選中前景**（root tab／Day tab／側欄選中的 icon 與 label），底是 `--color-accent-bg`；對 accent-bg 6.31／5.74、頁面底 7.42 |
| `--color-accent-subtle` | `#F6EFE6` | badge bg、selected row |
| `--color-accent-bg` | `#F1E8DE` | accent panel |
| `--color-background` | `#FFFBF5` | page bg |
| `--color-secondary` | `#FAF4EA` | card bg |
| `--color-foreground` | `#2A1F18` | body text |
| `--color-muted` | `#6F5A47` | secondary text |
| `--color-border` | `#EADFCF` | hairline |
| `--color-line-strong` | `#C8B89F` | divider strong |

> **Day palette exception**: 10 色 Tailwind -500（sky/teal/amber/rose/violet/lime/orange/cyan/fuchsia/emerald）**只用於地圖 polyline 與 entry card**（map polyline + Map page bottom entry card num/eyebrow）。對應 Data Visualization 例外。**Day 指示 tab（day strip / MapDayTab）嚴守 柔褐主色 accent 統一色系**（idle eyebrow muted、active accent-bg 淡柔褐底 + selected-fg，ADR-0013），**地圖與 Trip 明細頁一致、都不套 dayColor**（owner 2026-07-24「地圖模式 day tab 移除依日期不同顏色，回到統一色系」；此前地圖 day strip eyebrow 曾套 per-day 色，已退場）。理由：多色服務於地圖 N 條 polyline 視覺區分需求；day tab chrome 一致性更重要，且淺色天（amber/lime）在膠囊上對比不足。

> **落地頁插畫示意色 `--d1..--d4`**（2026-09-24）：`LandingPage` 的 SVG 插畫用一組**插畫專用**柔和色（淺色 `#C9857F` / `#7FA8C9` / `#8FBF8A` / `#C9A97F`，`body.dark` 另一組較亮），值取自 owner 核准的視覺 SoT `docs/design-sessions/2026-07-20-landing-page-FINAL-variantB.html`，定義在該頁 `SCOPED_STYLES`、範圍限 `.tp-lp`。**不是上面的 Day palette，也不擴大它的使用範圍。** hero 停留點圓圈裡的白色數字對比偏低（淺色 2.1–2.9:1）是 mockup 原設計，owner 2026-09-24 決定維持（屬插畫附帶文字，SVG 以 `aria-label` 描述）。

> **Day palette 的文字用深階 `--day-text-1..10`**（#1168，owner 2026-07-25 拍板）：上面那組 -500 是**填色／描邊用的飽和色，一律不得直接當文字色** —— 實測當淺底文字 **10 色全部不達 AA**（疊 `--color-background`：lime 1.92 / amber 2.08 / cyan 2.35 / teal 2.41 / emerald 2.46 / sky 2.69 / orange 2.72 / fuchsia 3.35 / rose 3.56 / violet 4.11，門檻 4.5）。因此每色各補一顆**文字專用**深變體，關係同 `--color-accent-text` 之於 `--color-accent`。
>
> | 用途 | 用哪個 |
> |---|---|
> | polyline stroke | `dayColor(n)` — 原飽和 -500 |
> | entry card `num` **圓框**（非文字） | `dayColor(n)` — 原飽和 -500 |
> | entry card `num` **數字**、`day` eyebrow **文字** | `dayTextColor(n)` → `var(--day-text-N)` |
> | 地圖 marker 的**編號**（#1445） | `DAY_TEXT_ON_WHITE[n-1]`（固定 hex，與 `:root` 淺色 `--day-text-N` 同值）。marker 底色恆為白、不隨主題，`var(--day-text-N)` 在深色會換成給深底用的淺色，疊白底反而更差，所以不用變數；描邊仍是飽和色與 polyline 對應 |
>
> **取值口徑**：淺色降亮度到「疊頁面底 `#FFFBF5` 與列印底 `#FFFFFF` 兩者的較差值 ≥5.0」；深色方向相反要更淺，且**原色有 9/10 本來就達標**（疊 `#1C1C1E`：lime 8.61…rose 4.63），只有 violet 4.02 真不足，故深色多數維持原值以保住與 polyline 的一致性，僅把 rose/violet/fuchsia 三顆往白插值到 ≥5.0。逐色數字寫在 `css/tokens.css` 的 `--day-text-*` 區塊，守衛在 `tests/unit/day-palette-text.test.ts`。
>
> ⚠️ **`5.0` 是本專案的內部安全邊際，不是任何標準的門檻，不得當成合規事實引用。** Web 的 3:1 大字資格依上方 WCAG 1.4.3 的 large-scale 定義；Apple HIG 的 native bold 表格不能套到任何大小的 Web 粗體字。之所以抓 5.0，純粹是因為貼著 4.5 的值在底色微調時會靜默掉到門檻以下，而這個 repo 已經因此痛過（見 §Color Approach 的對比雙軌）。
>
> 🔴 **不要用「某個既有 token 只有 4.2、不到 5.0」當作必須新造 token 的理由** —— 那是把內部邊際講成合規需求。#1176 的歷史評估曾以 Apple HIG 的 native bold 表格討論 11px 粗體；Web 文字仍須按上方 WCAG 1.4.3 判定，4.12:1 的 11px 粗體未達一般文字 4.5:1。**先確認適用標準，再談邊際與修法。**
>
> ⚠ **`num` 的對比 e2e 掃不到**：day 序號在行程 ≤9 天時是單一字元，axe 的 color-contrast 對 1 字元元素一律歸 incomplete（`messageKey: shortTextContent`），而 e2e 只讀 violations。它只能靠上述單元守衛，別以為 e2e 全綠就代表沒問題（同 §Color Approach 記的 accent 徽章盲區，這是第二現場）。

## Typography

### Font Stack
- **Primary:** `Inter` — Web font，400/500/600/700 weight
- **CJK Secondary:** `Noto Sans TC` — 中文字體優先於系統字
- **Fallback:** `"PingFang TC", "Microsoft JhengHei", -apple-system, BlinkMacSystemFont, system-ui, sans-serif`
- **Rationale:** Inter 處理英文、數字、時間、UI label；Noto Sans TC 穩定中文顯示；系統字做最後 fallback
- **Loading:** `<link>` 預連線 + `display=swap`（不阻擋首屏）

### Type Scale

桌機與 compact 使用同一組 font family，但各自有一套角色型字級。所有頁面與元件應吃 token，不直接寫零散 `font-size`。

| Token | Desktop | Compact | Weight | 用途 |
|-------|---------|---------|--------|------|
| `titlebar` | 20px / 28px | 18px / 24px | 700 | Sticky titlebar 單行標題 |
| `page-title` | 28px / 36px | 24px / 32px | 700 | 內容區主標題、行程名稱 |
| `section-title` | 20px / 28px | 18px / 26px | 700 | 內容 section 標題 |
| `card-title` | 17px / 24px | 16px / 24px | 700 | 卡片標題、stop name |
| `body` | 16px / 26px | 16px / 26px | 400 | 主要中文內文 |
| `support` | 14px / 22px | 14px / 22px | 400 | 輔助文字、描述、提示 |
| `footnote` / `support` | 14px / 22px | 14px / 22px | 400 | 介於 body 與 label 之間（chat preview / list meta / micro UI），對齊 `--font-size-footnote`（tokens.css 0.875rem） |
| `label` | 12px / 16px | 12px / 16px | 600 | 表單 label、metadata、chip label |
| `sidebar-item` | 14px / 20px | n/a | 600 | Desktop sidebar nav |
| `bottom-nav-label` | n/a | 11px / 14px | 700 | Compact bottom nav label |
| `eyebrow` | 10px / 14px | 10px / 14px | 600 | uppercase label；**日標籤一律 `Day N`**（首字大寫、不補零、不轉大寫、不加寬字距；#1692、#1877），其他 eyebrow（`STOPS`、分類）不受影響 |

> **手機全域字級放大（owner 2026-07-24，v2.57.42）**：字級 token 全為 `rem`。`@media (max-width:760px)` 下 root `html { font-size: 106.25% }`（16→17px，iOS HIG body 標準）→ 上表 Compact 欄所有 rem 字級**等比放大 6.25%**（body 實得 17px、footnote 14.9px…）。`spacing`/`radius` 為 px 不受影響（版面不變、只有字變大）；輸入框仍 ≥16px（`max(16px,1em)` 以 1em=17px 計）不觸發 iOS 聚焦縮放。

### Weight Scale
| Token | Value | 用途 |
|-------|-------|------|
| normal | 400 | body 內文 |
| medium | 500 | 輕強調，少用 |
| semibold | 600 | 按鈕、nav、label |
| bold | 700 | 標題、日期數字、重要卡片標題 |
| heavy | 800 | 不作為中文常規字重；僅限極少數英文品牌字樣 |

### Specialised Patterns
- **Font family:** 桌機與 compact 不換 font family，避免品牌語氣分裂與載入成本增加。
- **Titlebar is chrome:** titlebar 不使用 page-title 字級。桌機 20px、compact 18px 是上限。
- **Chinese body:** 內文不低於 16px；中文行高保持 26px，手機也不壓縮。
- **Letter spacing:** 中文一律 `letter-spacing: 0`。Uppercase `eyebrow` 用 `0.12em`。**Latin uppercase 在 chip / pill / segmented label** 可用 `0.04–0.08em`（純拉丁字 / 數字 / 縮寫如 `HOTEL`、`SIGHT`；**日標籤 `Day N` 不適用，一律不轉大寫、不加寬字距**，#1877），但中英混排或主要中文字段仍須 `0`。
- **Eyebrow / uppercase labels**：`font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase;`
- **Tabular numbers**：時間（16:30）、日期（7/2）一律 `font-variant-numeric: tabular-nums`

## Color

### Approach
**柔褐三色主題（2026-06 改版，tone v2.53）** — 暖奶油底上三色分區：主色柔褐 `#A97A4A`（景點·購物·活動、CTA 填色、active 指示、邊框、裝飾圖示；**link / rating 等文字用 `-text` / `-text-on-tonal`，見下方通則**）+ 第二色 sage 綠 `#A8BAAA`（住宿·交通·停車、travel pill / connector）+ 第三色玫瑰粉 `#E78C99`（用餐·咖啡、備選、收藏／愛心）。記憶法：玩/看/買=柔褐、住/移動=sage、吃=粉。中性色維持暖奶油底。

行程表套色方式（canonical mockup：`design-sessions/2026-06-06-three-color-trip-theme.html`）：
- **卡片依類型上同色系淡底**：POI 卡 `data-tone`（accent／sage／pink／neutral）→ 對應色 `-subtle` 底 + `-bg` 邊。
- **icon 同色系階梯（ghost）**：卡片 `-subtle` → icon 底 `-bg` → glyph/描邊 `-deep`，同一色相由淺到深、icon 融入卡片，不填滿不洗版。
- **交通 pill 描邊式**：透明底 + sage `-deep` 邊框與文字（取代填滿）。
- 類型標籤**文字**同步上對應色系的深變體（卡底是 tonal → `-text-on-tonal`；base token 疊自家淡底只有 3.24:1，見下方通則）；備選卡粉底（dark 用加強粉）；CTA 維持柔褐**填色**。

參考 mamahoikuen.jp 暖柔三色。完整 4 階色碼見下方 Light/Dark 表 + `design-sessions/2026-06-06-three-color-system.md`。

> **Dark mode 覆寫不得冗餘**：若 base 規則已用 `var(--token)` 且該 token 在 `body.dark` 已有覆寫值，就 SHALL NOT 再寫 `body.dark .class { property: var(--token) }` —— token 值會自動切換，重寫是死碼、且日後改 token 時容易漏掉這份重複。〔遷自已歸檔的 `css-hig-discipline` spec〕

> **`--color-accent` SHALL NOT 當文字色**（#1156，通則）：品牌柔褐是給邊框、active 指示、裝飾圖示與 tint 底用的，它在自家淺底上撐不到 WCAG AA 的 4.5:1。（**實心 CTA 也不要直接用它** —— 白字疊 `#A97A4A` 只有 3.77:1，填色面走 `--color-accent-fill`，見上方色票表。）文字要照**底色**挑深變體 —— 底是頁面／表面色（`--color-background`、`--color-secondary`、`--color-tertiary`、`--color-hover`）用 `--color-accent-text`；底是同色系 tint（`--color-accent-subtle` / `--color-accent-bg`）用更深的 `--color-accent-text-on-tonal`。
>
> 例外只有一種：`aria-hidden` 的**純裝飾**圖示——旁邊已有文字標籤、圖示本身不承載資訊。硬套深色前景 token 反而會在淺 tint 圓底上過深、與同頁其他圖示不協調。邊框同理。
>
> ⚠️ **這裡的 3:1 是本專案自訂的，不是 WCAG 要求（2026-07-26 更正）。** 本行原本寫「依 WCAG 1.4.11 門檻是 3:1」—— 那是**錯的**：1.4.11 的兩個適用條件是「識別 UI 元件所必需」與「理解內容所必需」，而旁邊已有文字標籤、且 `aria-hidden` 的純裝飾圖示**兩個都不觸發**，所以它**不在 1.4.11 的範圍內**，標準對它的要求是「無」而不是「3:1」。我們仍自訂 3:1 是為了視覺品質下限，但**不要用合規名義去驅動它** —— 例如「這個裝飾圓點只有 2.5、不到 3:1、所以方案不可行」這種推論不成立（2026-07-26 的 #1176 評估就這樣誤殺過一個方案）。
>
> ⚠ **遷移狀態（別把未遷移當成 regression）**：本規則自 #1156 起對**新 code 一律生效**，既有 call-site 逐頁收斂中 —— 計數口徑 `grep -rhoE '(^|[;{ ])color: var\(--color-accent\)' src/ | wc -l` 命中 **29 個檔、59 處**（`-l` 給檔數、`-ho` 給處數），**不含** `border-color`（邊框走 3:1，本規則允許）。其中 `TripsListPage.tsx` 的 2 處是本節核准的 `aria-hidden` 裝飾例外，不是待遷移 —— **實際待辦是 28 檔 57 處**。已完成：行程一覽頁（#1156）。進行中：信箱驗證等候頁／登入工作階段頁（#1157）、地圖頁 day 標籤（#1168）、titlebar back/action hover（#1169）。其餘尚未開票。看到未遷移的 call-site 請歸到對應票或另開，不要當成本規則的違反紀錄。

#### 柔褐應出現／不應出現（2026-12-22 立，#1879；依據 Apple HIG Branding 2026-09 改版）

HIG Branding 2026-09 改版寫明：品牌色要少用在控制項上，改放到**會捲動的內容層**。完整引文與來源見研究文件 [`docs/research/2026-12-21-ios-liquid-glass-buttons-sheets-accent-color.md`](docs/research/2026-12-21-ios-liquid-glass-buttons-sheets-accent-color.md) 第 8 節；App 與 Web 同一套規則，衝突時以 App 為準。

**五類用途**：每一處柔褐都要說得出屬於哪一類 —— **主要動作、選中、狀態、內容層品牌區塊、可互動文字**。說不出來就不上色。

**✅ 應出現**

| # | 區域 | 呈現 |
|---|---|---|
| C1 | 主要動作（完成、建立、儲存） | `--color-accent-fill` 實心底＋`--color-accent-foreground`；每畫面 toolbar ≤1 顆、內容區 ≤2 顆 |
| C2 | 選中狀態：底部 tab、側欄主導覽、Day tab | `--color-accent-bg` 底＋`--color-selected-fg` 前景＋實心 icon（[ADR-0013](docs/adr/0013-selection-style-tonal-bg-solid-icon.md)） |
| C3 | 狀態指示：衝突數、未讀、「進行中」「今天」、hero 的倒數格 | 柔褐小 badge／圓點或實心格＋文字（不能只靠顏色） |
| C4 | 內容層品牌區塊：品牌 hero、每日色卡、行程色帶卡、空狀態插圖 | `--color-accent-bg` → `--color-accent-subtle` 漸層或淡底，放在**捲動內容裡**，不放在 bar 上；區塊內的 eyebrow 可用 `--color-accent-text` |
| C5 | 內容裡的裝飾圖示與結構線：時間軸節點與連接線、類型 icon 圓底、Day 序號 | `aria-hidden` 裝飾可用 `--color-accent`；承載資訊的用 `-text` 深階 |
| C6 | 可互動文字：連結、文字鈕 | `--color-accent-text` |
| C7 | 焦點框 | `--color-focus-ring` |
| C8 | 空狀態 | 柔褐插圖或圖示＋一顆實心主要動作 |

**❌ 不應出現**

| # | 區域 | 理由 |
|---|---|---|
| X1 | 標題列、底部 tab bar、側欄的整片背景 | HIG Toolbars：減少 bar 背景；實心色 bar 會把內容框起來 |
| X2 | 標題列每一顆圖示都上柔褐 | 全部上色就沒有重點 |
| X3 | 同一畫面多顆實心柔褐按鈕 | HIG Color：不要替多個控制項的背景上色 |
| X4 | 非互動的內文、標題（品牌區塊 eyebrow 與時間軸類型小標除外，見 C4、C5） | 與互動色混淆；時間軸類型小標（`.tp-rail-sub-type`）是時間軸結構的一部分，#1882 併票由 owner 確認用 `--color-accent-text` |
| X5 | 破壞性動作 | 一律 `--color-destructive` |
| X6 | 玻璃面上再疊一層柔褐玻璃 | 避免 glass on glass |
| X7 | 資訊色（info） | info 維持 systemBlue（見 §語意色的角色分離） |

**通則**：內容層的柔褐面積要大於 chrome 的柔褐面積，chrome 只留 C1–C3 的點狀用色；淺色、深色、提高對比三種外觀都要過（文字 ≥4.5:1、非文字 UI ≥3:1）；選中與狀態要有顏色以外的第二訊號；Day palette 10 色例外不變（§Data Visualization 例外）。不新增顏色，新的語意 token 放 plain `:root`／`body`，不放 `@theme`。

**品牌 hero（`BrandHero`，`src/components/shared/BrandHero.tsx`）**：eyebrow（圖示＋文字）、標題、副標、選用統計格、選用主要動作。底是 `--color-accent-bg` → `--color-accent-subtle` 160° 漸層、圓角 28px，右上角同心圓裝飾 `aria-hidden`。統計格底淺色 `--color-background`、深色 `--color-secondary`；**最多一格實心**（`--color-accent-fill`＋`--color-accent-foreground`，用於狀態，如行程倒數），多給的實心旗標只取第一格。行程頁的 hero 標題就是頁面 h1；可切換的行程超過一筆時，標題本身是 `TripTitleSwitcher`（testid 前綴 `trip-hero`，行程名稱後接 chevron），手機與桌機都不用捲過 hero 就能切換行程（#1879）。標題列的切換器只在手機保留（hero 捲走後才出現）；桌機標題列的行程名稱是純文字，切換行程只有 hero 一個入口。


### 語意色的角色分離（HIG，2026-07-26 立）

> **顏色上到「底」與「圖形」，不要上到「文字」。** Apple HIG Color 逐字：
>
> > "To emphasize primary actions, **apply color to the background rather than to symbols or text.**"
>
> > "**Avoid using the same color to mean different things.** Use color consistently throughout your interface, especially when you use it to help communicate information like status or interactivity."
>
> 所以狀態標示（pill / banner / badge）的正確組成是：
>
> | 角色 | 用什麼 |
> |---|---|
> | 底 | `--color-<semantic>-bg` |
> | **文字（label）** | **`--color-foreground` / `--color-muted`（中性色）** |
> | 顏色訊號 | `aria-hidden` 的圓點／glyph，用 `--color-<semantic>` 或 `-deep` |
>
> **不要**寫成「同色系淡底 + 同色系深字」再去調色救對比 —— 那是把一個色相同時當 fill 又當 label，正是上面第二段勸阻的。實測差距也很大：`.tp-pill-current` 走中性字是 **12.30:1**，走「壓深的語意色字」只有 ~5.x，而且中性字**底色日後怎麼改都不會再壞**。
>
> 這不是新發明 —— 本檔 §行程一覽三色（「字一律 `--color-foreground`／`--color-muted`」）與 §AI聊天 avatar（「`--t-bg` 底 + `--color-foreground` 字，不用 vivid 實心」；avatar 版已於 2.57.133 淘汰，僅留作當時的歷史決策）**已經各拍板過一次**，本節只是把同一條規則推廣到語意色。
>
> 另有 HIG 明文要求的第三重編碼：
>
> > "**Convey information with more than color alone.** … Offer visual indicators, like distinct shapes or icons, in addition to color."
>
> → 狀態應同時有**文字 + 形狀（glyph）+ 顏色**，不能只靠色相區分。
>
> ⚠️ **半透明底是不可靠的對比基礎。** HIG 點名：「Consider how artwork and translucency affect nearby colors」。**v2.57.69（#1176）起 `success` / `warning` / `info` / `destructive` 四個 `-bg` 在淺深兩色系都是不透明 6 碼 hex**，值＝原本的 `rgba()` 合成在頁面底色上的結果，所以最常見的那個外觀不變。
>
> 改的理由是半透明底疊在不同父層上會合成出不同的底 —— 同一顆 pill 在頁面底／卡片底／`accent-subtle` 列上實測 **4.60 / 4.36 / 4.12**，只有第一種過 4.5。不透明底讓「文字對比」變成一個能在 `tokens.css` 算死的數字，而不是要逐個 call-site 追父層。原本就不透明的 `--color-destructive-bg`（`#FDECEC`）是這個作法的對照組（淺色一直都沒有對比問題），現在四個都對齊它。
>
> **已對齊（v2.57.69 / #1176）**：11 條語意底上的文字改成 `--color-foreground`，中性字對四個 `-bg` 實測 **10.82–14.10**（先前那條「壓深語意色字」的路只有 4.59–4.60，剛好擦過門檻）。清單：`SessionsPage` `.tp-pill-current`、`LoginPage` / `ForgotPasswordPage` / `SignupPage` 的 banner、`DeveloperAppsPage` / `DeveloperAppNewPage` 的 pill、`AlertPanel` `.is-warning`（含 title）、`CollabPanel` `.tp-collab-badge-owner`。
>
> 4 條 `aria-hidden` 的 icon 圓底不動（`.tp-secret-icon-circle` / `.tp-success-icon-circle` / `.tp-result-icon-success` / `.tp-result-icon-error`）—— WCAG 1.4.11 把 pure decoration 列為**明文例外**，沒有門檻拘束，而且旁邊都另有標題文字承載語意。
>
> ⚠️ **`destructive` 當文字色是刻意保留的偏離，不是漏掉的違規。** 紅字錯誤訊息是很強的慣例，而它的底本來就不透明、實測淺色 4.85／深色 4.78 都過 4.5。但偏離的正當性完全建立在「還過 4.5」上 —— 一旦破線就要改中性字，不是再調深。已鎖在 `tests/unit/semantic-color-contrast.test.ts`。
>
> **執法者**：`tests/unit/semantic-color-contrast.test.ts` 守 token 層（含深色與 `prefers-contrast` 加強階，那兩者 axe 都掃不到）＋ call-site 層（掃全 `src/`，把「同族語意色當文字」判違規，含 `-deep` —— 那正是 #1176 第一版走錯的路）。15 條斷言、9 個 mutation 逐一驗過會轉紅。
> ⚠ **兩個本規則管不到的地方**：(a) Tailwind utility —— `@theme` 會把 `--color-accent` 生成 `text-accent`，`hover:text-accent` 這種寫法不在任何 CSS 字串裡，掃 template literal 的守衛永遠看不到（元件裡寫 `hover:text-accent` 這類 utility 的地方）。(b) `body.theme-print` 只覆寫了 `--color-accent` / `-subtle` / `-bg`，**沒有覆寫 `-text` / `-text-on-tonal` / `-deep`**，所以遷移到 `-text` 的文字在灰階列印版面裡會是暖褐色。目前 print mode 只掛在行程明細頁（`usePrintMode`），影響有限，但全庫推廣前要先補 print 的 token 覆寫。
>
> 實際色值一律以 `css/tokens.css` 為準（本文件的色票表是衍生）。對比數值由 `tests/unit/tokens-css.test.ts` 守 token 層；call-site 層由 `tests/e2e/a11y-axe.spec.js` 的「全頁面」掃描執法（淺/深色 × 手機/桌機，每頁擷圖；#1423），並由 `tests/unit/trips-list-accent-text.test.ts`（單字元徽章，axe 盲區）與 `tests/unit/trip-print-styles-contrast.test.ts`（分享／列印頁寫死色）補強。例外只准寫在該 spec 的 `EXCEPTIONS`，要有理由。

### Light Mode (柔褐三色 — Default)
| Token | Hex | 用途 |
|-------|-----|------|
| accent（柔褐） | `#8A6038` | 主強調：CTA 填色、active 指示、邊框、一般 POI icon/卡。**文字與連結請用 `-text` / `-text-on-tonal`**（見 §Color Approach） |
| accent-deep | `#8A6038` | hover / pressed、icon glyph/描邊 |
| accent-subtle | `#F4EDE3` | 卡片淡底、hover、selected row、chip bg |
| accent-bg | `#E9DBC8` | icon 底、卡片邊、badge |
| accent-2（sage） | `#A8BAAA` | 交通：travel pill / connector / 交通類 POI |
| accent-2-deep | `#7E9580` | pill 描邊/文字、交通 icon glyph |
| accent-2-subtle | `#ECF0ED` | 交通卡淡底 |
| accent-2-bg | `#D4DDD5` | 交通 icon 底、卡片邊 |
| accent-3（玫瑰粉） | `#E78C99` | 活動、備選、收藏／愛心 |
| accent-3-deep | `#C66B78` | icon glyph/描邊、活動標籤 |
| accent-3-subtle | `#FAF1F3` | 活動/備選卡淡底 |
| accent-3-bg | `#F2DBE0` | icon 底、卡片邊 |
| background | `#FFFBF5` | page bg（暖奶油） |
| tertiary | `#F2EAD9` | recessed surface、input bg |
| foreground | `#2A1F18` | 主要文字 |
| muted | `#6F5A47` | 次要文字 |
| border | `#EADFCF` | hairline |
| line-strong | `#C8B89F` | 強分隔線、中性 icon 描邊 |

### Dark Mode (柔褐三色 Dark)
| Token | Hex | 用途 |
|-------|-----|------|
| accent（柔褐） | `#D0A576` | 深色主 accent（2026-11-14 #1702 起與 App 單一值 `#D0A576` 對齊） |
| accent-deep | `#E5C39F` | hover、icon glyph（深色更亮；即 App 的 tintDeep） |
| accent-subtle | `#33271A` | 卡片淡底、selected row |
| accent-bg | `#44341F` | icon 底、卡片邊、badge |
| accent-2（sage） | `#8FBE9C` | 交通 |
| accent-2-deep | `#A8D0B4` | pill 描邊/文字、交通 glyph |
| accent-2-subtle | `#243A2C` | 交通卡淡底 |
| accent-2-bg | `#2E3D30` | 交通 icon 底、卡片邊 |
| accent-3（玫瑰粉） | `#E8A0AB` | 活動、備選、收藏 |
| accent-3-deep | `#F0B8C0` | glyph/標籤（深色更亮） |
| accent-3-subtle | `#4A2A3A` | 活動/備選卡淡底（深色加強粉，避免太暗讀不出） |
| accent-3-bg | `#6B3F52` | icon 底、卡片邊（深色加強粉） |
| background | `#1A140F` | page bg |
| tertiary | `#2E2418` | recessed surface、input bg |
| foreground | `#F5EBDD` | 主要文字 |
| muted | `#A1A1A6` | 次要文字（v2.56.4 起是 iOS system gray，不再是暖褐；舊值 `#B89E84` 已作廢） |
| border | `#3D2D22` | hairline |
| line-strong | `#5A4634` | 強分隔線、中性 icon 描邊 |

### Semantic Colors
| Token | Light | Dark | 用途 |
|-------|-------|------|------|
| destructive | `#C13515` | `#FF6B52` | 刪除、錯誤 |
| success | `#06A77D` | `#7EC89A` | 成功、確認 |
| warning | `#F48C06` | `#FAA94B` | 警告 |
| info | `#007AFF` | `#0A84FF` | 資訊提示（iOS systemBlue）；不用 柔褐，避免和 CTA 混淆 |

> ⚠️ **本表 2026-07-26 更正過 5 個值**（`warning` 淺深、`info` 淺深、`destructive` 深）。舊值 `#C88500` / `#E8B556` / `#3B7EA1` / `#8FB8D1` / `#E8A0A0` 已作廢 —— `info` 在 W4/G14 遷到 iOS systemBlue（原本與 accent 同為柔褐、分不出資訊與品牌），`destructive` 深色在 G11 從過淡的 `#E8A0A0` 換掉。**色值的權威是 `css/tokens.css`，本表是衍生**；發現不一致以 tokens.css 為準並回頭修本表。

### Stop Type Color Convention（三色 tone 對應）
POI 類型 → tone，由 `deriveTypeMeta` 決定，驅動卡片同色系淡底 + ghost icon + 類型標籤色：

| tone | 類型 | 色 |
|------|------|----|
| `accent`（柔褐） | 景點 attraction、購物 shopping、活動 activity | `--color-accent-*` |
| `sage`（綠） | 住宿 hotel、交通 transport、停車 parking、移動/開車 drive、步行 walk、飛行 plane | `--color-accent-2-*` |
| `pink`（粉） | 用餐 restaurant、咖啡 café、備選 alternate、收藏／愛心 | `--color-accent-3-*` |
| `neutral` | 休息 rest、未分類 fallback 歸 accent | `--color-line-strong` 中性描邊 |

> v2.53 tone 調整：用餐→粉、住宿→sage、活動→柔褐（café 跟用餐歸粉）。記憶法：**玩/看/買 = 柔褐、住/移動 = sage、吃 = 粉**。
> **展開明細同色**：stop 點開的 `.tp-rail-detail`（景點說明/備註/actions 面板）**自帶 `data-tone`**（它是 `.tp-rail-item` 的 sibling、非後代，繼承不到 item 的 `--tone-*`），背景 + 邊框用該 tone 的 `--tone-subtle/-bg`，與卡片同色系；neutral fallback secondary。travel pill / connector 永遠 sage。
> **tone 套用範圍（v2.54）**：時間軸卡 `.tp-rail-item` + 展開明細 `.tp-rail-detail` + 收藏頁卡 `.favorites-card`（`poiTypeToTone(poiType)` 驅動，因非 `TimelineEntryData`）。**收藏/愛心 affordance = 粉**：ExplorePage `.explore-poi-heart.is-saved` + `.poi-actions button.saved` → `--color-accent-3`（與卡片 tone 無關，永遠粉）。探索卡卡身（`.explore-poi-card`，v2.54.1）依 `poiTypeToTone` 上同色系淡底 + 類型標籤 tone 色。**cover 漸層（v2.54.11）**：從舊的 8 色 hash 裝飾改為**依 POI 類型三色**（`--tone → --tone-deep`，與行程一覽 cover 一致）—— /qa 三色比例稽核發現舊 8 色 cover（5/8 冷色）讓探索整頁像彩虹、非木棕主，故統一回三色。neutral 顯式回 accent。
> **編輯/輸入面（v2.54.2）**：分類選擇器 `CategoryPicker` 每格 tile 帶 `data-tone={poiTypeToTone(type)}`，**選中態**用該分類自己的 tone（picker = 三色 legend，選餐廳亮粉、住宿亮 sage、景點/購物亮柔褐）；加入行程精靈的 POI 摘要框 `.tp-form-poi-summary`（`AddPoiFavoriteToTripPage`）依加收藏 POI 類型上 tone。至此顯示面 + 編輯面皆涵蓋。
> **時間軸時間顯示（v2.55.14）**：timeline 卡 sub-line `.tp-rail-sub-time` 顯示**抵達–離開區間**（en-dash「–」，`formatTimeRange(start, end)`）+ 停留時數 `formatDurationCompact`，例「09:00–13:00 · 景點 · 4 hr · ★4.6」。只有抵達（無 end）→ 顯示單一時間不加區間；只有離開（罕見）→ 顯示離開時間。`endTime` 資料早存於 `trip_entries.end_time`、EditEntryPage 可編、用來算停留時數，v2.55.14 才在 timeline sub-line 把**離開時間絕對值**顯示出來（先前只顯示抵達）。列印行程表 `entry.time` 早已是 `start-end` 合成（`mapDay` composedTime，hyphen），故只改互動 timeline。mockup `tp-stop-v-time` 同步加區間（grid time col 60→88px 容納）。
> **正選細類 label（v2.55.75）**：timeline 卡展開的「景點說明」補上正選（master, `sortOrder=1`）POI 的**細類 label**（`.tp-rail-poi-type`，`poiCategoryLabel(master.category)` → 拉麵/神社/百貨），與 ExplorePage 卡、備選卡同源。**只取細類、不 fallback 粗類 type**：正選已有相鄰的 collapsed row 粗類 badge（`.tp-rail-sub-type` = `deriveTypeMeta`），若再 fallback 粗類會冒出重複回聲；故無 Google `primaryType` 時正選 pill 不顯示（備選卡無相鄰 badge，仍保留 `poi.type` fallback）。**粗類 vs 細類分工**：collapsed row 粗類 badge 驅動卡片三色 tone（景點/用餐，不變），badge 文字本身自 #1882 起一律 `--color-accent-text`（時間軸柔褐，owner 併票確認），不再跟 tone 走 `--tone-deep`；細類只在展開明細＋探索卡顯示，屬純資訊 label、不影響 tone。修正 v2.30.14「master 升格景點說明」時漏掉細類、導致每日行程頁看不到 v2.55.73 新分類的缺口。

> **就地改起訖時間 + 備選升正選 + 依抵達重排（v2.55.51，mockup `docs/design-sessions/2026-07-10-entry-inline-time-promote.html`）**：
> - **起訖時間 chip（V2）**：sub-line 的時間從唯讀 `.tp-rail-sub-time` 改為可點的 `.tp-rail-time-chip`（柔褐 tonal 膠囊 + pencil；無時間 → 虛線「設定時間」）。點擊 → **portal 浮出**（逃離 `.tp-rail-content` 的 `overflow:hidden` 裁切，`position:fixed` 依 chip rect 定位、z 1000 低於內層 `.tp-time-popover` 1100）小 popup，內含**共用 `TripTimePicker`** 的抵達 / 離開兩欄 + 完成。**存檔於關閉時**（完成 / outside-click）：把 draft 與原值 diff，只送有變欄位、一次 PATCH `/entries/:eid { start_time?, end_time? }`（LWW，同 inline 備註；起訖同批 → 後端只重排一次、不每 pick 一發）。收合狀態亦可改、不必進全編輯頁。**a11y**：sub-line 內含可 focus 的 chip button；若 `.tp-rail-head` 掛 `role="button"`，其子孫依 WAI-ARIA 變 presentational → 吞掉 chip。故 head 保持無語意 `div`（onClick 供滑鼠整列點展），toggle 語意 + `aria-expanded` + 鍵盤 focus 移到獨立 caret `<button>`（`.tp-rail-caret`），chip 為正常曝露的 sibling。popup 為 `role="dialog" aria-modal="true"`；開啟時焦點移入容器（`tabIndex=-1`，否則鍵盤停在 chip、要 tab 過整頁才到 picker），Escape 關閉並存檔、焦點歸還 chip（#1445：用滑鼠點開時焦點留在 chip，popup 自己的 onKeyDown 收不到，另掛 document **capture** 層 Esc——`preventDefault` 讓桌機右欄 panel 的 Esc 不再連帶關閉；IME 組字、長按重複、其他浮層在最上層時讓位；焦點在 popup 內仍由 popup 處理，不會存兩次）。
> - **備選一鍵升正選**：`.tp-rail-detail` 備選景點卡加「設為正選」鈕（柔褐 tonal，`swap-horizontal` icon，沿用 EditEntryPage `.set-master` 視覺）→ PATCH `/entries/:eid/master { poiId }`（後端 swap sort_order + mark segments stale）。timeline 資料不帶 `entry_pois_version` → **LWW**；需嚴格防丟更新 / 跨區距離提醒走全編輯頁。
> - **依抵達時間重排（後端 `functions/api/_entry_sort.ts::resortDayByArrival`）**：改景點時間（inline 或全編輯頁 PATCH `/entries/:eid`）或**互動新增景點**（POST `/days/:num/entries`、POST `/poi-favorites/:id/add-to-trip`）後，後端依 `start_time` 升冪重排當日 `sort_order`（無時間者殿後、同時間 stable、no-op 早退）。**手動拖曳**（走 `/entries/batch` 顯式 sort_order）與 **bulk 建立**（import / clone / copy）**不觸發**。重排改變相鄰 → 前端 dispatch `entryUpdated` + `requestTravelRecompute` 觸發車程重算。

### 非-POI 頁的分色（categorical / wayfinding 用色）

三色除了上面的 POI 語意用法，也可在**沒有 POI 分類的頁**當「分類辨識」用 —— 每個分類維度穩定對應一個 tone，幫 wayfinding。**注意這是 categorical 用色：同一個 tone 在此的意義 ≠ POI 語意**（例：行程一覽的 `粉` = 某個目的地，不是「吃/收藏」）。這是刻意的 context-dependent 用色，與上面的「Day palette 多色只給地圖」同精神（categorical encoding 的受控例外），不是矛盾。

**行程一覽 — 依目的地三色（v2.54.8，`TripsListPage`）**：行程卡依目的地上 tone，`destinationTone(countries)` 決定：
- 錨定常見國家：**日本=accent 柔褐、台灣=sage、韓國=pink**（沿用 `coverClass` 舊邏輯的 `.includes` + JP>KR>TW 優先序）。
- 其餘國家：deterministic hash → 三色輪替（每國穩定一色、可擴到任何國家、不退化成全 neutral；空/未知 → accent）。
- 視覺（mockup V3「整卡同色」）：cover 用 `--t → --t-deep` 漸層、卡身 `--t-subtle` 淡底、border/hover/選取框/選取點都跟 `--t`、avatar `--t-bg` 底。**字一律 `--color-foreground`/`--color-muted`**（不用 `--t-deep` 當字 —— light mode sage/粉 `-deep` 對 `-subtle` 對比 <4.5:1；色由 cover + 卡底承載）。canonical mockup：`design-sessions/2026-06-07-trips-list-by-destination.html`。
- 取代了舊的 `--color-cover-*` 國家別 cover 漸層 token（jp/kr/tw/other，v2.54.8 移除）。

**帳號 — 依設定分區三色（v2.54.10，`AccountPage`）**：設定 hub 每個分區一色，由 `group.tone` 驅動 row icon chip（mockup V1「輕觸」，只 icon chip 上色）：
- **應用程式=accent 柔褐**（外觀/通知，你的偏好）、**共編 & 整合=sage**（連結 app/開發者）、**帳號=pink**（裝置/登出）。語意延伸（user 拍板，sage↔pink 與初版 mockup 對調）。**登出=destructive 紅**（`.is-danger` 覆寫、不混三色）。
- icon chip = `.tp-account-rows[data-tone]` 帶 `--t-bg` 底 + `--color-foreground` glyph（~11–12:1）；tone 規則用 `:not(.is-danger)` 排除登出，讓紅 icon 不被蓋。canonical mockup：`design-sessions/2026-06-08-account-tricolor-by-group.html`。
- ~~**至此非-POI 頁三色收齊**：行程一覽（目的地）+ AI聊天（角色）+ 帳號（分區）。~~
  > ⚠️ **這句已不成立（2026-07-26 更正）**：語意三色在 Phase 1（v2.55.88）就退場了 —— `tokens.css` 的 `--color-accent-2` / `--color-accent-3` 已收斂成與 `--color-accent` 同值的單一柔褐（淺深皆是），所以目的地／角色／分區的 tone **仍在資料層計算，但解析出來是同一顆柔褐**，視覺上沒有三色。上面各節保留為決策軌跡，不要照著實作。

### Data Visualization 例外

「柔褐三色 accent」原則有 **data visualization 例外**：地圖 polyline、chart series、時間軸 day separator 等 semantic encoding 可用 10 色 qualitative palette（Tailwind `{sky,teal,amber,rose,violet,lime,orange,cyan,fuchsia,emerald}-500`）。UI chrome（button、text、icon、active state）仍嚴守柔褐三色。

**地圖 chrome 子例外（2026-07-24 收斂）：** 地圖相關頁面（`MapPage`、`TripMapRail`、`OceanMap`）的 **entry card**（bottom POI 卡的 num / eyebrow）可套 `dayColor(N)` 與 polyline 同色呼應。**Day 指示 tab（MapDayTab / day strip）不再套 dayColor** —— 統一柔褐（idle muted、active accent-bg 底 + selected-fg），地圖與 Trip 明細頁一致（owner「地圖模式 day tab 回到統一色系」）。其他 chrome（返回鈕、主導航、title、overflow menu）一律柔褐。

### 地圖 Polyline 規格

規則：

- **每 day 一段獨立 polyline**：以該日 `pinsByDay.get(N)` 的全部 pins 按 `sortOrder` 串接。飯店是一般停留點，照它在當天的順序入線。
- **跨 day 不連線**：避免「飯店 A → 餐廳 → 飯店 B」這種視覺上不合理的長線。
- **單 trip 內 polyline 同色**：在 `OceanMap` 是單 trip 的 dayColor(N) 漸層；root `/map` 只導向所選行程地圖，不繪製跨行程路線。

實作位置：`OceanMap`（per-trip overview）。

## Spacing

### Base Unit
4px grid — 所有間距為 4 的倍數。

**Micro-spacing 例外**：chip / pill / icon-button 的 inner padding 可用 `6 / 10 / 14 / 18px` 等非 4-grid 值，因為這些元素的 typography（11-13px font + line-height）需要 fine-tuned padding 達到視覺均衡，硬套 4-grid 反而 padding 過鬆或過緊。例外限定 inner padding，外層 gap / margin 仍守 4-grid。

### Scale
| Token | Value | 用途 |
|-------|-------|------|
| half | 2px | 微調 |
| 1 | 4px | 最小間距 |
| 2 | 8px | 元素內 padding、titlebar gap |
| 3 | 12px | 小間隔、titlebar vertical padding |
| 4 | 16px | 標準 padding（= padding-h） |
| 5 | 20px | hero 內 padding（mobile） |
| 6 | 24px | section gap、body grid gap |
| 8 | 32px | hero horizontal padding（desktop） |
| 10 | 40px | desktop chrome horizontal padding |
| 12 | 48px | nav 高度 |
| 16 | 64px | 極大間隔 |

### Key Layout Measurements
| Token | Value | 用途 |
|-------|-------|------|
| padding-h | 16px compact / 24px desktop | 標準頁面水平 padding |
| tap-min | 44px | 本專案 mobile 主操作的 CSS hit-area 目標；HIG 原生 pt 與 WCAG Web AA 分見「Web 設計驗收與來源」 |
| page-max-w | 1440px | 桌面頁面最大寬 |
| content-max-w | 1040px | 一般內容頁最大寬度；地圖頁例外可 full bleed |
| info-panel-w | 320px | 桌面版側邊資訊欄參考寬度 |
| titlebar-h | 64px desktop / 56px compact | sticky page header 高度 |
| bottom-nav-h | 72-88px | compact bottom nav 高度，含 safe-area padding |
| day-chip-w | 160px | Day chip 寬度（desktop）、140/130 遞減 |
| stop-time-col | 68px | stop card 時間欄寬 |
| stop-icon-box | 48px | stop card icon 方塊（desktop） |
| fab-size | 56px | QuickPanel FAB |

## Layout

### Unified App Shell
> **⚠️ rev2 owner 2026-07-19（桌機 macOS sidebar，§10.1；mockup `docs/design-sessions/2026-07-19-rev2-desktop-macos-sidebar.html` sign-off）**：桌機 primary nav（聊天/行程/地圖/收藏）**搬回左欄 sidebar 頂部**（macOS Music/Mail 形制），**桌機隱藏底部浮動玻璃膠囊**（`AppShell` @≥1024 `.app-shell-bottom-nav display:none`）。sidebar 結構＝品牌 → **主導覽**（現為 5-tab，ADR-0017）→ 「我的行程」清單 → 帳號 chip 左下。**sidebar 材質改 vibrancy 半透明毛玻璃**（暖奶油：`color-mix(--color-background 72%)` + `backdrop-filter: blur(30px)`，走主 app token 自動 light/dark adapt，取代舊固定深棕 `--color-sidebar-*`）〔2026-11-13 更正：材質已改實底 tint source list（#1689），現行描述見 §Desktop Sidebar〕。primary IA + active 判定抽到 `navItems.ts` 單一來源（`GlobalBottomNav` 手機膠囊 + `DesktopSidebar` 共用，無漂移）。三欄 grid `216px 1fr 1fr`（`--grid-3pane-desktop`）。
- **Primary IA:** 行程 / 地圖 / 分帳 / 收藏 / Bot —— **5-tab**（#1847，[ADR-0017](docs/adr/0017-five-root-tabs-with-expense.md) 取代「固定四個」；分帳字符 `nav-split`／`nav-split-fill` 以 App 的 `CupertinoIcons.arrow_right_arrow_left_circle_fill` 為準，#1828），預設停在行程（單一來源 `navItems.ts` `PRIMARY_NAV_ITEMS`，手機膠囊與桌機 sidebar 共用；Bot 在手機最後一格、桌機 sidebar 最下面帳號列上方，ADR-0015）。**帳號移出 tab slot**：手機 header 右上 `person.crop.circle` 圓圈 → 開有自己 Navigation Stack 的 **Account sheet**（關閉回原頁原狀態、deep-link 相容）；桌機 sidebar 左下 account chip → 同 Account sheet／popover。**桌機（≥1024）：primary nav 在左欄 sidebar 頂部**（§10.1，另有「我的行程」清單與左下 account chip）；**手機（<1024）：底部浮動玻璃膠囊**（`GlobalBottomNav`）。
  - ✅ **帳號入口＝Account sheet（2026-07-23 grill v2 owner 拍板，鏡像 app #82）**：帳號**移出 tab**（當時為 4-tab，現為 5-tab），改 header `person.crop.circle` 圓圈 → Account sheet。圓圈內是人像圖示（`nav-account`，比照 App，不再顯示姓名首字），可及名稱維持「帳號」；桌機 sidebar 帳號列仍顯示姓名與信箱。「行程」root tab 圖示是行李箱（`nav-suitcase`，描邊；`nav-suitcase-fill` 實心版供選取樣式用，2026-11-14 #1701，比照 App），不再是房子。**此決策 supersede 同日稍早 #1120 的「帳號保留第 5 tab」裁定** —— owner 於 grill v2 選定 app #82 的 4-tab + sheet 模型（profile-circle 慣例、釋出 tab slot）。〔實作（W1）：`navItems.ts` 移除 `account` item（5→4）；`AccountCircle` 從導向 `/account` 改為開 Account sheet 容器（自有 nav stack）；圓圈 hit area 放大到 44 CSS px（原視覺尺寸 30×30 過小）。桌機 sidebar 左下 chip 同步指向 sheet。〕
- **Operation drill-down（rev2，v2.55.97）:** 操作頁（見上 Operation stacking）桌機右欄 panel + **手機全頁下鑽**都用共用 `StackPanelHeader`（`‹` 前一頁 / `✕` 整個關閉，iOS Apple One `.dd-top`），非 TitleBar。完成鈕走標題列右側：`StackPanelHeader` 有右側 primary action slot（`primaryAction`，放在 `✕` 之前），見「Form Pages > 表單頁主要動作」。「探索」自 v2.21.0 起降為 `/favorites` 頁右上 secondary action（#1892 起是膠囊左邊的「新增收藏」），保留路由 `/explore` 為次要 entry。`/explore` TitleBar 含**左側返回 button**（v2.23.7）→ `/favorites`；history-aware fallback `/favorites`。
- **Desktop shell（rev2 §10.1）:** 三欄 `216px 1fr 1fr` — 左欄 **macOS sidebar**（實底 tint source list，#1689：品牌 → 5-tab 主導覽 → 可摺疊的我的行程清單 → 帳號列左下）｜ 中欄行程 ｜ 右欄地圖 + 堆疊面板；**桌機無底部膠囊**（primary nav 在 sidebar）。 **側欄點行程（#1693）**：留在目前的 root tab——地圖→該行程地圖、分帳→該行程分帳、其他→行程詳情；判斷集中在 `navItems.ts` 的 `tripDestination`，與地圖頁 trip switcher 共用。
- **中欄／右欄分隔線（#1710，owner 2026-11-14 簽核原型 #1704 變體 A）:** `AppShell` 三欄時第 3 欄左緣有 `role="separator"`（`aria-label="調整中欄與右欄寬度"`、`tabindex=0`、`aria-valuenow`＝中欄百分比）。平時 1px `--color-border`，hover／拖曳／鍵盤聚焦變 3px `--color-accent`；拖曳（Pointer Events）、方向鍵 ±2%、雙擊回 1:1；最小寬 中欄 400／右欄 360。寬度只存在 React state（不持久化）；手機（<1024）與列印隱藏。
- **子頁 toolbar 返回（rev2 §10.5）:** collab / explore 等從某頁進入的子頁，`TitleBar` 用 `backLabelVisible` → macOS toolbar 式「`‹` <backLabel>」可見文字返回（chevron + `--color-accent-text` 文字，`.tp-titlebar-back--labeled`；實作用同值的 `--color-accent-deep`）；行程詳情維持 icon-only 44×44 back（`backLabelVisible` 預設 false）。
- **表單頁桌機版面（§10.4，帳號頁於 2026-11-13 改版；原 2026-07-19「hero 收窄置中、設定兩欄」作廢）:** account 桌機採**版面 A**——單欄；個人卡橫式（頭像、姓名信箱、三項統計）與各設定分區（含「帳號」群組）垂直堆疊、**同一個容器寬度**；容器 `max-width: 1040px`（Content Width，不新增 token）並填滿，視窗 ≥1440 不再攤開、<1440 隨視窗縮，手機仍直式單欄。統計區三態：載入中＝骨架（`aria-busy`、視覺隱藏「統計載入中」）、失敗＝統計區內的警示列＋「重試」、成功＝數字；統計與「我的行程」清單請求有 15 秒逾時（逾時轉失敗態）。new-trip 桌機加寬（線性表單不 full-bleed）。
  - **帳號 sheet 形態（#1711，owner 2026-11-14 簽核 #1705 變體 A）:** 桌機（視窗 ≥720）帳號開成**置中實心卡片** 560×720（視窗矮時縮到 100vh-48、超出在卡內捲動；圓角 20、backdrop 壓暗、✕ 在右上），比照 App regular form sheet；<720 維持全螢幕。focus trap／Esc／backdrop 關閉沿用 `useSheetBehavior`；帳號入口仍在 sidebar 左下。**卡片內個人卡一律直式** —— 上述版面 A 的橫式規則只在「不在 sheet 內」（直接開 `/account` 全頁）時套用（`.tp-account-shell.is-sheet` 排除），因為卡片寬與視窗寬無關。
- **Compact shell:** sticky page titlebar + right-side hamburger menu + bottom nav。**底部 tab 常駐，捲動不隱藏**（owner 2026-07-20 / 07-21 兩次要求；捲動隱藏的 scroll-direction 邏輯已於 2026-07-21 整個移除，見 `AppShell.tsx:232`）。**唯一例外：手機軟鍵盤彈出時收起 root tab**（Apple HIG，v2.57.41）——`useKeyboardInset`（app root 全站掛一次）偵測 visualViewport inset > 120px（過濾 Safari URL bar 顯隱）→ documentElement 掛 `data-kb-open` → CSS 把浮動膠囊往下滑出畫面；鍵盤收起沿 transition 滑回。**底部互動元件讓位**：地圖 POI 卡用 `--nav-overlay-h`（80px = 膠囊 footprint 72 + 8px 呼吸間距）+ safe-area 讓位，與膠囊間距一致 8px（v2.57.41 從 88px 收緊）。**凡是手機整頁、底部有可互動內容的頁面都要讓出這段高度**（#1445：共編設定的「角色」選項、行程列表最後一張卡、收藏頁最後一張卡原本被蓋住）；膠囊本身 `max-width: 100vw − 16px` 且五個分頁可縮，手機 200% 縮放（195px）不再切掉頭尾分頁。
- **Compact header trailing（v2.57.42）:** 主功能頁與行程明細 header 右側順序＝**新增（＋）· ⋯ 或篩選 · 帳號圓圈**，前兩顆同一顆玻璃膠囊（#1892）（HIG trailing；`TitleBar` 的 `account` slot 排在 `actions` 之後即最右；桌機由 CSS 隱藏帳號圓圈，走 sidebar 左下帳號 chip）。
- **Header rule:** 所有主功能頁 titlebar 一律 sticky；桌機是單行標題，compact 主分頁不顯示標題（#1892），不放 eyebrow、meta、helper text。
- **Map exception:** 地圖頁可 full bleed，仍保留統一 sidebar / titlebar / bottom nav 行為。手機（≤760px，#1895）地圖鋪到標題列與底部景點卡後方，標題列、Day 列、景點卡疊在地圖上；景點卡抬高 `--map-attribution-h`（30px），露出地圖最底的 Google 標誌與版權列，不搬動也不遮住它。自動縮放與聚焦用 `getInsets` 扣掉上下疊層，標記落在沒被蓋住的範圍。桌機維持標題列在上、景點卡在地圖下方，頁面底是 `--color-secondary`。行程下拉、景點卡、浮在地圖上的 Day 列共用同一種加深的玻璃底（`--color-background` 90%，降低透明度或提高對比時不透明；#1892，與 App 同一規則）。選中的景點名稱維持 `--color-foreground`，不用柔褐；手機的 Day 標把 `--day-text-N` 往前景色混 28%，`tests/e2e/root-toolbar-1892.spec.js` 用截圖像素守 ≥4.5:1。
- **Trip detail DayNav:** sticky 在 titlebar 下方，**常駐不隨捲動隱藏**（與 bottom nav 同 2026-07-21 決策）。
- **Trip detail source:** 行程明細頁 desktop / compact 必須共用同一個內容結構與狀態來源；只允許外層 layout responsive，避免兩套明細頁造成行為與 UI 漂移。
- **Operation stacking（rev2，v2.55.96）:** 6 條操作流程（加景點 / 新增 / 複製移動 / 換景點 / 編輯景點 / 編輯行程）在**桌機（≥1024）以右欄堆疊面板**呈現、**不是整頁**：`TripStackLayout`（pathless layout route，包 6 條操作路由）render 三欄 host（sidebar｜`<TripPage noShell>` 中欄行程詳情｜右欄 sheet = 操作面板），操作面板走 `OperationShell` bare 形態（`StackPanelHeader` = `‹` 前一頁 / `✕` 整個關閉），中欄詳情 context 全程保留。**堆疊層級語意（rev2 F9，mockup `layer.l2/l3`）**：桌機**第一層**（從 timeline / ⋯ menu 進的操作，L2 modal）**只給右上「✕」關閉、不給「‹」**；**從另一操作 push 進來**（如 編輯景點 →「變更景點」，L3+）才左上「‹」回前頁 + 右上「✕」。操作是 route-swap（`SheetStackContext` 只有 `inStack` boolean、無真 component stack），故靠 `navigate` 帶 `state.depth`（L3 push 時 +1；EditEntry→ChangePoi 帶 depth:2）標記層級；`OperationShell` 的 `showBack = !inStack || depth>1`（手機全頁下鑽一律 ‹+✕）。**‹ 的 Back 語意（G-S1「Back moves one level」）**：`depth>1` → `navigate(-1)` 退回上一操作頁（委派瀏覽器 history，與 back/forward 同步）；`depth≤1`（手機 L2 / deep-link 冷啟）→ 頁自帶 explicit `back`（回 trip，**不** navigate(-1) → 不踢出 app；depth gate 避開 v2.33.139 移除 blanket navigate(-1) 的 footgun）。`✕`=closeStack 回 trip。**`StackPanelHeader` ‹/✕ 皆有 44 CSS px hit area**（專案目標，見 Web 驗收表）。**手機（<1024）維持整頁 drill-down**（`OperationShell` render `AppShell + TitleBar`）。URL 不變（`/trip/:id/*`），deep-link 不破。
  - **手機的堆疊層級語意（2026-07-23 補齊；原本此段只規範桌機）**：手機不像桌機能「第一層只給 ✕」—— 因為整頁下鑽時使用者需要一個明確的返回。現況是 `showBack` 在手機恆真（‹ 與 ✕ 都顯），但**10/11 條操作路由的 ‹ 與 ✕ 落在同一個目的地**（都回 `/trips?selected=:id`，只差 push/replace），兩顆鈕語意無法區分。**判定為落差**（wayfinder map #1110，P0-5）：手機第一層應收斂為單一返回鍵（回行程詳情），只有從另一操作 push 進來（depth>1）才同時給「‹ 回上一操作」與「✕ 回行程」。**本輪只立規範，收斂實作屬後續變更**（會牽動 `OperationShell` 的 `showBack` 與各頁 explicit `back`）。**例外：分帳頁**（#1828 owner 決定，見 §分帳頁）新增／編輯支出用 sheet、明細與分帳成員才開右欄。新操作頁一律用 `OperationShell` 取代 hardcode `<AppShell>+<TitleBar>`，並把路由掛進 `TripStackLayout` group 才會有右欄堆疊行為。`.tp-page-bottom-bar` 在 sheet 內須 `sticky`（非整頁 `fixed`）以收進 panel 寬度。

### Content Width
- **Standard pages:** content wrapper `max-width: 1040px; margin-inline: auto; padding-inline: 24px` on desktop。
- **Compact pages:** full width + `16px` horizontal padding，並保留 bottom nav safe-area padding。
- **Avoid page-local widths:** itinerary / explore / account 不再各自使用 `720/920/960px` 外層寬度；局部卡片或表單可在內部自行限制。
- **Map pages:** 地圖 canvas 和 map tool surface 例外，可占滿 shell available width。

### Responsive Model
| Mode | Rule | 版型 |
|------|------|------|
| compact | default | 手機與平板共用：titlebar + hamburger + bottom nav |
| desktop | `@media (min-width: 1024px)`（只看寬度） | 桌機（rev2）：三欄 `216 / 1fr / 1fr` — 左欄 sidebar（實底；**頂部 primary nav 5-tab** + 可摺疊我的行程清單 + 左下帳號列）+ 中欄 timeline + 右欄操作面板。**桌機隱藏底部浮動玻璃膠囊**（`AppShell` 對 `.app-shell-bottom-nav` 設 `display: none`） |

> ⚠️ **本行 2026-07-26 更正**：原寫「底部浮動玻璃膠囊 nav（primary nav 已由 sidebar **移膠囊**）」—— 方向剛好相反。rev2（owner 2026-07-19）是把 primary nav **搬回 sidebar 頂部**、桌機隱藏膠囊；膠囊只留在手機。同檔 §Unified App Shell 與 §Desktop Sidebar 一直是對的，只有本表這一行寫反。

**寬版 720–1023px（#1713，owner 2026-11-14 簽核 #1706 變體 A，比照 App `regularNavigationWidth = 720`／ADR-0009）**：頂部全寬 bar（56px，`--topbar-height-wide`；品牌＋5 個 root tab 橫排，選中樣式沿用 #1707）＋左欄 240px（`--sidebar-width-wide`）只放「我的行程」清單與左下帳號列＋內容欄；**無右欄**（地圖維持 root tab「地圖」、操作頁維持整頁，右欄 stack 仍是 ≥1024）；隱藏底部浮動膠囊（`--nav-overlay-h` 歸零）與 header 帳號圓圈，Account sheet 沿用右側抽屜（寬 min(480px,100vw)）。CSS 在 `AppShell`（grid、bar 底 `::before`）與 `DesktopSidebar`（brand／nav 以 absolute 疊進 bar）；JS：`TripsListPage` 與 `TripPageHost`（僅 `/trips`）以 `(min-width: 720px)` 走「清單＋內容欄」，`TripMapRail`／`TripStackLayout`／`MobileOnlyRoute` 維持 1024／1023（它們管右欄與操作頁整頁，與 720–1023 無右欄一致）。跨 1024 時 root tab 由頂部回側欄、多出右欄，是已接受的一次重排。≤719px 即手機。`tests/e2e/wide-layout.spec.js`（720/768/1000/1023、1024 前後）守門。

**斷點單一來源**：JS 端一律從 `src/lib/breakpoints.ts` 取（`BP_WIDE`=720、`BP_DESKTOP`=1024、`BP_SIDEBAR_AUTO_COLLAPSE`=1200＋對應 `MQ_*` media query 字串），不寫字面值；CSS `@media` 不能用變數，字面值須與之一致（`css/tokens.css` 檔頭有對應表；側欄自動收合的 max-width 用 1199.98）。改值時三處一起改。

不再維護 tablet-specific 斷點。任何不是 `min-width: 720px` 的環境都走 compact（<720）；720–1023 為上述寬版，≥1024 為桌機。觸控大螢幕（例如 iPad 橫向）一樣走桌機版；凡是只在 hover 時才顯示的控制（timeline 列 ⋯、行程筆記 grip），在 `(hover: none)` 下一律常駐（#1698）。

### Border Radius
| Token | Value | 用途 |
|-------|-------|------|
| xs | 4px | input、極小元素 |
| sm | 6px | 按鈕、小 icon box |
| md | 8px | 卡片（stop card、side card）、day chip |
| lg | 12px | hero、sidebar card |
| xl | 16px | 大型 panel（day-header fallback） |
| full | 9999px | FAB、pill |

## Material & Effects

- **Glass 實作（毛玻璃面 module）：** 新增半透明毛玻璃面一律加 class `tp-glass` 並宣告參數 `--glass-alpha`／`--glass-filter`（可選 `--glass-base`），recipe 與「降低透明度／提高對比」降級都在 `css/tokens.css` 的 `.tp-glass` 與其後合併的降級區塊，**不要在元件裡手寫 `backdrop-filter` 或半透明底**（`tests/unit/glass-surface-module.test.ts` 會紅；既有的底部列家族 `--tabbar-*`／`--blur-glass` 與探索頁 scrim 圓鈕是另外兩條已有降級的路徑，守門允許；瀏覽器端降級由 `tests/e2e/glass-degrade.spec.js` 驗）。各 call site 依材質給自己的值（chrome 14px、浮卡 20px 等，與下一條「統一 14px」的 chrome 規則不衝突：那條講的是 titlebar／bottom-nav／sheet 這個家族），`.tp-glass` 的預設值（88%、blur(20px)）只是兜底。tokens.css 內 `.tp-glass` 只寫標準 `backdrop-filter`、不成對寫 `-webkit-`（lightningcss 會去重並留下 Chromium 不認得的版本）。圖片上的 scrim 圓鈕（探索頁愛心）走 `--glass-reduce-scrim*`，不屬於 `.tp-glass`。
- **Glass:** Titlebar、bottom-nav、sheet 統一使用 `backdrop-filter: blur(14px)`（`--blur-glass: 14px`）。三層 glass 元素保持一致強度，避免不同 blur 強度造成視覺雜亂。Sheet 不加 `saturate(1.8)` — 對齊 editorial clean direction，去除色飽和增強。不再給 timeline card 用（設計稿強調乾淨、無模糊）。**Small floating button 例外**：≤32px 的浮動按鈕（POI 卡 cover 漸層上的 `+ 加入` / `⋯` menu / `❤ 收藏 toggle`）可用 `blur(6px)` — 14px blur 在小元素上會 over-soften 邊緣，6px 給更 proportional 的玻璃感。**扁平卡（無 cover 圖）的 `⋯` 例外**（`TripsListPage` 行程卡 `TripCardMenu`）：**不做玻璃圓** — resting 透明只留字符、hover/focus 才淡底（44px tap 區保留）。實心玻璃圓在奶油卡上與卡片圓角相撞、像貼紙破版；扁平卡無 cover 需要對比，故走 iOS HIG 卡片 more-menu 輕觸慣例，對齊 `TimelineRail` 的 `.tp-rail-menu-trigger`（rev2 D-review 2026-07-18）。**桌機 sidebar（#1689）已改實底**，不再是玻璃例外，見 §Desktop Sidebar。
- **Photos（v2.55.78）：全站不做 POI 照片 / artwork / 縮圖。** `pois.photos` **從未有過任何資料** —— 0038 規劃的 Wikimedia backfill 從未執行（該 script 不存在），且從來沒有任何寫入路徑（`functions/api/pois/[id].ts` 的 `ALLOWED_FIELDS` 不含 photos），所以它與 POI 筆數無關、恆為 NULL。欄位本身由 migration 0086 DROP（**分開的後續 PR** —— CI 在 push 命中 `migrations/**` 時會自動 apply 且常搶在 CF Pages 部署之前，故 DROP 必須晚於「不再引用 photos 的 code」上線；該檔載有帶日期的實測數字與完整順序說明）。POI 卡的 `.explore-poi-cover` 是**依類型三色的漸層佔位**（v2.54.11，實作見 `ExplorePage.tsx` 的 `.explore-poi-cover`：`<div aria-hidden>` + `linear-gradient`，無 `<img>`），不是照片，不要當圖片容器用。要重開照片：Google Places API 的 `places.photos` 欄位本身不加價（現有 field mask 已含 Enterprise tier 的 `places.rating`），但**取圖是獨立計費的 Place Photos SKU，且不在 `scripts/lib/google-maps-quota.js` 的 FREE_CAP / PRICE_PER_1K 監控表內** —— 開之前先補監控，否則花費不可見。
- **Shadow specialized 例外**：地圖 markers 的 active state ring + drop shadow 可用 inline 多層 shadow（如 `0 0 0 4px rgba(217,120,72,0.3), 0 4px 12px rgba(42,31,24,0.45)`），因為 marker 浮在地圖背景上需要更強對比，token 三層 shadow 過弱。例外限定地圖 marker，其他 UI 一律用 token。
- **Shadow scale（Airbnb 三層）：**
  | Token | Value | 用途 |
  |-------|-------|------|
  | sm | `0 1px 2px rgba(0,0,0,0.04)` | 微妙抬升（input、chip） |
  | md | `0 6px 16px rgba(0,0,0,0.08)` | 卡片 |
  | lg | `0 10px 28px rgba(0,0,0,0.12)` | 浮層、toast、sheet |
- **Focus ring:** 焦點指示一律 `outline: 2px solid var(--color-focus-ring)` + `outline-offset: 2px` + 內帶 `box-shadow: 0 0 0 2px var(--color-background)`，規則見 **§Focus Indicator**。⚠️ **`--shadow-ring` 已於 2026-07-26 依 HIG 否決並刪除**（v2.57.68 / #1182）—— 看到這個名字表示讀到過期文件。
- **Hairline borders:** `1px solid #EADFCF`（light）/`1px solid #3A3127`（dark）取代重邊線。卡片區分用 border 而非 shadow。
- **Scrollbars:** 全域捲軸寬高 6px、軌道透明、滑塊圓角，顏色只引用 `--scrollbar-thumb` / `--scrollbar-thumb-hover`（light / dark 各自覆寫）。元件層只允許兩種例外：水平滑動列隱藏捲軸，或時間／月份 picker 使用 4px 專用窄捲軸；不得重複宣告另一套預設外觀。

## Motion
- **Approach:** Intentional — Apple 風格流暢動效，不花俏但有質感
- **Easing:**
  - Apple curve: `cubic-bezier(0.2, 0.8, 0.2, 1)` — 標準 UI 過渡
  - Spring: `cubic-bezier(0.32, 1.28, 0.60, 1.00)` — sheet 開啟、彈性效果
  - Sheet close: `cubic-bezier(0.4, 0, 1, 1)` — 快速收合
- **Duration scale:**
  | Token | Value | 用途 |
  |-------|-------|------|
  | tap | 80ms | 按壓回饋 |
  | fast | 150ms | 微互動（toggle、hover、day chip） |
  | nav-fade | 200ms | 導航元素淡入淡出 |
  | normal | 250ms | 標準過渡 |
  | slow | 350ms | 入場動畫、skeleton |
  | sheet-close | 280ms | sheet 收合 |
  | indicator | 350ms | 指示器移動 |
  | sheet-open | 420ms | sheet 展開 |

## Components

### 對齊 Apple 內建 App（iOS 27）（[ADR-0021](docs/adr/0021-form-chrome-follows-apple-built-in-apps.md)、[ADR-0022](docs/adr/0022-app-and-web-share-one-look.md)）

> **目標規範，隨 #1908 實作。** 與本文件其他段落衝突時以本段為準，包含三色 tone、BrandHero 漸層、寬版 720–1023px 與按鈕圓角；尚未改到的頁面不因此算錯。參考畫面與尺寸見[研究](docs/research/2026-12-24-apple-app-conventions-iphone-ipad.md)。App 版的同一套規則在 trip-planner.flutter 的 `DESIGN.md` §4.3。

**色彩（App 與 Web 相同）**

| 角色 | 淺色 | 深色 |
|---|---|---|
| 頁面 | `#F4EDE3` | `#1E1712` |
| 卡片、側欄 | `#FDF9F2` | `#2D231B` |
| 主要文字 | `#2A1F18` | `#F3E9DC` |
| 次要文字 | `#655241` | `#C3B19E` |
| 分隔線 | `#DCCFBD` | `#4A3C30` |
| 主要按鈕底／字 | `#8A6038`／`#FDF9F2` | `#D0A576`／`#21170F` |
| 選中底／字 | `#EBDDCB`／`#6A4826` | `#4A3A2A`／`#E8CAA6` |
| hero 底 | `#E9D8C1` | `#3F2F20` |
| 刪除與錯誤的字 | `#B3261E` | `#FF8A7A` |

次要色和主色同一個色相，只分深淺：

| 色階 | 用在 | 圖示底 淺／深 | 淡底 淺／深 | 文字 淺／深 |
|---|---|---|---|---|
| 柔褐 | 景點、購物、活動與其餘 | `#8A6038`／`#D0A576` | `#EBDDCB`／`#4A3A2A` | `#6A4826`／`#E8CAA6` |
| 焦糖 | 住宿、交通、Bot | `#C99A63`／`#E9C897` | `#F7E8D3`／`#4D3D27` | `#7D5226`／`#F2DBB4` |
| 深可可 | 餐飲、收藏 | `#5A3A22`／`#B07D4B` | `#E8D8C7`／`#3D2A1A` | `#4F3119`／`#E3BD92` |

- 不用純白、純黑與漸層。列印與 PDF 例外，底維持白色。
- 紅色只用於錯誤、刪除與緊急聯絡。分類一律另有圖示或文字，不只靠顏色。
- 卡片不加左邊框。hero 是實色，保留右上角同心圓。
- 地圖圖磚固定淺色；標記與路線維持日別色，地圖上的控制項跟著深淺色。
- 地圖標記重疊時合併成一顆：白底、外圈較粗、用第一個停留點的日別色，中間寫停留點數量。點了會放大到分開；同一點的停留點放大後在原地攤開。選中的停留點不合併。
- 文字對比至少 4.5:1。

**按鈕（所有裝置相同）**

| 種類 | 尺寸 | 用在 |
|---|---|---|
| 圓鈕 | 44 × 44 | 標題列、地圖控制項 |
| 獨立膠囊 | 高 44、字 17 | 移動、複製、空白頁的主要動作 |
| 內容裡的膠囊 | 高 36、字 15，點擊區 44 | 列內動作、篩選標籤、加減、分段切換 |
| 日期與時間 | 高 36、字 17、灰底 | 在欄位下方展開 |
| 選單欄位 | 字 17、不加底、上下箭頭 | 分類、付款人、角色 |
| 整寬 | 高 50、字 17；iPad 與桌機最寬 360 並置中 | 頁面下方的動作 |

- 主要按鈕一律柔褐實底，不跟著次要色變；每側最多一顆。
- 刪除、撤銷、登出、停用只用紅字，不做成主要按鈕。
- 同一組按鈕大小相同，只用樣式分主次。停用時原位變灰。

**版面**

- iPad 與桌機相同：左側欄（主導覽與行程清單）、中間主區、右欄。
- 720 到 1023 寬時收起側欄，留主區與右欄。720 以下是手機版面。

**標題列按鈕**

| 情況 | 左 | 右 | Apple 的例子 |
|---|---|---|---|
| 一般子頁 | ‹ | 無，或「…」 | 設定、檔案 |
| 填表後才送出 | ✕（讀作「取消」） | ✓（讀作「儲存」「加入」或「建立」） | 行事曆新增、聯絡人編輯 |
| 沒有清楚符號的動作 | ✕ | 文字膠囊：「移動」「複製」 | 聯絡人的「編輯」 |
| 自動儲存，從右側推進的頁 | ‹ | 無 | 設定 |
| 自動儲存，由下而上的頁或視窗 | 無 | ✓（讀作「完成」） | 股市的觀察名單 |
| 只供檢視的視窗 | 無，或分享 | ✕（讀作「關閉」） | 地圖的地點卡 |

- 每顆看得到的外形都是 44×44。‹、✕、「…」是中性玻璃；✓ 與主要文字膠囊是柔褐實底。
- ‹、✕、✓ 不三顆並存，左右各最多一顆主要按鈕。
- ✓ 在必填未完成時維持原位並變灰；送出中換成進度圈，✕ 同時停用。
- 按 ✕ 時有未存內容，從按鈕位置展開確認，只列紅字「捨棄變更」。點旁邊回到編輯。沒有改動就直接關閉。
- 桌機同樣用 ✕ 與 ✓，兩顆都有提示文字。
- 標題：視窗與手機子頁置中；iPad 與桌機整頁靠左。主分頁沒有可見標題（ADR-0019）。
- 標題列透明、沒有分隔線。捲動時頂部遮蔽要讓標題清楚可讀，寧可偏不透明。

**搜尋**

- 放在標題列下方：灰底膠囊，高 44，左側放大鏡，有文字才出現清除鈕。放在標題列裡才用玻璃。
- 聚焦後右側出現 44 的 ✕ 圓鈕，用來離開搜尋；此時篩選鈕讓位。清除只清文字，離開才結束搜尋。
- 用鍵盤送出，不放搜尋按鈕。能即時篩選的清單就邊打邊篩。
- 篩選套用時，清單上方寫出條件並可清除。
- iPad 與桌機：行程過濾放側欄頂部；探索放內容頂部。

**選單**

- 上排最多三項快捷，下面依用途分組，刪除單獨在最後並用紅字。
- 圖示以組為單位：整組有，或整組沒有。排序、上移下移這類沒有清楚符號的組不放圖示。
- 「…」放完整項目。長按只放最常用的，以三組為目標，每一項都能在「…」找到。
- 沒有權限的項目不出現；暫時不能用的項目變淡。

**點選後怎麼開**

看內容從右推入，左上是 ‹。建立與編輯由下往上開視窗，左 ✕ 右 ✓，可往下滑關閉；下一步在同一個視窗裡推入，不疊第二個。

| 工作 | 手機 | iPad 與桌機 |
|---|---|---|
| 編輯停留點、移動、複製 | 接近全高的底部視窗 | 右欄 |
| 分享連結、異動紀錄 | 從右推入 | 右欄 |
| 新增行程、編輯行程、新增停留點 | 底部視窗 | 置中視窗 |
| 交通方式、筆記項目、記支出、記還款 | 底部視窗 | 置中視窗 |
| 管理地點、換景點、編輯地點資訊 | 在編輯停留點的視窗內推入 | 在右欄內推入 |
| 行程筆記、健檢、共編、探索 | 從右推入 | 在主區推入 |
| 地點卡 | 可拉高的面板 | 側邊浮動面板 |

- 編輯停留點的儲存方式由 #1909 決定。在那之前，App 按 ✓ 才儲存，用 ✕ 與 ✓；Web 自動儲存，只放 ✓。
- 可以調整高度的視窗才放拖曳把手；固定高度的不放，仍可下拉關閉。
- 日期與時間：點欄位後，在那一列下方展開月曆或滾輪，不再疊一層視窗。

**表單版面**

- 欄位依主題分組，每組一張圓角卡片。名稱在左，目前值在右。
- 刪除放在最下方，自成一組，紅字，按了要確認。

### Page Titlebar（`TitleBar`）

唯一 page chrome primitive。所有 page（主功能 / settings 子頁 / form 全頁）皆用 `<TitleBar>`。

**幾何**
- Desktop ≥761px: height 64px / padding 0 24px / title 20px / 700
- Compact ≤760px: height 56px / padding 0 16px / title 18px / 700
- Sticky top 0 + glass blur 14px + 1px bottom hairline border
- Title ellipsis (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`)

**結構**
- 主功能 root (`/trips` `/map` `/favorites` `/bot` `/account`):
  - 左側: 無 back button
  - 中間: page identity (「行程」/「地圖」/「收藏」/「Bot」/「帳號」)
  - 右側: 見下「主分頁右上按鈕」

**主分頁標題列（#1892，owner 2026-12-22；[ADR-0019](docs/adr/0019-root-tab-toolbar-group-no-large-title.md)，取代 #1884 的大標題）**
- **右上按鈕**：兩顆圈成同一顆玻璃膠囊（`.tp-titlebar-group`），左邊「新增」、右邊「…」或篩選；帳號鈕獨立一顆 44px 玻璃圓鈕，與膠囊同一材質，在最右（手機，#1895）。行程一覽＝新增行程｜…（匯入行程 JSON，分隔線下是排序單選：預設順序／名稱 A→Z／最新編輯／出發日，與 App 相同；頁面上沒有排序下拉，#1895）；分帳＝新增支出｜…；收藏＝新增收藏（→ `/explore`）｜篩選。「＋」是玻璃上的圖示，不是實心柔褐。viewer 沒有「新增」時膠囊只剩一顆。
- **桌機**：同樣的順序與膠囊，按鈕保留文字 label；標題列的頁面名稱維持單行顯示。
- **手機（≤760px）沒有可見的頁面標題**：捲動前後都不顯示，`TitleBar` 的 `rootTab` 把 h1 留給讀屏（`.sr-only`）。
- **行程下拉置頂**：分帳用 `TitleBar` 的 `switcher` 放在標題列左側，h1 固定是「分帳」（讀屏用）；手機的分帳與地圖用同一個 `TripTitleSwitcher` 玻璃膠囊（材質同按鈕膠囊），長名稱截斷。收藏沒有行程下拉。
- **收藏的篩選鈕**：開合「地區／類型」兩排 chip，手機預設收合、>760px 預設展開；收合且有套用條件時，圖示用選中前景色、`aria-label` 寫出條件，清單上方顯示「篩選：…」與「清除篩選」。沒有收藏時停用。
- 行程頁（非主分頁）的 `largeTitle="external"` 不變：hero 的 h1 捲走後標題列才顯示行程名稱。
- 第二層 (settings 子頁 / 從某頁進入的獨立子頁如 collab / explore):
  - 左側: 36×36 chevron-left back button + `aria-label`（或 §10.5 的 labeled 返回）
  - 中間: page identity (「共編設定」/「探索」)
  - 右側: optional primary confirm action (「儲存」/「完成」)
  - ⚠️ **操作面板（編輯行程 / 加景點 / 換景點…）已不走這套** —— 它們改用 `StackPanelHeader`（`‹` 前一層 / `✕` 整個關閉，兩者皆有 44 CSS px hit area、右側為 primary action slot（完成鈕，#1559）），見上「Operation stacking / Operation drill-down」段。此處「第二層 = form 全頁」的舊描述僅適用**未納入 `TripStackLayout` group 的獨立子頁**；納入 group 的操作以 Operation stacking 段為準（2026-07-23 標註分界）。

**Action button (`.tp-titlebar-action`)**
- 唯一合法 class，禁止自製 ad-hoc class
- **Ghost icon button family**：無 border、透明底、hover 出 `--color-hover` + `--color-accent-text` 文字（**不是 `--color-accent`** —— 它疊 `--color-hover` 只有 3.27:1，見 §Color Approach 通則）。對齊 Apple HIG / iOS toolbar 慣例，跟 `.tp-titlebar-back` 同 family。既有的 `.tp-titlebar-back` / `.tp-titlebar-action` call-site 收斂於 #1169。
- 兩 variant: default ghost / `.is-primary` accent filled (CTA 強調用，Tracerocta 實心)
- 桌機: rounded rect (radius-md 8px) + icon + 文字 label
- 手機: square 44×44 + radius-md + icon-only (label hidden via `.tp-titlebar-action-label` @media)
- 44×44 min tap target
- 多 action 水平排列, `.tp-titlebar-actions` wrapper, gap 6px

**Button family radius 統一規則**
所有 TitleBar button (含返回 / icon trigger / action) **一律 radius-md (8px)** — 不用 radius-full pill。
**例外（#1879／#1884，iOS 27 標題列）**：手機（≤760px）的返回鈕玻璃 `.tp-titlebar-back` 與按鈕組玻璃 `.tp-titlebar-group`（含組內按鈕）用 `--radius-full` 膠囊 —— iOS 26 起按鈕預設膠囊形、返回鍵與自訂按鈕各自分組浮在 Liquid Glass 上（研究文件第 3.2、4.2 節），方角會與底部 tab bar 的膠囊玻璃不成一套。桌機只有兩顆以上按鈕的按鈕組用膠囊（#1892），其餘仍是 radius-md。

**全 TitleBar button class** (都 ghost、無 border、44×44 min tap)
- `.tp-titlebar-back` — 左側返回 button, 44×44 ghost icon
- `.tp-titlebar-action` — 右側 action (icon + 文字 / mobile icon-only)，可加 `.is-primary` 變實心 accent CTA
- `.tp-titlebar-icon-btn` — OverflowMenu kebab trigger, 44×44 icon-only ghost
- **`TripTitleSwitcher`（標題即切換器，owner 2026-07-21）** — 地圖、行程（手機）、分帳標題列與行程頁 hero 標題共用（#1879：hero 標題內不截斷、可換行）；標題文字本身是 button、後掛 SVG chevron（`.tp-titlebar-trip-title` + `.tp-titlebar-trip-title-chevron`），取代舊的 `.tp-titlebar-trip-picker`（右側獨立 `⇄ ▾` icon pill，已移除）。點標題展開 `.tp-titlebar-trip-dropdown`（`role="menu"`）。**W6 HIG a11y**：每列 `role="menuitemradio"` + `aria-checked`，目前行程列加 checkmark SVG（`.tp-titlebar-trip-row-check`，accent 色）讓 VoiceOver 讀得出「已選取」；行程 >8 筆時 dropdown 頂顯 scoped 搜尋框（`.tp-titlebar-trip-search`，本地 filter title/name/countries/id，非頁面內容搜尋、不與 W7 page-level 搜尋守衛衝突）。單一行程 → 純文字不給可點假象。
- 漢堡選單 (TripsListPage embedded EmbeddedActionMenu) 直接複用 `.tp-titlebar-action`，不再有獨立 `.tp-embedded-menu-trigger` class

**Sub-content 規則 (TitleBar 下方)**
- eyebrow + meta: 用 `.tp-page-eyebrow` + `.tp-page-meta` inline 在 TitleBar 下方第一行 (settings/list page 資訊密度需求)
- Sub-toolbar (DayNav, day tab strip 等): 可緊貼 TitleBar 形成 sticky chrome group, 但須是獨立 sticky element 不影響 TitleBar height
- Content section: 16-24px top buffer

**Layout container 規則 (parent of `<TitleBar>`)**
- 用 grid `grid-template-rows: auto 1fr` (chrome auto + main 1fr) 為標準 pattern
- 或 flex column + content child 明確 `flex: 1 1 0` 撐滿剩餘空間
- 不可 flex column without explicit child flex behavior — 會 squeeze TitleBar 到 children min-size

### Desktop Sidebar（`DesktopSidebar`）
- 只在 desktop mode 顯示。
- **整欄隱藏（#1708，原型 #1704 變體 A，owner 2026-11-14）：** 品牌列右側有切換鈕（`sidebar.left` 圖示，`aria-expanded`／`aria-controls`，快捷鍵 ⌥⇧S）；收合＝整欄隱藏、不留圖示窄欄，中欄推到最左，切換鈕改浮在中欄左上。預設展開；視窗 <1200px 自動收合，窄視窗手動展開是**推開內容**（不做浮層）。寬視窗的手動選擇存 `localStorage`（`tp-sidebar-collapsed`）；窄視窗的展開只是暫時狀態，跨過 1200px 即重設，因此自動行為不覆寫手動偏好。減少動態效果時欄寬不做動畫。狀態在 `src/lib/sidebarCollapse.ts`。
- **rev2 owner 2026-07-19（§10.1）：macOS sidebar** — 由上而下＝品牌 → **主導覽**（行程/地圖/分帳/收藏）→ 分隔線 → **「我的行程」清單**（`useMyTrips` 注入 `/api/trips?all=1`）→ Bot（帳號列上方）→ 帳號 chip 左下 → `/account`。桌機底部膠囊隱藏後，primary nav 回到 sidebar 頂部。主導覽 active 用 accent-bg tint 底＋`--color-selected-fg`（icon 換實心、未選 icon muted，#1707）；清單項連 `/trips?selected=<id>`，active trip（URL 推導）為次，見下 Active state。
- 清單狀態：`trips===undefined` → skeleton（不先渲染空態）；`[]` → 「尚無行程」；有資料 → 逐行 `.tp-trip-item`。
- Auth loading 不預設成匿名狀態：userinfo 尚未 resolve 時，底部帳號區只保留 neutral loading chip；不得先顯示「登入」「未登入」或 account chip 後再切換。
- Primary nav 順序（行程 / 地圖 / 收藏 / Bot）+ active route patterns 由 `navItems.ts`（`PRIMARY_NAV_ITEMS` + `isItemActive`）單一來源掌管，`GlobalBottomNav`（手機膠囊）共用同一份；nav testid＝`sidebar-nav-<key>`（vs 膠囊 `global-bottom-nav-<key>`）。
- **材質＝實底（#1689，owner 2026-11-13 簽核 B，取代先前 vibrancy 半透明毛玻璃）**：`background: var(--color-secondary)` + 右側 `1px solid var(--color-border)` 分隔線；不用半透明、不掛 `tp-glass`；寬度維持 216px、不做 icon rail。文字/hover/border 走主 app token → 自動 light/dark adapt。主導覽**不再**包 `--tabbar-*` 浮動框線卡片（該材質回歸只給手機底部膠囊）。
- Active state（#1707，ADR-0013）：**主導覽**＝`--color-accent-bg` 底 + `--color-selected-fg` 文字與實心 icon，未選 icon／文字 `--color-muted`；**我的行程目前項目為次**＝無底、`--color-foreground`、字重 700、左側 3px `--color-accent` 短條（地圖頁「地圖」為主、行程為脈絡；`/trips?selected=` 同理）。
- 「我的行程」分區標題是 disclosure button（`aria-expanded`，預設展開，摺疊狀態不持久化）；帳號列同時顯示姓名與信箱。
- 「我的行程」清單（#1709，#1704 變體 A）：頂端常駐過濾欄（placeholder「搜尋行程名稱」，即時篩選）；單行列分兩組——「進行中／即將出發」（結束日 ≥ 今天或無日期，不折疊）與「過去」（可折疊、預設折疊、標題顯示筆數；過濾命中過去行程時自動展開）；已歸檔不列入。`.tp-trip-item` 帶 `flex-shrink:0` 避免列被壓扁。
- `/trip/:id/map` 與 `/trip/:id/stop/:eid/map` active item = 地圖；其他 `/trip/:id/*` active item = 行程。
- 不和 page titlebar 重複放頁面說明文字。

### Compact Bottom Nav（`GlobalBottomNav`）
- 只在 compact mode 顯示，IA 與 desktop sidebar 同步（同一份 `navItems.ts`）。
- **常駐，捲動不隱藏**（owner 2026-07-20 / 07-21；捲動隱藏邏輯已於 2026-07-21 移除）。
- 高度需包含 safe-area inset，頁面內容必須留出底部 padding。
- Bottom nav 是主功能定位，不是 breadcrumb。子頁與明細頁 active item 依所屬主功能決定，不新增子頁 tab。
- Active item（#1707，[ADR-0013](docs/adr/0013-selection-style-tonal-bg-solid-icon.md)，取代 2026-07-24 實心 accent-fill 膠囊）：`--color-accent-bg` 淡柔褐膠囊 + `--color-selected-fg` icon/label，**icon 換實心版本**（`nav-*-fill`，選中不只靠顏色）；inactive icon／label 保持 `--color-muted`。**前景不可用 `--color-accent` 或 `#8A6038`** —— 疊在 accent-bg 只有 3.24／4.55:1，nav label 是 11px 小字（見 §Color Approach 通則）；選中前景一律 `--color-selected-fg`。

| Route family | Active bottom nav |
|--------------|-------------------|
| `/trips`、行程列表、行程明細、新增行程 | 行程 |
| `/map`、行程地圖、全域地圖 | 地圖 |
| `/expense`、行程分帳 `/trip/:id/expense`、衝突待處理 `/trip/:id/expense/conflicts` | 分帳（行程 tab 不亮；分帳頁不掛在 `TripLayout` 下，不載入整趟行程的天數；沒有任何行程時 `/expense` 顯示建立行程的引導） |
| `/favorites`、`/favorites/:id/add-to-trip` | 收藏 |
| `/explore`、探索結果、POI 詳細 | 收藏（active 同步「收藏」，via `additionalActivePatterns: [/^\/explore/]`）|
| `/bot`、我的 Bot 詳情 `/bot/:kind/:id`（`/chat`、`/manage`、`/account/access-tokens/*`、`/account/connected-apps`、`/settings/connected-apps` 轉到 `/bot`） | Bot |
| `/account`、developer apps | **（無）** —— 帳號不在 tab slot，這組路由不會有任何 tab 亮起 |

### 分帳的衝突待處理（#1846，依 #1828 原型）

- **入口**：分帳頁頂端一列「N 筆離線時的變更需要處理」（只算這趟行程），點了開 `/trip/:id/expense/conflicts`。
- **全頁**：手機、桌機都是全頁（桌機不開右欄、不用 sheet）；標題「同步衝突」，左上返回「分帳」，**右上「完成」**。
- **A 逐筆卡片**：每筆一張卡，上方小字是類型（「雙方都改到 · 支出」「刪除與修改衝突 · 支出」「被拒絕、請修正 · 支出」，被拒絕用 destructive 色），下方是名稱。
  - 雙方都改到：radio 三選一「你的／〈對方名字〉的／放棄這次修改」。金額、幣別、分攤方式、分攤值是一組，一起選；只有你改到的欄位在卡片下方註明「會自動合併」。選「對方的」時，那些自動合併的欄位仍會送出；選「放棄」則都不送。
  - 刪除與修改衝突：radio 二選一「你的（刪除這筆）／對方的（改過的值）」。
  - 被拒絕、請修正：顯示「你離線時記的」摘要與原因，按鈕「捨棄」「修正…」（修正開編輯畫面，帶 `conflict` 參數）。
  - 金額依幣別的最小單位格式化（幣別小數位數以 `/api/currencies` 為準，不照 ISO 4217）。
- **完成**：只套用有選的那幾筆；沒選的留著。全部處理完回到分帳頁；什麼都沒選直接回去。
- 原型的預設勾選（「你的」）不沿用：不替使用者預選，避免按「完成」就覆蓋別人的修改。

### 分帳頁：帳本、記支出、分帳成員（#1850，依 #1828 原型）

**這一節是「操作頁在桌機一律開右欄」（§Layout Operation stacking）的例外**：分帳依 #1828 owner 決定改走 macOS 慣例，新增／編輯用 sheet，看明細與分帳成員用右欄。Web 與 App 有差異時以 App 為準。

- **標題列**：左側是行程下拉（#1892）。右側膠囊左邊是「＋」（新增支出，`aria-label="新增支出"`），右邊是「⋯」，其他動作放「⋯」選單（記一筆還款、結算、分帳成員、幣別與匯率）。viewer 沒有「＋」，「⋯」只剩唯讀的項目（結算、分帳成員、幣別與匯率）。
- **帳本**：
  - 手機（<1024）：iOS 清單，依日期分組；每列名稱、「〈付款人〉付 · N 人均分」、金額，右側是「你的份」或「你借出」（自己付的那筆）。還沒送出的列加註「尚未同步」。點列開明細（整頁，左上返回「分帳」）。觸控時**左滑露出「刪除」**、**長按出情境選單**（編輯…、複製一筆、刪除）；兩者都另有鍵盤與輔助技術可用的路徑（明細頁的編輯與刪除、右鍵／Shift+F10）。viewer 沒有左滑與長按選單。
  - 桌機（≥1024）：macOS 表格（欄位標頭、金額靠右、隔行底色）。**單擊是選取**，右欄（inspector）顯示該筆明細；右欄打開時先收起日期與分攤兩欄。右鍵／Shift+F10 出情境選單（打開明細、編輯…、複製一筆、刪除），選取列按 Delete 等於刪除。Esc 關閉右欄。viewer 沒有情境選單（原型「viewer 都沒有」），單擊仍是選取並開明細。
- **記支出／編輯支出：單頁 sheet**（`role="dialog"` + `aria-modal`，接 `useSheetBehavior`）。
  - 手機：全螢幕 sheet，標題列「取消／新增支出／加入」，編輯時右側是「完成」。
  - 桌機：置中 sheet（寬 540），標題在左上，「取消」「加入／完成」在右下角。
  - 有修改過再按取消或 Esc，先出 ConfirmModal 確認是否捨棄。
  - 欄位：金額（依幣別最小單位限制，日圓不能有小數、美元最多兩位）＋幣別彈出式按鈕；名稱；付款人彈出式按鈕（預設自己對應的成員）；分攤方式分段控制「均分／金額／比例／份數」；每位成員一列勾選參與與即時預覽金額（不參與的顯示「不參與」）；指定金額與比例加總不符時紅字「還差／多了」；日期、分類、備註。送出前用分帳核心 `validateExpense` 檢查，有錯不能按「加入」。幣別預設是預設幣別（旅行幣別第一個，沒有就是本國幣別）。
  - 彈出式按鈕用原生 `<select>`（目前值打勾由系統選單提供），外觀是目前值加上下箭頭。
- **明細**：名稱、金額、分類與日期、付款人、每人分攤金額、記錄者與最後修改者（Bot 寫的標「Bot」）。「編輯」在標題列右側（桌機在右欄標題列），「刪除支出」是清單底部的紅字列，按下先出 ConfirmModal（標題含支出名稱，按鈕「刪除支出」）。還沒同步的那筆不能編輯或刪除，同步後才可以。
- **分帳成員**：手機整頁、桌機右欄。清單列出每位成員（已對應帳號／只有名字、不預設包含、預設份數）。「新增」只能加只有名字的成員；點成員進編輯：名字、對應帳號（可對應到行程自動帶入、還沒被別人對應的旅伴帳號，或「不對應」）、新支出預設包含（switch）、預設份數；「完成」在標題列右側。沒有被支出用到的成員可以刪除（先確認）。viewer 全部唯讀。
- **快捷鍵**：新增支出綁 `⌥⇧N`（全域 `shortcutAttrs('new')`），桌機另外接 `⌘N`／`Ctrl+N`（原型的決定）。一般瀏覽器分頁會把 `⌘N` 留給自己開新視窗、頁面收不到，只有安裝成 App 的視窗才有效，所以 `⌥⇧N` 是保底。
- **結算 hero（#1888，取代 #1851 的「我的收支」卡）**：手機與桌機都在帳本上方、內容最頂端（品牌 hero，標題是 h2）。「跟你有關的轉帳」手機在帳本上方，桌機在帳本右側一欄（寬 340）；右欄（inspector）打開時移到帳本下方。
  - 成員：標題是你目前各幣別的應收／應付（「你應收 ¥3,250」，多幣別以「、」分開；淨額全為 0 是「已結清」；還沒有支出是「還沒有要結算的帳」）。副標「N 人 · N 筆 · 總支出…」，多幣別加「各幣別分開計算」，有設定結算幣別且匯率齊全時再附「合併成〈結算幣別〉約…」。統計格「我付了」（你墊付的全額）、「我的份」（你分攤的金額），都不實心；多幣別以「+」相連、只列有金額的幣別。接著「跟你有關的轉帳」，每筆有「記還款」（viewer 沒有）。
  - 不是帳本成員的 viewer：hero 標題「總支出…」（各幣別合計），沒有統計格；下面是全部建議轉帳。
  - 新增支出是標題列膠囊裡的「＋」圖示，不是實心柔褐（#1892 取代 #1888）；帳本空白時的「記第一筆支出」與首頁的「確認幣別」維持淡柔褐底。
  - 結算一律由分帳核心在本機算，包含尚未送出的支出與還款。
- **結算（#1851，原型結算 A 分組卡片）**：手機整頁、桌機右欄（與明細、分帳成員相同）。分段控制「分開／合併」：有結算幣別時預設「合併」，否則「分開」。
  - 分開：每個幣別一張卡片，列出每人已付、應付、已還／收到與淨額，下方是建議轉帳（「記還款」）；淨額全為 0 時卡片標「已結清」。
  - 合併：缺匯率時紅字列出缺哪些幣別；可寫的人在卡片上方選結算幣別、輸入「1 〈幣別〉= ? 〈結算幣別〉」後「儲存匯率」（寫入分帳設定，需要連線）。匯率齊全時顯示「合併成〈幣別〉」卡片與建議轉帳。viewer 只看，不能改匯率。
  - 旅行幣別還沒確認（分帳設定 `version` 為 0）時不能存匯率：改顯示「確認後才能設定結算幣別與匯率」與「確認幣別」按鈕，打開「幣別與匯率」。不會拿伺服器預設值替使用者確認幣別。
  - 底部「還款紀錄」列出已記的還款（未同步的加註）。
- **新增還款：單頁 sheet**（同記支出的殼：手機全螢幕「取消／新增還款／加入」，桌機置中、按鈕在右下）。欄位：付錢的人、收錢的人、金額＋幣別、日期、備註；從建議轉帳打開時全部帶入。改用跟建議不同的幣別時，提示「不會沖抵〈原幣別〉的債，各幣別分開結算時兩邊都會留著」；從「⋯」打開且有多個幣別時，提示還款只沖抵同一幣別。送出前用分帳核心 `validateRepayment`。
- **幣別與匯率**：從「⋯」打開，手機整頁、桌機右欄。上半是幣別（與行程表單共用同一個幣別區塊：平常只列旅行幣別與本國幣別，按「編輯」才能排序或移除），下半是「匯率與合併結算」：可寫的人選結算幣別、輸入每個旅行幣別的匯率後「儲存匯率」；viewer 只看目前的結算幣別與匯率。旅行幣別還沒確認時下半只提示先確認。
- **舊行程第一次打開分帳**：分帳設定還沒確認（`version` 為 0）時，可寫的人在帳本上方看到幣別區塊，依行程國家建議旅行幣別，按「確認幣別」才寫入（與行程表單同一套邏輯）；viewer 不提示。
- **網址**：`?op=expense|edit|detail|members|settle|currencies&sel=<id>`；新增還款疊在任何畫面上，用 `repay=1`（從建議帶入再加 `from`、`to`、`cur`、`amt`）；複製一筆是 `op=expense&copy=<id>`；衝突待處理的「修正…」帶 `op=edit&sel=<id>&conflict=<衝突 id>`，開「修正支出」sheet，送出後移除那筆衝突。

### Day Nav (Trip Detail + Map page 共用視覺)

Trip detail 與 Map page 共用同一個 underline tab primitive — `<MapDayTab>` 元件 + `.tp-map-day-tab*` CSS family。Trip detail 透過 `<DayNav>` wrapper 加上 sticky modifier；MapPage 直接用 plain wrapper（黏在底部 card-rail 上方）。

**Tab 規格 (`.tp-map-day-tab`)** — 單行 eyebrow「Day N / 全部」（2026-11-14 比照 App，取代「DAY N / 總覽」），無日期副標（2026-07-17 移除）
- **統一色系（owner 2026-07-24；地圖與 Trip 明細頁一致，不套 dayColor）**：
  - Idle: `Day 1` eyebrow muted 文字、透明底
  - Active: **`--color-accent-bg` 不透明淡柔褐膠囊 + `--color-selected-fg` eyebrow**，比照 root tab（`.tp-global-bottom-nav-btn.is-active`）。底不透明，所以疊在地圖玻璃上對比（6.31／深色 5.74）與底下內容無關。——（沿革：2026-07-17「淡 tonal pill」→ 2026-07-24「比照 root tab 實心」→ 2026-11-14 #1707 回到淡底 + 深前景，ADR-0013；同批移除地圖 idle eyebrow 的 per-day 色）
- Hover (idle): `color-foreground`
- min-height 34px（扁平 strip，不搶垂直空間）；桌機（≥1024）每 tab 固定 88px、水平可捲
- Today marker: eyebrow 文字後綴「· 今天」（不是另一個 pill）

> **Day color 規範**：per-day dayColor 只用於 Map page 的 **entry card**（num + eyebrow）與 **polyline**，服務「N 條路線視覺區分」；**Day 指示 tab（MapDayTab）不套 dayColor**，統一柔褐 accent —— 多色不溢出到 day tab chrome。詳見上方「Day palette exception」。

**Strip container（外層 `.tp-map-day-tabs` + 內層 `.tp-map-day-tabs-scroll`）**
- 外層 `.tp-map-day-tabs`：玻璃膠囊（glass blur 14px、玻璃底、邊框、落影），不加 mask
- 內層 `.tp-map-day-tabs-scroll`：horizontal scroll + scrollbar hidden；溢出時還能捲的一側做 28px 邊緣淡出（mask 只淡 tab 內容，外層玻璃保持完整），鍵盤聚焦 tab 時取消遮罩
- Day 條高度 `--day-strip-h: 46px`（tab 34 + 上下 padding 5+5 + 上下邊框 1+1）
- Trip detail 加 modifier `.tp-map-day-tabs--sticky`（#1882）：position: sticky, top: `calc(var(--titlebar-h) + env(safe-area-inset-top) + var(--day-strip-gap))` = 72px (desktop) / 64px (compact)，與 TitleBar 間距 8px；滿欄寬的獨立玻璃（`--tabbar-rim`／`--tabbar-shadow`），各天膠囊等寬，選中 `accent-bg`＋`selected-fg`
- 錨點 #dayN 跳轉：每日色卡 `.tp-day-card { scroll-margin-top: var(--anchor-scroll-margin) }` = 127px (desktop) / 119px (compact)（TitleBar 64/56 + safe-area + gap 8 + Day 條 46 + 9px），唯一來源是 CSS token，JS 不覆寫；跳轉後色卡頂端落在 Day 條下方約 9px
- TripPage 的 `.ocean-page` 桌機 top padding = 0（讓 sticky day strip 緊貼 TitleBar 無空隙）；mobile 已是 0
- MapPage 不用 modifier：top border 當作底部 card-rail 上邊界，自然 stack 在頁面 flex column
- TripPage 內 `<TitleBar>` 已 sticky top:0，`<DayNav>` 設 top:72/64px → 兩者凍結頂部成 sticky chrome group

### Trip Detail Page
- Desktop / compact 共用同一份 `TripDetail` 內容樹：DayNav、stop list、住宿、交通、地圖摘要、錯誤訊息、空狀態都不可拆成兩套邏輯。
- Desktop 只增加 sidebar、較寬 content、可選的輔助欄；compact 只改成單欄、hamburger、bottom nav。
- 所有資料來源、mutation、loading/error state 必須共用，確保手機與桌機功能一致。

### 桌機三欄操作堆疊（`TripStackLayout` + `OperationShell`）

owner 2026-07-18「6 條全接」+ 2026-07-21「桌機三欄 shell panel 化」。所有「從行程詳情鑽進去的操作／設定頁」共用同一套 host（`/trip/:tripId/*` 下 pathless layout route `TripStackLayout`）：

- **涵蓋路由**：編輯行程 / 加景點 / 新增景點 wizard / 複製 / 移動 / 換景點 / 編輯 entry（既有 6 條）+ **共編設定 / AI 健檢 / 行程筆記**（v2.57.x 遷入）。
- **桌機（≥1024px）**：3 欄 —— sidebar｜中欄（`TitleBar` 行程名稱 + 返回 ｜ `<TripPage noShell>` 行程詳情）｜右欄 `OperationShell` bare panel（共用 `StackPanelHeader`：`‹` 前一頁 / `✕` 整個關閉）。中欄 TitleBar 的「返回」與右欄「✕」同語意，都導回 `/trips?selected=:id`。
- **手機（<1024px）**：`OperationShell` render 自己整頁（`AppShell` + `StackPanelHeader`，無 TitleBar）；共編設定/AI 健檢/行程筆記這 3 頁另帶 `GlobalBottomNav`（`OperationShell` 的 optional `bottomNav` prop —— 既有 6 條操作路由手機版本來就無底部 tab，維持不變）。
- **已知取捨**：從 `/trips?selected=X`（`TripsListPage` 內嵌行程檢視）導覽進任一條堆疊路由，仍會切換到不同頂層 route（`TripsListPage` unmount，`TripStackLayout` 掛一份新的 `<TripPage noShell>`）—— 不是同一個 component instance 保留，而是「沒有整頁 reload、中欄 header 全程可見、行程資料重新抓一次」。
- Mockup：`docs/design-sessions/2026-07-21-desktop-third-column-panelization.html`（2026-07-21，待 owner sign-off）。

### Form Pages

複雜 form 流程必走全頁 + TitleBar shell，不用 modal。

**Routes**
- `/trips/new` — 建新行程
- `/trip/:id/edit` — 編輯行程
- `/trip/:id/add-stop?day=N` — 加景點
- `/trip/:id/stop/:eid/edit` — 編輯景點
- `/trip/:id/stop/:eid/(copy|move)` — 複製/移動景點到其他日
- `/developer/apps/new` — 建 OAuth client
- `/bot/connect` — 接上新的 Bot（逐步流程：一步一畫面、進度指示；步驟只在畫面上不進網址，瀏覽器上一頁＝上一步；已填資料離開走「放棄這次設定？」）

**Page 結構**
- Shell: AppShell (sidebar desktop / bottom nav compact)
- Titlebar: sticky `<TitleBar>` + 返回 + 單行標題 + 右側 primary action
- Content: form-first single-column, `max-width: 1040px`
- 取消/送出 actions: TitleBar 右側 primary action；返回即取消，不設底部列（見下「表單頁主要動作」）
- Mobile: full-width, page bg (不是 backdrop overlay)
- Desktop: content max 1040px 置中

**禁止**
- Modal backdrop / portal 浮層
- 大型 split hero / 形象圖
- Loading 蓋住 page (改用 `<PageErrorState>` 或 inline skeleton)

### 表單頁主要動作（owner 2026-11-08 定案，#1559；取代舊「完成鈕走底部列」「標題列加底部列對稱」兩種說法）

> 按鈕用文字或圖示、左側用 ‹ 或 ✕，改以「對齊 Apple 內建 App（iOS 27）」為準（ADR-0021）。本段的位置、狀態、錯誤與次要資訊規則仍有效；下方寫「儲存／加入維持文字」「✕ 留在主要動作右邊」的句子隨 #1908 實作時退役。

**單一規則：所有表單頁（新增／編輯／選擇／確認類全頁）的主要動作（完成／儲存／建立／送出／確認）一律放標題列右側（`TitleBar` 用 `TitleBarPrimaryAction`；操作頁用 `OperationShell` 的 `primaryAction`，由 `StackPanelHeader` 的右側 primary action slot 渲染）；左側為返回（＝取消，含未儲存守門）。`.tp-page-bottom-bar` 對表單頁退役，不再新增使用。**

- 左側：44×44 返回鈕。返回即取消；有未儲存內容時走既有「捨棄未儲存？」守門，不另放「取消」鈕。
- 中間：單行標題，過長以 ellipsis 截斷（`min-width:0` + `text-overflow:ellipsis`），完整文字放 `title` attribute。
- 右側：恰好一顆主要動作（`.tp-titlebar-action.is-primary`），高度 44，寬度至少 44。**表單頁手機也顯示文字 label**（建立／儲存），靠 `.tp-titlebar-action--labeled` 蓋過 ≤760px icon-only 規則；**「完成」例外（#1877，owner 2026-12-21 推翻 #1559 當時「完成顯示文字」的決定）：手機（≤760px）改主色打勾圖示鈕（`.tp-titlebar-action--done`，`aria-label="完成"`、44×44、停用語意不變），桌機維持文字；有通用符號的動作用符號，「建立／儲存／加入」這類無通用符號者維持文字，鍵盤上方工具列的「完成」（收鍵盤）也維持文字**；只有非表單頁的 chrome action（新增、選單）維持 icon-only。操作頁的 `✕`（整個關閉）留在主要動作右邊。
- 狀態：
  - 停用（必填未齊）：`disabled` + opacity 0.5（沿用 `.tp-titlebar-action:disabled`），不隱藏；停用原因由內容區欄位／摘要列說明。
  - 送出中：label 換成 busy label（「建立中⋯」），前置 spinner，`disabled`、`aria-busy="true"`；返回鈕（操作頁連 `✕`）同時停用避免中途離開（`TitleBar` 的 `backDisabled`、`StackPanelHeader` / `OperationShell` 的 `busy`）。
  - 錯誤：不放在標題列。錯誤訊息是標題列正下方的 `role="alert"` 橫幅（`FormErrorBanner`，`.tp-form-error-banner`；`OperationShell` 的 `errorMessage`），出現時先 `scrollIntoView`；主要動作回復可點以便重試。
- 次要資訊與次要動作搬回內容區：
  - 計數／摘要（已選 N 個、行程摘要、自動儲存狀態）→ 標題列下方的 sticky 摘要列 `.tp-form-summary`（`FormSummaryBar`；`OperationShell` 的 `summary`）。
  - 與表單欄位同性質的控制（發布狀態、分類）→ 內容區內的欄位列或卡片（EditTripPage 的發布狀態在表單頂端卡片；ChangePoiPage 的分類 chip 在「已選景點」卡片下的欄位列，picker 向下彈出，不再需要 dropUp）。
  - 破壞性動作（刪除）→ 內容區最底部的 danger zone（沿用 `EditEntryPage` 的 `.tp-edit-entry-danger`），仍以確認對話框二次確認；不放標題列。
- auto-save 頁（EditTripPage）：沒有「儲存」，右側放「完成」（等同返回），摘要列顯示「已自動儲存」（儲存中 → 「儲存中⋯」、有未存變更 → 「變更將自動儲存」）。
- 鍵盤（手機）：標題列 sticky 於頂端，鍵盤彈出時位置不變，主要動作隨時可點（不再有底部列被鍵盤頂起或遮住的問題）。
- 安全區域：標題列頂端 `padding-top: env(safe-area-inset-top)`；不再為底部列預留高度。
- 例外：`DeveloperAppNewPage` 尚未搬（#1559 範圍是 NewTrip／EditTrip／AddStop／ChangePoi／EntryAction 五頁），暫時仍用 `.tp-page-bottom-bar`（兩者並用）；它搬完後刪除 `.tp-page-bottom-bar` 的 CSS 與 AppShell 內的對應覆寫。非表單頁（列表、詳情、對話框內的確認）不適用本規則，對話框維持 dialog 內部按鈕列。

**EditEntryPage（編輯景點）欄位順序（v2.55.x）**
- 由上而下：**起訖時間**（最上）→ **說明**（全寬 textarea，緊接時間下方）→ POI 正選卡（分類 / per-POI 備註 / 置換）→ 備選清單 → 從上一站移動方式 → 刪除停留點（danger）。
- 起訖時間 `TripTimePicker` 開 `clearable`：popover 底部「清除時間」把值設回空 → `start_time`/`end_time` 寫 `null`。空值合法（未定時段的停留點），validation 只在非空時檢查格式與先後。
- **說明** = entry-level 自由文字（`trip_entries.description`，AI 規劃時生成，例「放好行李休息一下，準備晚餐出門」）。autosave PATCH `/entries/:eid { description }`；純空白 → `null` 清除。與 per-POI 備註（`trip_entry_pois.note`）分屬不同層級、並存不重疊。

**行程表單的國家與幣別（#1838、#1848；原型 #1828 決定 A「國家、幣別各一段」）**
- 新增行程（`NewTripPage`）與編輯行程（`EditTripPage`）都有「國家」「幣別」兩段，國家在前、幣別在後。國家不預設 `JP`。
- **國家**（`TripCountryField`）：
  - 已選國家一國一列，右側「移除國家：〈名稱〉」；由目的地帶入的列加註「依目的地帶入」。
  - 沒有國家時先說明（有目的地：「抓不到目的地所在的國家…」；沒有目的地：「加入目的地後會帶入國家…」），並直接列出常去國家；有國家時按「從常去國家挑」才展開。
  - 常去國家＝`/api/currencies` 各幣別涵蓋的國家，依幣別清單順序、不重複；預設只列前 8 個，「更多國家」展開全部，已選的國家一律列出。不在前端另存一份國家清單。
  - 國家名稱用 `Intl.DisplayNames`（zh-TW 短名稱），韓國、阿聯照台灣慣用寫法。
  - 幣別清單載入不到（離線且沒有快取）時不列常去國家，改提示「需要連線才能載入常去國家。」；已選的國家照常顯示、可以移除，目的地的國家等清單載入後才帶入。
  - 編輯目的地時重新建議：新加的目的地帶入它的國家；移除目的地時，只由它帶入、使用者沒手動選的國家跟著拿掉；使用者手動加的或手動移除的國家不被覆蓋。既有目的地（API 沒有回傳目的地的國家）帶進來、已存在行程上的國家，視為已存的選擇，不會因移除目的地而拿掉。
- **幣別**（`TripCurrencyField`）：
  - 旅行幣別清單（第一個標「預設」，依國家建議的標「依國家建議」）＋本國幣別彈出式選單。平常只顯示清單，按「編輯」才出現上移、下移、移除；不在編輯時可「新增幣別」。旅行幣別為空時顯示「未設定（用本國幣別記帳）」。
  - 新增行程：依國家建議；使用者改過就不再跟著國家變；建立行程後一併寫入分帳設定。
  - 編輯行程：分帳設定還沒確認（`version` 為 0）時顯示依國家的建議與「確認幣別」實心按鈕（`--color-accent-fill`），確認才寫入；確認後每次修改直接寫入分帳設定（需要連線，離線時停用並說明）。被擋（幣別已被使用、要移除的是結算幣別）時顯示原因並回復。viewer 唯讀。
  - 底部註明匯率與合併結算在分帳「⋯」選單的「幣別與匯率」。分帳頁的「幣別與匯率」與舊行程第一次打開分帳的確認，用同一個幣別區塊（`TripCurrencySection`）。

### Stop Card（rev2 route-list · Apple Music track row，v2.55.99）

> **⚠ rev2 owner 2026-07-17（mockup Section 02，`docs/artifacts/2026-07-17-v3-desktop-prototype.html`）：停留卡改 Apple Music track row —— 動作從「展開明細一排 icon 工具列」收進單顆 ⋯ context menu（Apple 列表語彙：不在列上排 icon）。**

- **時間軸上方不放標題列**（#1879）：當天停留點數、距離、時長只在每日色卡顯示，時間軸不再重複「行程 · N 個停留點」。
- **Grid（`.tp-rail-item`）**：resting = `編號 node(24) | body(1fr)`（桌機手機統一、無常駐 grip 欄 → Apple 乾淨列）；排序模式才插 grip 欄 = `grip(24) | node(24) | body(1fr)`。grip/node/head 皆無顯式 `grid-column`，靠 source order 自動落欄、兩模板通用。類型 icon tile 已退場（v2.55.90），**編號 node 為 route spine 唯一 leading 元素**、類型走 sub-line label；飯店也納入當日連續 stop 編號，不以住宿 icon 取代序號。
- **Typography**（對齊 mockup `.stop-n:291` / `.stop-s:296`）：標題 `.tp-rail-name` = `--font-size-headline`（17px 桌機 / `--font-size-callout` 16px 手機）/ **weight 500（medium，非 bold；Apple Music track row 質感）** / `letter-spacing: -0.012em`（SF 式緊排）/ nowrap ellipsis；**選中（`[data-expanded]`）→ 600**。副標 `.tp-rail-sub` = `--font-size-subheadline`（15px）/ `letter-spacing: -0.006em` muted，inline 串接 time chip · 類型 · 停留 · ★rating · desc。（先前 15/11px 太小是「不像 Apple」主因；標題此處刻意用 500 medium 而非 card-title 700，為 Apple Music track row 例外。）
- **內縮分隔線**（mockup `.stop-c::after:278`）：列間 hairline 走 `.tp-rail-item::after`（`left: 44px` 桌機 / `36px` 手機 = padding+node+gap，對齊文字起點）而非全寬 border-bottom；hover / 展開 / 末列隱藏。Apple 列表簽名細節。
- **動作 = ⋯ context menu**：row 右側 `.tp-rail-head-actions` = ⋯ trigger（桌機 hover/focus/menu-open 才顯、觸控恆顯）+ 展開 caret。⋯ 用**原生 Popover API**（top-layer 自動逃 `.tp-rail-content` 的 overflow:hidden、light-dismiss、鍵盤 ↑↓/Home/End）。menu 分組（destructive 獨立末組）：**在地圖開啟｜編輯備註 / 換景點 / 編輯景點｜重新排序 / **上移一格 / 下移一格**（W13 拖拉 a11y：VoiceOver/觸控不靠拖曳的替代排序，首列無上移、末列無下移，與拖曳共用 `applyReorder`→`/entries/batch`）/ 複製到其他天 / 移到其他天｜刪除景點（紅）**。testid 沿用舊 toolbar（`timeline-rail-edit/-delete/-copy-open/-move-open-N`）。展開明細只留**資訊面**（景點說明 / 備註 inline / 備選景點），**無 action 工具列**（`.tp-rail-actions` 已移除）。
- **右鍵 / 鍵盤開選單（#1694）**：`RailRowMenu` 收 `contextTargetRef`，該元素上**右鍵**（游標位置開）、**Shift+F10 / 選單鍵**（元素左側垂直置中開）開出和 ⋯ 同一個選單；輸入框、連結、選單內保留瀏覽器原生行為。列內聚焦（非輸入框）按 **Delete** 開「刪除景點」同一個 ConfirmModal（排序模式停用）。**同一個機制延伸到（#1695）**：行程卡與側欄行程列（`TripCardMenu` 收 `contextTargetRef`；側欄行程列用 `hideTrigger`，不渲染 ⋯，與 `RailRowMenu` 同名；Delete 鍵都走 `onDeleteKey`）、收藏卡（`RailRowMenu` + `hideTrigger`：加入行程｜移除收藏〔紅、末組〕；Delete 對該卡開「移除收藏」確認，卡片已在選取中則沿用整組選取）。三者共用 `useContextMenuTrigger`（`src/hooks/`；右鍵 / Shift+F10 / 選單鍵 / Delete），不另做第二套。**權限一份**：選單項、右鍵、Delete 同一個判斷——刪除行程與歸檔 owner-only（`isTripOwner`，旅伴沒有該選單項、Delete 鍵不動作）；刪除景點要求非 viewer（`canEditTrip` → `EntryEditAccessContext`，預設 fail-closed；與後端 `hasWritePermission` 的 `role != 'viewer'` 一致，`/api/my-trips` 沒帶 role 時退回 `ownerUserId`）。
- **排序模式**：⋯「重新排序」→ `.tp-rail-body[data-sort-mode]`：所有列顯 grip、可拖（dnd-kit，`useSortable` disabled 由 sortMode gate）、底部 sticky「完成排序」bar 退出。resting 列不放常駐 grip（拖拉排序在 ⋯ 內，非列上 icon）。
- **依類型 tone 上同色系淡底**：卡片 bg = tone `-subtle`、border = tone `-bg`（柔褐／sage／粉，見 Stop Type Color Convention）。`data-now="true"` → 編號 node accent 實心；`data-past="true"` → opacity 0.55。

### Travel Connector
- Stop 之間的交通段（travel pill）：**sage 描邊式** — 透明底 + 1.5px sage 邊框 + sage `-deep` 文字/icon（取代填滿）。
- 縮排 34px（對齊 stop 內 icon box 左緣）。

#### 同一地點 / 免交通 state（v2.55.46）
- 使用者可把一段連續同地停靠（如同一機場內兩停靠點：那覇機場 → 牛排屋88 機場店）手動標記為「免交通」→ travel pill **收合成「同一地點」marker**，不顯示自動算出的荒謬車程（直線略過 1km walk/drive gate → 被算成開車 9.4 km／21 分）。
- **收合 marker = 中性描邊膠囊（v2.55.48）** — 形狀對齊交通膠囊（`.tp-travel-pill` 同 `--radius-full` + `padding:5px 14px`），但 tone 用中性 `--color-line-strong` 邊 + `--color-muted` 字，**刻意不用 sage**（sage 代表「有移動」；免交通是「無移動」要 recede）。`location-pin` icon（13px、opacity 0.7）+ caption（12px）「同一地點」。互動 timeline 上是 button（tap 開對話框改回交通方式；hover = `--color-hover` 暖中性底）。此中性膠囊與對話框同一地點選項（下方 `--color-line-strong` 邊）同語言 → timeline↔對話框↔編輯頁三面一致。〔v2.55.46 初版為裸 muted 圖釘（無膠囊容器），與交通膠囊並排視覺不一致，v2.55.48 改膠囊化。〕
- **兩個標記入口**（共用同一後端 flag + 同一 marker）：
  - **對話框（V1）**：TravelPill 8-方式晶片格下方，分隔線「或」後一整列「同一地點・免交通」。**非第 9 個晶片**（它不是交通方式）→ 中性選取態（暖中性底 + `--color-line-strong` 邊），與柔褐/ sage 晶片區隔。
  - **編輯頁（V3）**：EditEntryPage 交通段區塊一個 toggle switch（on = 柔褐 accent，active 慣例）+ 說明；on 時 dim 掉 3-mode segmented control。
- 資料：`trip_segments.no_travel`（additive nullable，migration 0084）。`1` = 免交通、`NULL` = 正常段。recompute 見 `no_travel=1` 跳過不覆寫（同 manual-lock）；read path（days/_merge、segments GET）吐 `sameplace` marker。列印/分享面（tripPrintData）顯「同一地點」。AI 健檢餵「同一地點（免交通，刻意無移動）」給 Claude，非「移動時間未記錄」。import 邊界強制 `no_travel=1 ⟹ min/dist/source NULL`。
- **端點失效**：換掉某停靠點的 master POI（真正 swap，非 no-op drift-repair）→ 相鄰段 `no_travel` 一併清 `NULL` → recompute 重算（「同一地點」前提隨端點改變而失效）。取捨：若只是重選「同機場另一航廈」這種仍同地點的 POI，會被重算成短程開車，需再標一次免交通。
- **交通說明**：一般段與免交通段都接在膠囊後面，用 `--color-muted` 內文；放不下就換到下一行並完整折行，不截斷。沒有說明時不佔位。
- Mockup：`docs/design-sessions/2026-07-10-same-place-no-travel.html`（sign-off 2026-07-10，V1+V3 雙入口）；marker 膠囊化 `docs/design-sessions/2026-07-10-sameplace-pill-consistency.html`（sign-off 2026-07-10，選 V1 中性描邊膠囊）。

### Trip Health Check Page (`tp-ai-health-*`)

行程健檢全頁。Route `/trip/:tripId/health`。入口：TripsListPage 卡片 ⋯ menu「行程健檢」+ TripPage ⋯ menu「行程健檢」。頁面只讀取並顯示最新一份報告；報告由使用者的 Bot 透過公開 MCP 寫入（ADR-0015），頁面不觸發健檢、不輪詢。

**命名注意**：避開 v2.23.0 既有 `<TripHealthBanner>` 與 `.tp-trip-health-banner-*`（POI lifecycle health：closed / missing）。健檢頁 component 用 `tp-ai-health-*` 前綴與專屬 testid `ai-health-*`，**禁** 重用 `tp-trip-health-*` 或 `<TripHealthBanner>` 容器。

| State | UI |
|-------|----|
| loading | skeleton（`ai-health-skeleton`） |
| empty (`report === null`) | `tp-ai-health-empty` block + sparkle bubble；可寫入的成員看到「尚未健檢過此行程」並引導請 Bot 處理，檢視成員（viewer）只看到「尚未有健檢報告」 |
| 有 findings | severity-grouped findings（高/中/低），hero meta 標示「由 〈Bot〉 產生於 〈日期〉」與建議數 |
| completed 且 `findings.length===0` | success bubble +「看起來沒有問題」 |
| 讀取失敗 | `ai-health-read-error` 提示 +「重試讀取健檢報告」；有上次報告時保留顯示 |

**景點狀態（`tp-ai-health-poi*`）**：報告下方固定有一段，列出已歇業與缺少資料的景點，和報告分開讀取，沒有報告也看得到。

- 數量放在頁首行程名稱下方（「已歇業 N」「缺少資料 N」），只列大於 0 的；數量以景點計，同一景點出現在多個停留點只算一個。
- 每列是景點名稱、「Day N 第 M 站 · 原因」與狀態標籤。標籤用中性底，不用紅色。備選寫成「第 M 站備選」。
- 只在一個停留點時整列可點；在多個停留點時，景點下方逐一列出停留點，各自可點；找不到停留點時只顯示、不可點。
- 可寫入的成員點了到編輯停留點；檢視成員點了回到行程並捲到該停留點。報告裡的「前往景點」相同。
- 沒有問題顯示「景點狀態看起來正常」；行程還沒有停留點時整段不顯示；讀取失敗顯示「重試讀取景點狀態」，不影響報告。

**請你的 Bot 處理**：hero 下方 `AskBotPanel`，展開後顯示可複製的指令（「幫我健檢『行程名』」）與「還沒接 Bot？」連結到 `/bot`。檢視成員（viewer）不能寫入，不顯示。

**Severity 顏色**：用既有 `--color-priority-{high,medium,low}-{bg,dot}` token（不用 柔褐 — accent 仍保留給 chrome / CTA / sight-food icon）。每張 finding card 左側 6px bar + bg = priority 半透明色 + foreground = priority dot。Count chip 同色系。

**Finding action**：若 `action_target.day` 存在 → 「前往 Day N」accent-filled button，click → navigate `/trip/:id?day=N`。

**Finding card 結構（v2.31.1 Phase 2 extended）**

```
┌─ severity bar (6px column)
│  ├─ head-row: title + dimension chip（「時間」「移動」「餐飲」「景點」「住宿」）
│  ├─ desc: 具體描述（≤120 字）
│  ├─ suggestion block: 「建議」label + 建議文字（accent-subtle bg、accent-deep text、`--color-accent-text-on-tonal` eyebrow label；既有 `.suggestion .label` call-site 待遷移，見 §Color Approach 遷移清單）
│  └─ actions: 「前往景點」（有 entry_id）優先於「前往 Day N」（只有 day）
└─
```

- **Dimension chip** (`.dimension-chip`)：tertiary bg + muted text + caption2 + 中文 label，緊接 title 旁邊
- **Suggestion block** (`.suggestion`)：accent-subtle bg + accent-deep text + caption2 eyebrow「建議」label，不用 emoji（DESIGN.md 第 10 條無裝飾原則）
- **Navigation hierarchy**：`action_target.entry_id` 帶 → 直接 navigate `/trip/:id/stop/:eid/edit`（更具體）；只有 `day` → navigate `/trip/:id?day=N`

### Trip Notes Page (`tp-notes-*`)

行程筆記全頁（v2.34.x）。Route `/trip/:tripId/notes`。5 section accordion（航班 / 住宿 / 預訂 / 行前須知 / 緊急聯絡）；五類都可由使用者的 Bot 透過公開 MCP 寫入（ADR-0015）。

**入口**：
- TripCardMenu「行程筆記」menu item (PR14)
- EmbeddedActionMenu「行程筆記」menu item (PR14)

**Accordion**：
- Mobile (compact)：default 只 航班 expanded
- Desktop ≥768px：5 個 section 全 expanded
- `matchMedia('(min-width: 768px)')` listener 動態切換
- `<button>` head + `aria-expanded` + `aria-controls` 給 screen reader

**頁面 state**：

| State | UI |
|-------|----|
| loading | 3 row shimmer skeleton (`prefers-reduced-motion` 停 animation) |
| error | `<AlertPanel variant="error">` + actionLabel「重試」(對齊 L549) |
| empty (counts=0) | hero「建立行程筆記」+ 5 dot progress + 航班 is-suggested accent border + 「建議先填 · 可請 Bot 代寫」warn meta；其他空 section meta「空 · 可請 Bot 代寫」 |
| hasData | 5 section accordion + meta count |

**請你的 Bot 處理**：
- section 列表上方 `AskBotPanel`，可複製的指令（「幫我整理『行程名』的行程筆記」）涵蓋五類筆記；檢視成員（viewer）不能寫入，不顯示

**Bot 來源與維護權**：
- Bot 寫入的項目在內容下方標示「由 〈Bot〉 產生於 〈日期〉」（`NoteBotSource`）
- Bot 維護中的行前須知、緊急聯絡另顯示「Bot 維護」chip
- 第一次進入編輯 Bot 來源項目即轉人工維護，之後 Bot 不能修改或刪除
- Bot 來源但已人工維護的行前須知、緊急聯絡在編輯 actions 顯示「交還 Bot 維護」
- 刪除行前須知、緊急聯絡一律走 ConfirmModal（「此操作無法復原」），完成後 toast「已刪除」；不留排除紀錄，沒有「已排除項目」清單或恢復

**Visual specs**：
- Section card: 12px gap + 1px hairline border + secondary bg + `tp-notes-section.is-open` border 改 `line-strong`
- Section icon box: 36×36 + radius-md + `is-accent` variant accent-subtle bg + accent-deep color
- Row hover: bg → `--color-background` + grip handle (1.5×14 SVG) 顯示
- Edit mode: 2px accent box-shadow + 6/8/12 margin + 2-col edit grid
- ConfirmModal delete: 對齊 DESIGN.md「Destructive 必走 ConfirmModal」

**autosave (對齊 v2.33.108 OCC)**：
- field blur → PATCH `/api/trips/:id/notes/{section}/:rowId` with `expectedVersion`
- 成功 silent
- 失敗 → AlertPanel error 持續可見 + 「重試」action
- 409 STALE_ENTRY → refresh + retry

**Stop Type Color exception**：emergency contacts kind icon 用 semantic 色（police/medical 用 destructive red、embassy 用 accent、hotel 用 success green）— 屬「semantic encoding 例外」（同 priority dot 邏輯）。

### Trip Print Document (`tp-print-*`)

Route `/trip/:tripId/print`（`TripPrintPage` + `TripPrintDocument`）。**資料驅動的列印文件**，取代舊 `usePrintMode`（在互動 DOM 掛 `body.print-mode` → 繼承收合）。

Mockup sign-off：`docs/design-sessions/2026-05-30-trip-print-document.html`（Variant A「緊湊表格式」，2026-05-30）。設計文件：office-hours `ray-master-design-20260530-101432.md`。

- **原則**：從 data render，零互動、零收合、全展開、文字優先 + 少量圖示。A4 寬、**多頁**（`break-inside: avoid` 包每日區塊 + 每個 notes 區塊，不是「一頁式」）。
- **顏色**：列印文件本體**純黑白文字**（ink `#1d1813` / muted `#5c5248` / hairline `#cfc7ba`），accent **只**用在 on-screen 工具列（列印/關閉 CTA），不進文件 body。★ rating 用暖金 `#9a7b32`（list meta 既有慣例）。
- **版面**：Header（行程名 `title || name` + 日期區間 + 目的地）；每日一個 compact table（時間 / 行程+★+備選+note / 交通右對齊，有交通說明時另起一行）；行程筆記 5 區塊 2-col grid（航班/住宿/預訂/行前須知/緊急聯絡，icon 用 plane/hotel/check-circle/document/phone）。
- **Empty states**：0 天 → header + 「尚無行程」placeholder；空的 notes 區塊整段省略（不印空標題）；無 segment → 不印交通列。
- **入口**：TripsListPage EmbeddedActionMenu「列印」→ navigate `/trip/:id/print`（`usePrintMode` 舊路徑 PR1 共存，soak 後再拔）。
- **@media print**：隱藏工具列、`@page { size:A4; margin:14mm }`、文件去 shadow/padding。
- **RWD（v2.38.3）**：entry 不是 `<table>` 是 responsive div-grid — `≥640px` = 3 欄（時間/行程/交通），**container query** `@container (max-width:640px)`（依文件自身寬度，非 viewport → 手機產的 PDF 仍 A4 表格）手機**直式堆疊**，notes 2 欄 → 1 欄。Mockup：`docs/design-sessions/2026-05-30-trip-print-rwd.html`。
- **手機 polish（v2.38.5）**：① 列印預覽 chrome 用**固定淺色**（非 dark-mode token）— 深色模式下「關閉」ghost button 不再白底淺字看不到（列印本就白紙，預覽固定淺色，同舊 usePrintMode 做法）。② 手機 entry 內文（備選/備註/交通）`grid-column:1/-1` **全寬往左一欄**，不縮排在時間欄下。③ 行程筆記每筆 = **粗體標題 + 獨立內文**（`.tp-print-note-t` / `.tp-print-note-b`），內文 `white-space:pre-line` 保留原本換行（行前須知「- 」項目逐行斷落，不再黏成一段）。Mockup：`docs/design-sessions/2026-05-30-trip-print-polish.html`。
- **筆記章節化（v2.38.6）**：列印頁 5 區塊筆記改**單欄章節流**（`.tp-print-ngrid` 1 欄）— 每 section = 章節（icon + 標題 + 數量 badge `.tp-print-nh-cnt`「N 項/間/筆」+ `border-bottom` 分隔線），章節內每一筆 `.tp-print-note-item` 用 hairline 分隔（last-child 無線）、標題加粗。長 section（行前須知）一眼看得出層次。Mockup：`docs/design-sessions/2026-05-30-trip-print-notes-chapters.html`。

### Trip Share Page (`tp-share-*`，v2.39.0)

公開、**無登入**的分享檢視。Route `/s/:token`（`TripSharePage`，不呼叫 `useRequireAuth`）。重用 `TripPrintDocument`（`hideHeader`）渲染 server 端區塊過濾後的唯讀行程，外包一層分享 chrome。

Mockup sign-off：`docs/design-sessions/2026-05-30-share-page.html`（Variant B「分享封面」，2026-05-30）。設計文件：office-hours `ray-master-design-20260530-191308.md`。

- **版面（Variant B）**：柔褐 漸層 hero（`.tp-share-hero`）顯 eyebrow「由 {display_name} 分享給你」（無名 → 「有人分享了一份行程給你」）+ 行程名 + 日期/目的地 meta；sticky `.tp-share-actionbar`（列印 / 存 PDF ghost + 全寬「複製到我的行程」accent CTA）。hero 取代文件自身 header（`hideHeader`）。
- **顏色**：chrome 固定淺色（hero 柔褐，doc 白紙），不隨 dark mode 翻轉。CSS 在 `tripPrintStyles.ts` 的 `SHARE_CHROME_CSS`，文件本體重用 `PRINT_CSS`。
- **未公開區塊**：整段消失（不顯鎖）。`@media print` 隱藏 hero + actionbar。
- **入口（owner）**：列印頁工具列 +（v2.39.1）行程一覽卡片 ⋯（`TripCardMenu`）+ 行程頁右上角 ⋯（`EmbeddedActionMenu`）的「分享連結」→ `ShareLinkModal`（`tp-sharemodal-*`）建立連結 → 一次性顯示網址 + 複製 + 關閉分享。已建立連結的網址無法再次顯示（DB 只存 hash），要新網址須建新連結（PR2 加重新產生）。
- **桌機對齊（v2.39.1）**：hero + 操作列 `max-width:794px` 置中對齊文件（手機全寬 no-op），桌機（≥834px）hero 加圓角上緣 + 上邊距讀作一張完整卡片，不再全寬太寬。
- **安全姿態**：見設計 §安全設計 S1-S12（token CSPRNG/hash、default-deny 過濾、統一 404、無 owner PII、IDOR 綁 trip_id、rate-limit、安全 headers）。
- **完整管理面板（v2.40.0 PR2）**：`ShareLinkModal` 升級為面板（`tp-sharemodal-*`）— 建立表單（區塊 pills 逐區塊開關 / 期限 segmented 永久·24時·7天·30天 / 匿名 checkbox）+ 一次性網址 + 使用中連結卡片（瀏覽數 / 區塊 chips / 匿名·已過期 badge / 重新產生·關閉·刪除）。匿名（migration 0077 `anonymous`）→ 公開 hero 顯「有人分享了一份行程給你」。Mockup：`docs/design-sessions/2026-05-30-share-manage-panel.html`。
  - ⚠️ **已知規範違規（2026-07-23，待改）**：這個面板裝了 pills + segmented + checkbox + 日期 + 卡片列表，違反上方「必走全頁（>3 欄位含 select/segment/toggle）」判準。**不追認為核可的 modal 例外** —— 認定為欠債，之後應改成全頁 shell（保留現有 markup/testid），本輪（HIG 落差地圖 P0）只標註不改 code。屬 wayfinder map #1110 的落差清單。
- **訪客一鍵複製（v2.40.0 PR3）**：複製 CTA → 登入者 server 端複製可見內容到自己帳號（`data_source='cloned'`）→ 導向新行程；未登入先導 login。orchestration 共用 `functions/api/trips/_tripWrite.ts`（import + clone 共用，零 drift）。default-deny：只複製已公開區塊（私人筆記永不進複本）。
- **面板 nice-to-haves（v2.41.0 PR-A）**：連結命名（label）/ 連結卡片「編輯」改區塊·期限·名稱·匿名而不換網址（PATCH `update`，僅 active）/ 期限加「自訂」用 `TripDatePicker` / 已關閉連結收合區（保留統計）/ 新連結 banner 加 QR（`lib/shareQr.ts` 本機產生，token 不外送）+ 原生分享（`navigator.share`）。**QR 只在 banner**（既有連結只存 hash、無 URL 可編碼）。Mockup：`docs/design-sessions/2026-05-30-share-manage-panel-v2.html`。
- **連結預覽卡 + hardening（v2.42.0 PR-B/PR-C）**：`functions/s/[token].ts` 鏡射 `functions/trip/[[path]].ts` 注入 per-share og/twitter meta（行程名/日期/目的地，只查公開欄、失敗 fallback shell）。clone 加 per-IP gate；`share-cleanup.yml` 每日清過期連結（`cleanup-expired-shares.sql`，30 天 grace）+ 孤兒 cloned 行程（`cleanup-orphan-cloned-trips.sql`，NOT EXISTS + 1 天 grace）；卡片建立日期改 `parseUtcDate`。

### Trip Export（v2.37.0 PR2）

行程 ⋯ → 下載格式 **只剩 PDF + JSON**（CSV / Markdown v2.37.0 移除，不再使用）。

- **PDF**：`renderTripPrintPdf`（component 層）把 `TripPrintDocument` render 進離屏附著容器（`position:absolute;left:-9999px;width:794px`）+ 注入 `PRINT_CSS`（`lib/tripPrintStyles.ts`）→ html2pdf。不再吃 `#tripContent`（舊版繼承收合）。`flushSync` 同步 commit 後才 snapshot。
- **JSON**：`lib/tripExport.ts` `downloadTripJson` → round-trip schema `{ schemaVersion:1, meta, days(每個 entry 加 entryPosition), notes(5 區塊), segments(positional fromEntryIdx/toEntryIdx) }`。**取代**舊 `{ meta, days, docs }`（breaking）。segments 用位置序號（entry id 是 auto-increment，匯入會 remap）。供 PR3 匯入消費。
- **分層**：`lib`（tripExport / tripPrintStyles）是 leaf，不 import component；PDF render 因需 component 放 component 層；`TripPage.handleDownloadFormat` 分派 json→lib / pdf→component。

### Trip Import（v2.38.0 PR3）

`POST /api/trips/import` + 行程列表 TitleBar「…」選單的「匯入行程 JSON」（`TripsMoreMenu`，#1892）。讀 JSON 檔 → 建**新行程**（永不覆寫；owner = 當前 user；`data_source='imported'`）。

- **安全邊界**（`functions/api/trips/_import.ts`，純函式）：body 是 untrusted JSON → 實際大小上限 512KB（讀 text 非信 Content-Length）→ `schemaVersion` gate → 拒 `__proto__`/`constructor`/`prototype`（含 non-enumerable + symbol key）→ 每陣列上限 + **總數上限**（entries ≤ 1000、pois ≤ 3000，防 D1 batch 爆量）→ 每個 CHECK enum（poi type / segment mode/source / reservation kind / emergency kind）coerce → POI sort_order 重編 1..N（防 UNIQUE 違反）→ segment (from,to) 去重 → 全程 allowlist 讀欄位（絕不 spread）。
- **D1 orchestration**（`import.ts`）：D1 無 transaction + batch ~100 statement 上限 → **chunked sequential batch（≤50）** with `INSERT…RETURNING id`，逐 chunk track 新 id；任一步失敗 → connect-root rollback（按 trip_id + tracked entry/poi id 連根刪）。每人行程數上限 1000。
- **POI 模型**：匯入一律**新建 pois**（不 find-or-create，天然「不碰既有 catalog」）；trip-specific override（reservation/note/description）寫 `trip_entry_pois`。segments 用 positional idx remap 回新 entry id。
- **Round-trip**：PR2 匯出的 JSON 可原檔匯回成等價新行程。

## Desktop CRUD Interaction (macOS HIG)

> **本段是唯一規範（SoT），不是現況描述。** 一次性現況盤點已由 PR #1184 完成並發布；那類快照會隨實作過時，所以不保留為第二份規範。**待對齊項不代表規範可以打折**：讀到「code 這樣寫」時請以本段為準（code 不符 SoT ＝ bug）。
>
> 規範來源：Apple macOS HIG（owner 2026-07-25 要求把已研究的 iOS CRUD 互動整理成 macOS 對應版）。Owner 後續決策由 PR #1188 收斂；可測行為由現行程式與測試守住。
>
> **這段規範與下方 §Modal Dialogs 的 Surface 對應表、§Error & Status Messaging 的 Toast 原則有交集，三處已對齊**（見各處的交叉註記）。政策在這裡，機制在 §Modal Dialogs。

### 動詞語意（New / Add / Remove / Delete）

四個動詞不可混用 —— 使用者是靠動詞判斷「這個動作會不會毀掉東西」：

| 動詞 | 語意 | 用在哪 |
|---|---|---|
| **新增**（New） | 建立**新資料** | 新行程、新筆記 |
| **加入**（Add） | 把**既有**景點放進行程 | 從收藏／搜尋加進某一天 |
| **移除**（Remove） | 解除關聯，**可復原、不銷毀底層資料** | 解除收藏、從備選清單拿掉 |
| **刪除**（Delete） | **真正銷毀資料** | 刪整趟行程、刪景點、刪筆記 |

**收藏／備選的動作 MUST 用「移除」而非「刪除」** —— 它只解除關聯，底層 POI 仍在（universal pool，見 §V2 Owner Cutover）。寫「刪除」會讓使用者以為資料被毀，於是不敢用。

### 可復原 → 直接執行 + undo；不可逆 → Alert

| 性質 | 做法 | MUST NOT |
|---|---|---|
| 單筆、**可復原** | **直接執行**，底部出「已移除・復原」toast（對齊 macOS `⌘Z` 語意） | MUST NOT 跳 Alert 二次確認 |
| 不常發生、**不可逆**（如刪整趟行程） | **Alert 二次確認** | — |

為什麼可復原的不給確認框：確認框對「反正能復原」的動作是純摩擦，使用者學會無腦按確認之後，它在真正危險的地方也失去效力。**把注意力預算留給不可逆的操作。**

> ⚖️ **收藏（含備選）不適用「可復原」這一列 —— 它走不可逆那一列，跳確認、不提供 undo。**（owner 2026-07-26 定案，維持 W12）
>
> 背景：`macos-hig-crud-spec`（2026-07-18 提案）原本把「移除收藏」列為可復原、要求 undo；但 **W12 刪除政策在 2026-07-24 已 ship**（v2.57.21 / PR #1123）裁定「收藏取消同確認、無 undo、不提供 restore」，並在同一個 commit 刪除 `poi-favorites/[id]/restore.ts` 與 `UNDO_EXPIRED`，驗收條件是「無 restore 路徑殘留」。**提案早 6 天 → 是 W12 推翻提案**（後端規格 `docs/backend-tasks/2026-07-18-poi-favorites-undo-restore-api.md` 首行的 SUPERSEDED banner 早已這樣記載）。
>
> 所以本列目前**沒有任何 call-site**，是為將來真正可復原的操作預留的規範。要新增此類操作前先確認它真的可復原，別把「看起來不危險」當成可復原。
>
> ⚠️ **後端仍有 soft-delete（`deleted_at` tombstone、migration `0087`）**，但那是給「重新收藏時 dedupe／保留原 id」用的內部機制，**不是使用者可見的 restore**。看到 tombstone 不要推論成「已經支援復原」。
>
> ⚠️ **動詞條款不受本裁決影響**：上面「收藏 MUST 用『移除』而非『刪除』」與 undo 無關 —— 它講的是「不銷毀底層資料」，跟「事後能不能反悔」是兩件事，兩者並存不矛盾。
>
> **已對齊（v2.57.70 / #1187）**：收藏頁的批次動作鈕、三則 toast、確認框標題與確認鈕全部改「移除」，確認框本身**保留**（W12 維持）。確認框訊息也補上語意說明 ——「景點本身不會被刪除，之後仍可從搜尋或探索再次收藏；但這次移除無法復原」。備選的移除鈕 `aria-label` 原本寫「刪除」、與它自己的確認框「移除備選」不一致，一併對齊。
>
> **不改的**：「刪除整個停留點」是**真的**銷毀 `trip_entries` row，動詞正確；testid `favorites-delete-selected` 刻意不改名（unit + e2e 都在用，改名要 grep 全庫）。守衛在 `tests/unit/favorites-remove-verb.test.ts`（7 個 mutation 逐一驗過會轉紅，含「確認框被拿掉」與「刪除停留點被誤改成移除」兩個反向情境）。

Alert（不可逆）MUST 具備三件事：

1. **可獨立理解的標題，含對象名稱** —— 「刪除『京都五日行』？」，不是「確定刪除行程？」（後者要讀 message 才知道刪哪一趟）
2. **說明將永久刪除哪些資料** —— 「行程、景點、筆記與共編資料將永久刪除」
3. **以動詞命名的按鈕** —— 「刪除行程」

### 破壞性按鈕樣式與 Alert 按鈕排列

- 破壞性按鈕 MUST 用系統紅色（`--color-priority-high-dot`），**MUST NOT 套品牌柔褐**（柔褐是品牌／active／CTA，見 §Color）
- 破壞性按鈕 **MUST NOT 設為主要／預設按鈕**
- Alert 按鈕置於**右下角橫排**，預設按鈕在**最右**
- **預設按鈕 MUST 只執行安全動作** —— 所以高誤觸風險時 **Cancel SHALL 為預設按鈕**，讓 Enter 落在安全的那一邊
- 按鈕文字 MUST 用**描述結果的動詞**（「刪除行程」），MUST NOT 用「確定／是／否」—— 那些字脫離語境，使用者按下去不知道自己同意了什麼

### 動作入口用 macOS 載體，不是 iOS 手勢

| 動作 | 桌機入口 |
|---|---|
| 新增 | toolbar 標準 `＋` / 標題列按鈕（可綁 `⌘N`） |
| 單筆動作 | **hover 顯示的列尾按鈕** + **右鍵 contextual menu**（+ `Delete` 鍵） |
| undo | `⌘Z` / 底部 toast |
| 批次 | `⌘`／`⇧` 多選 + toolbar／選單刪除（僅永久刪除才再 Alert 確認） |

**行程清單常駐搜尋欄（#1712，原型 #1705 變體 A）**：viewport ≥720px 時搜尋欄常駐在 `.tp-trips-toolbar` 最左（彈性寬 220–360，分類 tab 靠右），placeholder「搜尋行程名稱或地區」，輸入時右側顯示筆數、未輸入時顯示 `⌥⌘F` 提示（`(hover: none), (pointer: coarse)` 觸控裝置隱藏）；<720px 維持 44px 放大鏡、點了才展開。`⌥⌘F` 直接聚焦常駐 input（`shortcutAttrs('search')`）。

**全域快捷鍵（#1697，`src/lib/globalShortcuts.ts`）**：聚焦搜尋 `⌥⌘F`、新增 `⌥⇧N`，一律帶修飾鍵避開瀏覽器保留鍵（`⌘N` 等）。頁面把目標元素標 `shortcutAttrs(action)`（`data-shortcut` + `aria-keyshortcuts`），沒標的頁面按了不做事；tooltip 用 `shortcutTitle` 寫「說明（快捷鍵）」。上表的 `⌘N` 與 `⌘Z` 不採用：`⌘N` 被瀏覽器保留，產品沒有 Undo。

桌機 **MUST NOT** 使用 FAB（Material 浮動鈕）或 hamburger 選單，**MUST NOT** 依賴 iOS 滑動刪除手勢。

> **FAB 條款的範圍限定在「CRUD 動作入口」。** 地圖頁右下的浮動控制（重新定位／定位我，`MapFabs`）不是 CRUD 入口，不受此條約束 —— 它們是地圖檢視控制，macOS 的地圖類 App 也把這類控制浮在圖面上。看到 `tp-map-fab` 不要當成違規。

## Modal Dialogs

### Principle

**禁止使用 native browser dialog**（`window.confirm` / `window.alert` / `window.prompt`）—
無法 style、無法 a11y trap focus、阻塞主執行緒、Mac/Windows 視覺差異大、看起來「不像我們的 app」。所有互動式對話必須走 styled modal 或 Toast。

### 統一行為引擎（`useSheetBehavior`，rev2 HIG 收斂）

所有 modal / sheet / 操作面板的**行為層走單一引擎** `src/hooks/useSheetBehavior.ts`，各元件只保留自己的 markup + scoped styles + testid（視覺不變）。引擎提供：

- **body scroll-lock**（`modal` 預設 true）。**ref-count**（`useBodyScrollLock` module-level 計數）→ 巢狀 sheet 共用一把鎖，內層不覆寫外層捲動位置。引擎**支援** `modal:false`（`useSheetBehavior` 有此參數，語意為「非模態表面、不鎖 body」，見 hook 內註解）。
  - ✅ **定案：桌機操作面板（`OperationShell`）不接引擎，維持自有實作**（owner 2026-07-26，#1166；此前掛在 map #1110 當未決落差）。它只 import `isAnySheetOpen` 供 Escape 判斷，Escape 與焦點都是自己管的。三條理由都可查證：
    1. **零增量** —— 引擎在 `modal:false` 下唯一提供的是「不鎖 body」，而桌機 body 本來就不是 scroller（`.app-shell` 100dvh、三欄各自 overflow）。接了不會多出任何使用者摸得到的行為。
    2. **會掉守衛** —— `OperationShell` 的 Escape 另有兩道引擎沒有的 guard：**焦點在 `INPUT`／`TEXTAREA`／`SELECT` 時跳過**、**`:popover-open` 時跳過**。面板裝的是多欄位表單，掉了第一道等於「在輸入框按 Esc 直接關掉整個面板」＝近似靜默丟資料。要保住就得往引擎加 option，而那會動到 8 個 modal 共用的路徑 —— 為零增量付這個變更面不划算。
    3. **focus trap 對非模態表面是錯的** —— 引擎的 `handlePanelKeyDown` 把 Tab 關在 panel 內；非模態操作面板必須讓 Tab 走得出去到中欄（APG）。現況 panel 不掛 Tab handler、Tab 自由，是對的。
  - 因此 **`useSheetBehavior` 的 `modal` option 屬「保留能力、目前零消費者」**（全 src 無 `modal: false` 呼叫；2026-07-18 收斂計畫裡本來要承載它的 `FormPanel` wrapper 從未被建）。留著不是遺留待辦，是刻意保留的擴充點 —— 不要因為「沒人用」就把它清掉。現行行為由 `tests/unit/operation-shell.test.tsx` 的三條守衛鎖住。
- **Escape**：`isComposing` 略過（IME）、`isTopSheet` gate（巢狀只關最上層）、`canDismiss:false` 鎖（busy 送出中，如 AiConsent）。listener 在 `document`。
- **focus**：`initialFocusRef` 指定開啟焦點（**破壞性 ConfirmModal 預設焦點在安全／取消鈕、非確認鈕** —— W12 刪除政策／HIG「破壞性動作預設聚焦安全選項」）、focus-trap（Tab）、focus-restore。
- 已收斂：ConfirmModal（16 consumer 零改）/ InputModal / ConflictModal / AiConsentSheet / EditTrip 平移日期 modal / **AccountSheet**（v2.57.70）/ **DeveloperApp secret reveal**（v2.57.70，帶 `canDismiss:false`）。**例外**：anchored menu/popover（不同 pattern，見下條）。

**規則：`aria-modal="true"` ⇔ 必須接引擎（#1150 story 6，v2.57.70 立）**

`aria-modal="true"` 是對輔助技術的**承諾** —— 這層外面的內容是 inert 的。**瀏覽器不會替你實現它**：沒有 Tab 攔截，鍵盤使用者一路 Tab 就會走到被遮住的內容上，而螢幕閱讀器已經照這個屬性把那些藏起來了。**宣告了卻沒做，比不宣告更糟。**

所以這是雙向的：

| 表面 | `aria-modal` | 引擎 |
|---|---|---|
| 真模態（有 backdrop、外面不可互動） | ✅ 宣告 | ✅ 必接（含把 `handlePanelKeyDown` 掛上 `onKeyDown`） |
| 非模態（錨定 popover、桌機操作面板） | ❌ **不要宣告** | ❌ 不接（focus trap 對非模態是錯的，見上方 #1166 第 3 點） |

v2.57.70 依此修了三處：`AccountSheet`（宣告了但只有一個 window Escape 監聽、沒有 trap）、`DeveloperAppNewPage` 的 secret modal（同上；`canDismiss:false` 因為 secret 是一次性、誤按 Escape 就永久丟失）、`TimelineRail` 的時間 popover（**移除** `aria-modal` —— 它沒有 backdrop、底下時間軸完全可見可互動、點外面會關閉存檔，那個宣告是假的）。

守衛：`tests/unit/aria-modal-focus-trap.test.ts`（結構性條件，5 個 mutation 驗過）＋ `tests/e2e/a11y-axe.spec.js` 的「帳號 sheet 的焦點真的關在裡面」（真瀏覽器逐次 Tab，jsdom 做不到 —— 它不做 sequential focus navigation，寫在 unit 會恆綠）。

**固定高度 sheet 不放 resize grabber**（AiConsent 已移除裝飾 grip）；可 resize 才放（兩段 detent 的 sheet；原 InfoSheet 已於 #1584 移除）。
巢狀 modal 疊放靠 portal DOM 順序，不用 z-index layer。

### Modal vs Full Page Decision

**Modal 限定情境**
- Confirm: destructive action 二次確認 (`<ConfirmModal>`)
- Input: 單行輸入 (`<InputModal>`)
- Popover / Menu: 浮層選單 (kebab, anchored picker)
- Critical attention: 一次性 client-side state (e.g. OAuth secret reveal, server response 不可重取)

> **例外（ADR-0021，#1908）**：編輯、移動、複製停留點雖然超過三個欄位，手機用底部視窗、iPad 與桌機用右欄，網址維持不變。

**必走全頁 (form 全頁 + TitleBar shell) 情境**
- 多欄位 form (>3 fields, 含 select / segment / toggle / textarea)
- Sortable list / drag-to-reorder
- Inline search dropdown (POI search, autocomplete)
- 巢狀 form section
- Loading + 主內容並存雙態介面
- 多步驟的 day picker 流程（多個選擇 + confirm 串接）
  - **例外**：時間軸列上的 inline 起訖時間編輯（`.tp-rail-time-chip` → portal popup，抵達／離開兩欄 + 完成）**不在此限** —— 它是就地微編輯、非多步驟流程，且已有完整 a11y 配套（見上「起訖時間 chip」段）。〔原本這條寫「time slot select（即使 popover-shaped）必走全頁」，與已上線的 time chip 直接衝突；2026-07-23 owner 裁定規則寫過頭、收窄為「多步驟 day picker 流程」〕

**Chooser 流程 (selection → 立即 navigate)**
- 用 anchored popover (跟 region pill / category subtab 同 pattern)
- 不走全頁 (page mode 打斷 selection-then-action flow)
- 不走 modal-style backdrop

**判斷準則**
- User 可能想用 browser back 鍵取消 → 全頁
- 想 deep-link 給隊友看「我在這個畫面」 → 全頁
- Selection 後立即 navigate → popover
- 需要用戶顯式 OK / Cancel 的瞬間阻斷 → modal

**禁止**
- Native browser dialog (`window.confirm` / `window.alert` / `window.prompt`)
- 自製 modal backdrop (一律用 `<ConfirmModal>` / `<InputModal>`)

### Allowed Modal Components

| Component | 用途 |
|---|---|
| `<ConfirmModal>` | Destructive 確認 (刪除 / 撤銷 / 登出) |
| `<InputModal>` | 單行 input |
| `<ConflictModal>` | Sync 衝突決策 |
| `<TripCardMenu>` | Kebab popover menu |

> **v2.55.78 移除 `<StopLightbox>`（⛶ 放大檢視）**：它是唯讀明細，不屬上方「Modal 限定情境」
> 四款任何一款 —— 當初能存在是因為它是**圖片燈箱**（Modal 的慣例情境）。但 POI 從來沒有照片
> 資料（見 Material & Effects → Photos），拆掉照片面板後它只剩「背後那一列的真子集」：唯一入口
> 是 `.tp-rail-detail` 展開後才出現的 ⛶ 鈕，而該展開列已全文顯示說明/備註（無 line-clamp），
> 還多給細類 label、星等/價位/營業時間、備選景點與編輯 affordance。刪除而非放寬 SoT。

### Surface 對應表

| Situation | Surface | Component |
|-----------|---------|-----------|
| **不可逆**破壞性確認（刪整趟行程 / 撤銷 / 登出全部裝置 / 移除共編） | ConfirmModal (`role="alertdialog"`) | `<ConfirmModal>` |
| **單筆可復原**的移除／刪除 | **不用 Modal** —— 直接執行 + undo toast | `showToast()` 帶動作按鈕 |
| 單行 input prompt（輸入地區名 / 自訂值 / 備註） | InputModal (`role="dialog"`) | `<InputModal>` |
| 環境狀態 / 低風險通知（離線 / 複製成功 / 不支援的功能 / 操作失敗可重試） | Toast | `showToast()` / `showErrorToast()` |

當你在猶豫時：**需要 user 顯式決定 → Modal；passive 通知 → Toast**。

> ⚠ **第二列是規範新增的分軌，判準見 §Desktop CRUD Interaction「可復原 → 直接執行 + undo；不可逆 → Alert」。** 要判斷落哪一軌，問的是「底層資料有沒有被銷毀」，不是「動作看起來危不危險」。
>
> ⚖️ **這一列目前零 call-site**：唯一的候選（收藏移除）已由 owner 2026-07-26 定案走**第一列**（維持 W12：跳確認、無 undo）。詳見 §Desktop CRUD Interaction 該處。新增此類操作前先確認它真的可復原。

### ConfirmModal

`src/components/shared/ConfirmModal.tsx`

- Role: `alertdialog`（語意上要求 user 注意）
- Title `<h2>` + message `<p>` + 兩個 button：取消 ghost / 確認 destructive 實心
- **取消（安全）button 自動 focus，不是 confirm button** —— keyboard user 按 Enter 落在安全的那一邊。
  ⚠ 本行原本寫「Confirm button 自動 focus（keyboard user 直接 Enter）」，那是 2026-07-25 前的舊行為，
  已由 #1150 的 P1-1 修正（`initialFocusRef` 指向 cancel 鈕），且與 §Desktop CRUD Interaction
  「預設按鈕 MUST 只執行安全動作」相反 —— 文件停在修正前、方向還是錯的，一併更正。
- Escape / backdrop click / cancel button 都關閉
- `busy` prop：confirm button 顯示「處理中…」+ disabled，避免 double-submit
- Destructive button 顏色 = `--color-priority-high-dot`（不用 柔褐 accent）

### InputModal

`src/components/shared/InputModal.tsx`

- Role: `dialog`（不是 alertdialog，純收 input 不阻斷）
- Title + optional message + 單行 `<input>` + 兩個 button
- Input 自動 focus + 全選 default value（user 直接覆蓋輸入）
- Enter 提交 / Escape 取消 / backdrop dismiss
- 空字串自動 disable 確認 button，除非 `allowEmpty`
- Confirm button 用 `--color-accent`（非 destructive，不用紅）

### Visual Spec（兩者共用）

| Property | Value |
|---|---|
| Backdrop | `rgba(20, 14, 9, 0.42)` + portal to `document.body` |
| Modal width | `min(420px, 100%)` |
| Border radius | `--radius-xl` |
| Shadow | `--shadow-lg` |
| Backdrop animation | 150ms fade-in |
| Modal animation | 200ms slide-up + scale (98% → 100%) |
| Button radius | `--radius-full` (pill) |
| Button min-height | 44 CSS px（本專案目標；見「Web 設計驗收與來源」） |
| Cancel button bg | `--color-secondary` + 1px `--color-border` |
| Cancel hover | `--color-hover` |
| Confirm focus ring | `2px outline` + `2px offset` —— ✅ 這是 §Focus Indicator 拍板的寫法 |

### Examples (現役)

- TripsListPage card kebab「刪除」 → ConfirmModal
- PoiFavoritesPage 收藏批次「刪除」 → ConfirmModal（DUC1: delete-only batch flow，user accept；不支援 batch add-to-trip）
- ExplorePage region pill「+ 自訂地區…」 → InputModal
- AddPoiFavoriteToTripPage 同 day 同時段衝突 → ConflictModal（new component, v2.21.0）
- SessionsPage「登出其他全部裝置」 → ConfirmModal
- CollabPanel 移除成員 / 撤銷邀請 → ConfirmModal
- TimelineRail 刪除景點 → ConfirmModal

### Toast

詳見 [Error & Status Messaging](#error--status-messaging) — Toast 規範統一管在那。

## Error & Status Messaging

### Principle

Toast 只用於環境狀態與低風險通知，例如離線、恢復連線、複製成功。其他**錯誤**必須使用更明顯、持續可見、可操作的 surface，避免使用者漏看儲存、登入、資料載入等重要問題。

> ⚠ **2026-07-25 補一個 Toast 的第二角色：可復原操作的 undo。** 上面那條「只用於低風險通知」原本是為了擋「把錯誤塞進會自己消失的 toast」，它**不禁止**「操作成功 + 提供復原」這種用法 —— macOS HIG 對可復原刪除明文要求走底部 undo（見 §Desktop CRUD Interaction）。兩者的界線是：
>
> - **錯誤**（使用者需要修的問題）→ 不進 toast，走上表的 banner / dialog / page state
> - **成功但可反悔**（移除收藏、刪景點）→ **進 toast，且必須帶動作按鈕**
>
> 沒有動作按鈕的「已移除」toast 不算滿足規範 —— 那只是通知，沒有給回頭路。

### Surfaces

| Situation | Surface | Behavior |
|-----------|---------|----------|
| 欄位格式錯 | `FieldError` + optional form summary | 顯示在欄位下方；送出後表單頂部可列出 summary |
| 表單送出失敗 | `FormErrorBanner` | 表單頂部 persistent banner，不自動消失 |
| 儲存失敗 | Section-level persistent alert | 放在受影響區塊上方，保留使用者輸入並提供 retry |
| 刪除 / 邀請 / 登入等重要操作失敗 | Dialog 或 compact bottom sheet | 明確阻斷，提供修復 action |
| 頁面資料載入失敗 | `PageErrorState` | 占用內容區，提供 retry / back action |
| 地圖資料失敗 | Map floating error panel | 浮在地圖上方，不被 bottom nav 擋住 |
| 登入過期 / 權限不足 | Global banner under titlebar | persistent，必要時阻擋操作並引導重新登入 |
| 離線 / 恢復連線 | Toast | Desktop 右上 titlebar 下方；compact 底部且高於 bottom nav |
| React runtime crash | Error boundary fallback | 頁面或局部 fallback，提供重新整理與回報入口 |

### Visual Style

- Error surfaces 使用 semantic error，不使用 柔褐。柔褐保留給品牌、active state、CTA。
- `error`（`--color-destructive`）: `#C13515`；**`--color-destructive-bg` 是不透明的 `#FDECEC`**（深色同樣是不透明的 `#402926`；#1587 起 `ServerStatusBanner` 的文字對比以這兩組不透明色驗證，淺色 4.85:1、深色 4.78:1）；border 可用 `rgba(193, 53, 21, 0.24)`。
- Warning 使用 `#F48C06`；info 使用 `#007AFF`（iOS systemBlue）；success 使用 `#06A77D`。

> ⚠️ **2026-07-26 更正兩處**：(a) `error-bg` 原寫成半透明 `rgba(193, 53, 21, 0.08)`，實際是**不透明**的 `#FDECEC` —— 這個差別是有意義的，§語意色的角色分離正是拿它當「不透明底所以對比可預測」的對照組（全站 51 處 destructive 當文字都沒有對比問題，而半透明的 success/warning 有）。(b) warning / info 沿用了已作廢的 `#C88500` / `#3B7EA1`。
- Persistent alert panel：8px radius、1px hairline border、左側 4px 狀態色條、icon / title / message / action。
- 不用大面積實心紅底；錯誤要明顯，但不要破壞 柔褐 editorial 風格。
- Mobile action 可換行到下一列，避免按鈕擠壓文字。

### Copy Rules

錯誤文案必須回答三件事：

1. 發生什麼事。
2. 使用者現在可以怎麼做。
3. 系統是否保留資料。

範例：

- `行程沒有儲存成功。你的內容還在，可以再試一次。`
- `登入已過期。請重新登入後繼續編輯。`
- `地圖資料載入失敗。行程內容仍可瀏覽，請稍後重試地圖。`

避免空泛文案，例如 `發生錯誤`、`Something went wrong`、`請稍後再試` 單獨出現。

### Components

- `FieldError`
- `FormErrorBanner`
- `PersistentAlert`
- `GlobalStatusBanner`
- `PageErrorState`
- `MapErrorPanel`
- `StatusToast`
- `ErrorBoundaryFallback`

## Icons
- **Approach:** Inline SVG 元件系統（`src/components/shared/Icon.tsx`）
- **Size:** 跟隨 font-size（`width: 1em; height: 1em`）
- **Style:** Line stroke 1.5-1.75px，不用填充
- **Color:** 繼承 `currentColor`

## Focus Indicator（2026-07-26 依 HIG 拍板）

### 規則（新程式碼照這個寫）

| 項目 | 規定 | 依據 |
|---|---|---|
| **機制** | `outline: 2px solid var(--color-focus-ring); outline-offset: 2px`（**offset 必須為正** —— 見下方負值失效模式） | 本專案的 Web/CSS 實作選擇；CSS outline 仍是作者定義的樣式，不等同 Apple 原生系統焦點效果。驗 WCAG 2.4.7、2.4.11 與適用對比要求 |
| **禁止** | `outline: none` 後沒有等效且可見的焦點指示 | WCAG 2.4.7；本專案避免以單一 `box-shadow` 取代現行 outline，因其已在下列背景案例失效。這是實測與 owner 選擇，不是 Apple 對 CSS 的禁令 |
| **顏色** | `--color-focus-ring`（已落地，值見下方表），**不是** `--color-accent` | 本專案 token 角色分離；Apple macOS 色彩語意提供設計參考，Web token 不會自動跟隨 macOS 系統設定 |
| **幾何** | `2px` / `offset 2px` | ⚠️ **專案選擇，不是 HIG 規定** —— 整份 HIG `focus-and-selection` 對 thickness／offset／色值完全沉默。要改數值不必找 HIG 依據，但要一起改 |
| **對比** | 焦點指示器對相鄰色 ≥ `3:1` | **WCAG 1.4.11 Non-text Contrast（AA）**。`outline-offset` 天生留間隙、露出的是**父層底色**，所以只要驗父層一種底色即可 |
| **清單／集合** | 用 highlight（選取態底色），不要 ring | **HIG**：「use a focus ring for a text or search field, but **use a highlight in a list or collection**」。`.tp-map-day-tab`、entry card 屬於 collection |

### 為什麼是這個結論，不是另一套

被否決的是 `outline: none` + `box-shadow: var(--shadow-ring)`。兩個獨立理由：

1. **既有 owner 選擇**是保留明顯的焦點框；把 Apple 原生焦點建議直接當作 Web `box-shadow` 禁令並不準確。
2. **實測也不合格**：`box-shadow: 0 0 0 2px` 貼著 border box、沒有間隙，所以相鄰色是**元件自己的填色**、每個 surface 都不一樣。疊 `--color-accent-fill` 量到**淺色 1.46:1、深色 1.00:1**，違反 WCAG 1.4.11。深色是 1.00 因為 `--color-accent` 與 `--color-accent-fill` **是同一個 hex `#D0A576`** —— 焦點框字面上不存在。

第 2 點還有一個結構性後果：貼邊寫法要對**每一種填色**逐個調校，加一個新按鈕色就多一個要驗的組合；`outline-offset` 只要驗父層底色。這是「不需逐個 surface 調校」的意思。

### 遷移狀態：已完成（v2.57.68 / #1182）

全庫 `focus` selector 內原本寫 `outline: none` 的共 38 條。**它們不是同一種東西** —— 曾經兩次把整批當成同一類分錯，最後逐條看過的結果是：

| 類別 | 條數 | 處置 |
|---|---|---|
| **A** `+ box-shadow: var(--shadow-ring)` | 20（`--shadow-ring` 全庫 21 用量） | ✅ **已全數遷到 `outline` 機制**，`--shadow-ring` token 已刪除 |
| **C** 表單輸入 `+ border-color` + `accent-subtle` 光暈 | 8 | ✅ **不是債** —— 全部落在真的 `input` / `textarea` / `select` 上，正是上方規則表列的表單輸入例外 |
| **C′** 表單輸入，只有 `border-color` | 2 | ✅ 同上（`.tp-titlebar-trip-search` 是 `<input>`、`.tp-travel-detail input`） |
| **highlight**（背景色標示） | 3 | ✅ **不是債，是 HIG 正解** —— 兩個 typeahead item + `.tp-rail-menu-item`，就是「清單／集合用 highlight」 |
| 刻意抑制 | 3 | ✅ 程式化聚焦的容器（`AppShell` 的 `[tabindex="-1"]`、彈出層 panel）與滑鼠焦點（`:focus:not(:focus-visible)`） |
| 表單例外 | 1 | ✅ `.tp-rail-note-input` —— 只在編輯態掛載、恆有 accent 框 + 光暈 |

**真正遷移的是 A 的 20 條**；C／C′ 一開始被誤記成債，實際上它們符合規則表的表單例外。慣例 B 的 38 條同步收斂成單一顏色 `--color-focus-ring`，6 條負 `outline-offset` 全部取正。

### 為什麼一定要雙帶（有算過，不是偏好）

**沒有任何一個顏色能同時對頁面底色與 accent 實心底都達到 3:1。** 實測最好的候選：淺色 `#6B4826` 對底色 7.89 但對 `--color-accent-fill` 只有 1.48；深色 `#EFE3D0` 對底色 13.42 但對 fill 只有 1.88。**所以「換個顏色就好」在數學上不存在** —— 內帶（`box-shadow: 0 0 0 2px var(--color-background)`）把 offset 間隙填成頁面底色，外環才有一個固定、可預測的相鄰色。

### 標準引用更正（2026-07-26）

- 有拘束力的是 **WCAG 1.4.11 Non-text Contrast（AA）**。
- **不是 2.4.11** —— 2.4.11 是 "Focus Not Obscured (Minimum)"，與對比無關。
- 「Focus Appearance」是 **2.4.13，Level AAA**，不是 AA 的硬需求。#1182 的 issue 引用過錯誤編號，寫進文件前已更正。

### 目前的 token 值

| | 一般階 | 對頁面底色 | `prefers-contrast: more` | 加強後 |
|---|---|---|---|---|
| 淺色 | `#8A6038` | 5.35:1 | `#3D2610` | 13.73:1 |
| 深色 | `#E5C39F` | 10.24:1 | `#FFE8C8` | 14.28:1 |

深色刻意**不用** `--color-accent`（`#D0A576`）—— 它與 `--color-accent-fill` 同值，焦點框疊在實心鈕上會是 1.00:1。

## Accessibility
- **Touch target:** mobile 主操作以 44×44 CSS px 為本專案目標；Web AA 的 24×24 CSS px 與例外、Apple native 預設／最小 pt 值見「Web 設計驗收與來源」。
  - 既有 drag handle（如 `.ocean-rail-grip`）若 hit area 為 24×24 CSS px，須逐項驗 WCAG 2.5.8 與鍵盤焦點；它不是對 44px 專案目標的通用豁免。
- **Color contrast:** Web 以 WCAG 2.2 1.4.3/1.4.11 為驗收；一般文字 4.5:1、符合 large-scale 定義的大字 3:1，必要的非文字 UI／圖形 3:1。**11px bold 不因粗體自動降到 3:1**。持續驗證 muted text（light `#6F5A47` / dark `#A1A1A6`）；`5.0` 是內部安全邊際，不是合規門檻。**深色第三欄 sheet（`.app-shell-sheet`，底 = tertiary）內局部提亮**：muted → `#ABABB0`（對 tertiary 4.95）、destructive → `#FF806A`（4.63）；提高對比時 destructive 取加強階 `#FFB9AB`。定義在 `css/tokens.css` 的 `body.dark .app-shell-sheet`（#1423）。分享／列印頁寫死淺色，hero 漸層 `#8A6038 → #7A5430`（白字 5.51／7.0）、星等金 `#85691F`（對白紙 5.2）。
- **Focus:** 所有互動元素 SHALL 有可見的鍵盤焦點指示。**拿掉 `outline` 就一定要補等效的替代指示** —— 不能只拿掉卻不補（那會讓純鍵盤使用者無法定位）。例外：表單輸入（`input`/`textarea`/`select`）以文字游標 + `border-color` 變化當焦點指示。〔本條的「不得無指示」意圖遷自已歸檔的 `css-hig-discipline` spec；曾於 `8ead450b` 被整段移除只留 `outline: none`，判定為誤刪、已補回〕
  > ⚠️ **2026-07-26 更正**：本條原本把**機制**寫死成「SHALL 同時宣告 `box-shadow: var(--shadow-ring)`」。**意圖對、機制不該寫死** —— 那個寫法正是同檔 §Focus Indicator 判定為缺陷的「慣例 A」（疊 `--color-accent-fill` 實測淺色 1.46:1、深色 1.00:1）。Web 的作者自訂 outline 與 box-shadow 都不是 Apple 原生系統效果；按 WCAG 可見性、遮擋和適用對比驗證。**用哪個機制見 §Focus Indicator**，本條只管「不得無指示」。
- **Increased contrast（HIG 對自訂色的明文要求）**：`@media (prefers-contrast: more)` SHALL 為自訂色提供更高對比的變體。HIG Color：「If you define a custom color, make sure to supply light and dark variants, **and an increased contrast option for each variant**」。
  > ⚠️ **現況落差（2026-07-26 盤點）**：`css/tokens.css` 的 `prefers-contrast: more` 區塊**只處理玻璃模糊與 tabbar tint，一顆語意色、一個焦點色都沒碰**。而本 repo 的 `--color-success` / `--color-warning` **都是自訂色**（Apple 系統色是 `#34C759` / `#FF8D28`），正落在這條要求的範圍內。追蹤於 #1176。
- **Motion:** 尊重 `prefers-reduced-motion`（骨架屏動畫、過渡效果）
- **Screen reader:** 語意化 HTML + ARIA landmarks + `role="tab"` 在 day chips

## V2 Owner Cutover & poi_favorites Universal Pool（migration 0046+0047+0050）

> **Naming history**（hard cutover，no aliases）：
>
> - **v2.55.45** (migration 0083)：交通方式細分 `trip_segments.submode` — TravelPillDialog 由 3 mode 擴成 **8 方式晶片格**（駕車/步行/單軌/公車/地鐵/火車/高鐵/其他）。mode 維持 3 canonical（不碰 CHECK），transit 段用 submode 分具體方式。**計算策略**：自動算＝駕車/步行（Google WALK/DRIVE）、單軌（`lib/yuiRail` 本地 Yui 19 站表、walk+rail+walk 直線估、0 API）、公車（同駕車走 Google DRIVE — 日本 Routes API 無 transit）；純手填＝地鐵/火車/高鐵、其他（自由輸入方式名當 submode／label）。距離一律自動（駕車/步行/公車=Google、其餘=直線 Haversine）。**「上鎖」概念經 `source` 欄回歸**（v2.30.0 拔的是 `mode_source`）：自動方式手填分鐘 → `source='manual'` 鎖定、recompute 跳過（`source IS NOT 'manual'` null-safe guard）、TravelPillDialog 顯 ⚠ + `travel-revert`「恢復自動計算」鈕（送不帶 min 的 PATCH → 回自動）；手填方式無恢復鈕。TravelPill 顯 `travelMethodLabel` submode label（單軌/地鐵/火車/高鐵共用 train icon 需文字區分）。**EditEntryPage 3-mode 編輯器**（只送 `{mode, min}`）→ PATCH 省略 submode 時後端**保留現值**（非清除），不把 pill 設好的 monorail/bus 洗成 null。晶片 testid `travel-method-{key}`、min input `travel-min-input`、恢復鈕 `travel-revert`。Mockup：`docs/design-sessions/2026-07-10-travel-methods-expand.html`。
> - **v2.30.0** (migration 0064)：`trip_segments.mode_source` DROPPED — 移除「上鎖」概念。
>   TravelPill 拔掉 🔒 lock icon + `tp-travel-pill-lock` CSS；TravelPillDialog 拔「已手動覆寫」title indicator + `.tp-travel-dialog-locked` CSS；EditEntryPage 拔「手動覆寫」section heading aux chip + 「重設為自動」button + `tp-edit-entry-reset` + `is-lock` CSS。語意：mode='transit' 自然代理 user override（user 手填 min，recompute 不蓋）；mode='driving'/'walking' 一律 Google Routes 重算（ignore body.min）。
> - **v2.29.x** (migration 0061-0063)：`trip_pois` 整表 rip-out（v2.29.0）+ `DROP TABLE saved_pois`（v2.29.1，poi-favorites-rename Phase 2）+ stale-travel ⚠ 改用 `segment.computed_at IS NULL` signal（v2.29.2，拔 Haversine vs distance divergence 邏輯，TravelPill `staleHaversineM` prop 已移除）。
> - **v2.23.0** (migration 0051)：Google Maps Platform 全套切換 — `pois.osm_id` (number) → `place_id` (Google ChIJ string)；
>   新 lifecycle cols `status` (active/closed/missing) + `status_reason` + `status_checked_at` + `last_refreshed_at`；
>   新 `<PoiStatusBadge>` (`.tp-badge.is-destructive` 已歇業 / `.tp-badge.is-warning` 查無資料 — 對齊既有 tp-badge primitive，**禁 emoji + 禁 strikethrough**) +
>   新 `<TripHealthBanner>` (sticky chrome group：TitleBar 56/64 → banner 41/45 → DayNav；role=status / aria-live=polite / 不可 dismiss / empty return null) +
>   新 `<MapSkeleton>` (Google Maps JS 300-500KB lazy-load 期間 shimmer + spinner)；
>   `OceanMap` Leaflet → Google Maps JS API（marker `SymbolPath.CIRCLE` + label，**不再** divIcon HTML）；
>   `MapFabs` preset 街道/衛星/地形 → 路線圖/衛星/混合（Google MapTypeId enum）。
>   Closed POI marker：destructive token color + ✕ glyph + InfoWindow 顯 status_reason（不依賴 color-only signal — WCAG 1.4.1）；
>   Timeline closed entry：`opacity: 0.65`（沿用 data-past pattern）。
> - **v2.22.0** (migration 0050)：`saved_pois` table → `poi_favorites`、`/saved` route → `/favorites`、
>   `/api/saved-pois` → `/api/poi-favorites`、`SavedPoisPage` → `PoiFavoritesPage`、
>   `AddSavedPoiToTripPage` → `AddPoiFavoriteToTripPage`、CSS class `tp-saved-*` → `tp-favorites-*`、
>   AddPoiFavoriteToTripPage 改 4-field 純時間驅動（廢 position + anchorEntryId）、
>   PoiFavoritesPage TitleBar label 從「我的收藏」→「收藏」（hero eyebrow 補回 ownership 語意）、
>   batch toolbar 改 delete-only（per-card add-to-trip 為唯一入口）。
> - **v2.21.0** (migration 0046+0047)：`trip_ideas` 退場 → `saved_pois` 升 universal pool；
>   `trips.owner_email` → `owner_user_id`；`saved_pois.email` / `trip_permissions.email` DROPPED。
> - **v2.19.x**（migration 0045）：`pois.google_rating` → `rating`；`pois.maps` DROPPED；
>   `trips.{auto_scroll,og_description,footer,food_prefs,is_default,self_drive}` DROPPED。
>
> 下方規範皆已對齊新名稱。詳 schema 細節見 ARCHITECTURE.md「Schema / IA Naming History」表。

「備案」概念退場，所有「想去但沒進行程」的景點統一進「收藏」(`poi_favorites`)，
跨 trip universal pool。trip ownership identity cutover 同步走完
email → user_id 完整切換。

### poi_favorites universal pool

- **單一收藏池**：每個 user 一個 `poi_favorites` 池。`(user_id, poi_id)` UNIQUE — 不能重複收藏同 POI。
- **跨 trip 反查**：透過 `poi_favorites.poi_id` 對 **`trip_entry_pois`** JOIN（住宿也是一般停留點），每筆收藏即時可知「目前在哪些 trip / 哪天 / 哪 entry 出現」。
  > ⚠️ **2026-07-26 更正**：原寫 `trip_pois.poi_id`。`trip_pois` 在 v2.29.0 **整表 DROP**，`GLOSSARY.md` 的「已退場的名字」表列它為 hard cutover、無 alias —— 照原文寫 SQL 會撞 no such table，而且會漏掉住宿那一路（住宿不在 entry 上，在 `trip_days.hotel_poi_id`）。後端 GET 用 `json_group_array` 一次查（避 N+1），usages 隨收藏 POI row 一起回。
- **「目前在 N 個行程」徽章**：收藏 POI card 在 POI 名稱下方加一行 `--font-size-footnote --color-muted` 文字，內容例「目前在 3 個行程」。N=0 時不渲染（避免「0 個行程」噪音）。
- **進行程不刪收藏**：「搬」 = 複製；poi_favorites 是「跨 trip 願望清單」，進行程不代表不想再去（同景點可能不同 trip 都想去）。

### 加入行程 fast-path（route `/favorites/:id/add-to-trip`）

**Page (full)，不是 modal** — DESIGN.md L390-414 form 規範：>3 fields + select + time picker 必走全頁。檔名 `AddPoiFavoriteToTripPage.tsx`。

**Form fields (4，純時間驅動)** — v2.22.0 起改 4-field schema，移除 position radio + anchorEntryId（mockup v4 sign-off）：
1. trip dropdown（user 只 1 個 trip 自動選）
2. day dropdown（依選定 trip 動態載入 days）
3. start time（可空，依 POI type 推 — restaurant 12:00 / attraction 10:00 / hotel 15:00）
4. end time（可空，預設 = start + stay duration heuristic）

**插入位置**：server 依 startTime 自動排在 day 內第一個更晚 entry 前；無更晚 entry → append。client form 不再選 position。

**Stay duration heuristic by POI type**（同 server）：
- restaurant: 90 min
- shopping: 60 min
- attraction: 120 min
- parking: 15 min
- transport: 30 min
- activity: 90 min
- hotel: overnight (special)
- other: 60 min

**Endpoint**：`POST /api/poi-favorites/:id/add-to-trip`。Fast-path REST，**不走** message-based tp-request — 避免 LLM 8 秒等待感。`travel_*` 欄位 NULL，背景 tp-request 之後 fill。UI 顯示「計算車程中…」placeholder。

### 7-state spec（form 必須涵蓋）

| State | UI | Pattern |
|-------|----|---------|
| **loading** | tp-skel skeleton 3 rows | 同 TripsListPage skeleton |
| **empty (no trip)** | `tp-empty-cta` block + 「建立第一個行程」 link | dashed border + accent CTA |
| **conflict (同 day 同時段)** | reuse ConflictModal pattern | 標 v2.20.1 polish |
| **error (網路/5xx)** | tp-error block (PersistentAlert pattern) | 不用 toast — error 必持久可行動 |
| **success** | navigate to `/trips?selected=:id&day=N&saved_added=1` | 後續 toast 由 TripsListPage handle |
| **optimistic** | submit button busy + label「加入中…」 + disable 防重 click | Apple HIG progress |
| **partial (saved 載到、trips 空)** | empty CTA branch | 同 empty |

### V2 owner identity（email → user_id cutover）

- **canonical id**：`auth.user_id`（V2 session.uid / Bearer tokenRow.user_id）
- **dual-read transition**：`hasPermission` / `hasWritePermission` SQL 同時匹配 email + user_id（`WHERE email = ? OR user_id = ?`），SQLite NULL 語意保護 service token / pre-V2 session。
- **dual-write transition**：所有 write path 同寫 email + user_id 雙欄位（trips.owner + owner_user_id, saved_pois.email + user_id, trip_permissions.email + user_id）。註：v2.22.0 (migration 0050) 後 `saved_pois` 已 rename 為 `poi_favorites`，本段為 v2.21.0 phase 1 歷史描述。
- **Phase 2 cutover (migration 0047)**：drop `saved_pois.email` / `trip_permissions.email` / `trips.owner`（email column）+ UNIQUE constraint 改 `(user_id, poi_id)` / `(user_id, trip_id)`。runbook 強制 manual gate 確認 prod soak 後執行。

### v2.21.0 IA Reshuffle — PoiFavoritesPage 升 primary nav

> **v2.22.0 rename**：原 `SavedPoisPage` / `/saved` 已 rename 為 `PoiFavoritesPage` / `/favorites`（migration 0050）。下方規範已對齊新名稱與 mockup v4 sign-off（2026-05-04）。

「收藏」自 v2.21.0 升為第 4 個 primary nav slot（取代「探索」）。`PoiFavoritesPage` 為獨立 route `/favorites`，從 ExplorePage L887-1011 saved-view section 抽出且擴展為 top-level 頁面。

**PoiFavoritesPage 規格**

| Slot | Content |
|------|---------|
| TitleBar | 中=「收藏」（per L298 統一 label，ownership 語意由 hero eyebrow 補回）, 右=「新增收藏」（→ `/explore`）｜「篩選」膠囊；手機不顯示標題（#1892，見 §Page Titlebar） |
| Hero | `tp-page-eyebrow`「我的收藏」+ count meta「N 個收藏 POI」+ region pill row（`role="group"` + `aria-pressed`，reuse ExplorePage L470-885 邏輯）+ type filter row（餐廳 / 景點 / 飯店 / 購物 / 其他）（兩排由標題列篩選鈕開合，手機預設收合，#1892）+ search-within-favorites (`<input type="search">` client-side filter，200+ POIs 必須能搜) |
| Body | 收藏 POI grid + 「目前在 N 個行程」usage badges + per-card「加入行程 →」link to `/favorites/:id/add-to-trip` |
| Batch toolbar | sticky bottom toolbar（multi-select 啟動時顯示）：「全選 / 取消 / 刪除」三 action — **不支援 batch add-to-trip**（per-card link 才是加入行程入口，batch 僅刪除） |
| 桌機多選（#1714） | 與 checkbox 共用同一份選取狀態：⌘／Ctrl-click 卡片加減單張、⇧-click 從最近一次勾選或 ⌘-click 的卡片（錨點）選到該卡；一般點擊不變。Mac 的 Ctrl-click 是右鍵，修飾鍵以 ⌘ 為準 |

**Batch flow（DUC1 sign-off — delete-only）**

- per-card：永遠顯示「加入行程 →」link（單一 add-to-trip 入口）
- multi-select 模式：點 card checkbox 觸發 → sticky bottom toolbar 顯示 → 僅「全選 / 取消 / 刪除」三 action
- 為何不支援 batch add-to-trip：每筆收藏的 day / startTime / endTime 必為個別決策，batch 強迫一致會破壞 form 純時間驅動 schema（4 fields）

**8-state matrix（必涵蓋，replaces 原 5-state）**

| State | UI |
|-------|----|
| loading | `tp-skel` 3-card grid skeleton |
| empty-pool | 品牌 hero 照樣顯示「0 個地點」（沒有地區分布，#1879）＋下方 `tp-empty-cta` block + 「還沒有收藏。去探索找景點」 CTA → `/explore` |
| filter-no-results | hero filters + body 「目前的篩選沒有符合的收藏」+ 「清除篩選」secondary action |
| error | `PageErrorState` + retry button (fetch /api/poi-favorites 失敗) |
| data | grid + usage badges + per-card add-to-trip link |
| optimistic-delete | 刪除中 card opacity 0.5 + 「移除中…」label + `aria-live="polite"` |
| bulk-action-busy | sticky toolbar 「刪除中 N 筆…」+ 全卡片 disable 防重 click |
| pagination | data 滿 24 筆 → 底部 sticky search 條 + 載入更多 button（200+ POIs 才出現） |

**Viewport breakpoints**

| Viewport | Grid columns | 行為 |
|----------|--------------|------|
| ≥1024px | 3-col | desktop sidebar + content max-width 1040px + 3-col grid |
| 640-1023px | 2-col | compact + 2-col grid |
| <430px | 1-col | phone + 1-col stack |

**Accessibility 規範**

- region pill row + type filter row 用 `role="group"` + 每個 chip `aria-pressed="true|false"`（**不用** `role="tablist"` — 並非 tab 切換語意，是 OR-filter）
- 每個 card 含 checkbox 時，checkbox `aria-label` 形如「選擇『五十嵐拉麵』收藏」（含 POI 名稱不只「選擇」）
- optimistic-delete + bulk-action-busy state 用 `aria-live="polite"` announce 變動
- search input `<input type="search">` + `aria-label="搜尋收藏"`，無 label 時加 visually-hidden label

**ExplorePage 變動（v2.21.0 同 PR）**

- 移除 tab state machine 與 `aria-label="我的收藏"` 殘留 ARIA（screen reader 不再 announce 已不存在的 tab）
- 純探索化（POI search + region pills + 「加入收藏」 heart toggle 仍在）
- 仍 mini-fetch `/poi-favorites` 取 `favoriteKeySet` 維 heart-disable 正確性（無 React Query/SWR，state 各頁獨立）
- TitleBar 右側 action 改 navigate `/favorites`

### Retired / 拔除

- ❌ `trip_ideas` table + `IdeasTabContent.tsx` + `?sheet=ideas` URL pattern
- ❌ tp-request `trip-edit` vs `trip-plan` mode 分流（HuiYun 誤判事件 → 改為依語意行動）
- ❌ tp-request 「修改 vs 諮詢」 intent 分流（同上）
- ❌ ExplorePage 內 saved/search dual-tab（v2.21.0 拆 page，saved 獨立路由）
- ✅ `?sheet=ideas` legacy URL graceful degrade to default tab（不爆）

## Design Principles（開發時參考）
1. **DESIGN.md + design-sessions 是單一來源** — `tokens.css` 是實作；若文件和程式衝突，先更新文件再實作。
2. **柔褐三色 tone 分區** — 玩/看/買（景點·購物·活動）+ active/CTA 用柔褐；住/移動（住宿·交通·停車）用 sage；吃（用餐·咖啡）+ 備選/收藏用粉。同類型同色、不交叉，避免七彩稀釋重點；中性類型維持 ink。展開明細與卡片同色。
3. **Chrome 一致優先** — 行程、地圖、分帳、收藏、Bot、帳號的 sidebar / bottom nav / titlebar 行為要一致；desktop 帳號以 sidebar 左下 account chip 呈現，compact 帳號以 **header 右上圓圈**（`AccountCircle` → Account sheet）呈現；地圖只例外在內容 full bleed。

   > ⚠️ **2026-07-26 更正**：原寫「compact 帳號以 **bottom-nav tab** 呈現」。W1（v2.57.20 / PR #1122）已把帳號**移出 tab slot**，底部導覽是 4-tab（行程／地圖／收藏／Bot），`navItems.ts` 的 `PRIMARY_NAV_ITEMS` 只有 4 筆、型別上就沒有 account。〔2026-12-20：加入分帳後為 5-tab（行程／地圖／分帳／收藏／Bot），仍沒有 account，ADR-0017。〕
4. **內容寬度一致** — 一般頁面統一 `1040px` content max width；局部表單可在內部限寬，但外層節奏一致。
5. **行程明細單一來源** — Desktop / compact 共用同一份內容樹與狀態來源，只讓 layout responsive。
6. **Bottom nav 是主功能定位** — 子頁 active item 依所屬主功能，不把 bottom nav 當 breadcrumb。
7. **錯誤必須可見且可行動** — Toast 只處理離線/恢復連線/低風險狀態；真正錯誤使用 persistent surface。
8. **Hairline over shadow** — 卡片區分優先用 1px border，shadow 只用在浮層（toast、sheet、dialog）。
9. **Tabular numbers everywhere** — 時間、日期、stats 數字強制 `tabular-nums`。
10. **無裝飾元素** — 不用 gradient、emoji、decorative SVG、rainbow 類型色；資訊本身是主角。

> **#1692（2026-11-14）**：時間軸 DaySection、新增景點頁（`AddStopPage` 標題／counter／day chip）與地圖 `MapDayTab` 眉標寫 `Day 01`／`Day N`（依 App，不轉大寫；#1877 起統一為 `Day N`，不補零）；手機 header 帳號圓圈為線條 person.crop.circle（描邊圓＋人像線稿），不再是柔褐實心圓；#1895 起外層是玻璃圓鈕。
