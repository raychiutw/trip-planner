# iOS Liquid Glass、按鈕、推進頁、sheet 與主色使用範圍研究（iOS 26 → 27）

日期：2026-12-21　　範圍：只讀研究，未修改任何程式碼

## 問題

擁有者原話：「apple hig ios27 app web 慣例 液態玻璃效果，按鈕的實作方式 按鈕是否 icon 優先 顏色，點下的頁面 header 選單 回前頁，下而上 sheet 按鈕設計方式；另外目前頁面設計黑白比例太高，加 app 主色顯示區域與規則」。

拆成六題：

1. Liquid Glass 用在哪、不用在哪；玻璃上的顏色規則；降低透明度／提高對比時怎麼退回。
2. 按鈕：toolbar 上 icon 還是文字、樣式、主要動作的顏色、破壞性紅色、最小點擊尺寸。
3. 推進頁（push）的 navigation bar：標題、返回鍵、右上 ⋯ 選單、按鈕數量。
4. 由下而上的 sheet：detent、grabber、頂列按鈕、主要動作位置、表單樣式。
5. 色彩：accent 的使用範圍；怎麼避免「黑白比例太高」；Tripline 柔褐的主色顯示區域與規則。
6. Web／PWA 模擬上述慣例的作法（CSS、WCAG 2.2、media query），以及 Flutter Cupertino 的對應元件。

**分類標籤**（沿用 2026-11-03、2026-11-14 研究筆記）：
- **【網頁要求】**：WCAG 等可測的 Web 標準。
- **【原生建議】**：Apple HIG，是設計參考，不是 CSS 規格。
- **【owner 決策】**：已拍板或需要拍板的事項。
- **【推論】**：我的判斷，不是來源明文。

**取得方式**：
- HIG 原文：`developer.apple.com/tutorials/data/design/human-interface-guidelines/<頁>.json`，2026-12-21 抓取，頁內 change log 日期見第 8 節。
- Apple Developer 文件：`developer.apple.com/tutorials/data/documentation/<路徑>.json`。
- WWDC 影片：讀影片頁的逐字稿。
- MDN 相容性：直接讀 `mdn/browser-compat-data` 的 `css/at-rules/media.json`。

**已查過、不重複的部分**（見 [2026-11-14 研究](2026-11-14-desktop-hig-apple-web-flutter-parity.md)）：macOS sidebar、split view、鍵盤、context menu、桌機 sheet 形制、選取樣式 D1（已由 ADR-0013 定案）。

**驗證限制**：
- 本次**沒有看 Tripline 實際畫面**。「黑白比例太高」依擁有者描述與 `DESIGN.md`、`css/tokens.css` 判斷。
- Apple 自家 App（Music、Maps、Wallet、Fitness）在哪裡用品牌色，**官方文件沒有逐 App 描述**，本次也沒有實機截圖。第 5 節只引用官方有寫的例子，見第 9 節「未驗證」。

---

## 1. 摘要：最重要的結論

| # | 結論 | 依據 |
|---|---|---|
| 1 | **iOS 27 沒有改寫 Liquid Glass 的使用規則**，改的是外觀與系統設定。按鈕、toolbar、色彩、材質、sheet 這五頁 HIG 的最新改版都還是 iOS 26 週期（2025-12-16 或 2026-03-24）。iOS 27 期間的相關改版有：Branding（品牌色）、Sidebars（側欄圖示色）、Scroll views（scroll edge effect）、Menus（選單圖示）、Tab bars（用詞與圖）。 | HIG [What's new](https://developer.apple.com/design/whats-new/)；各頁 change log |
| 2 | **品牌色要「少用在控制項、搬進內容層」**。2026-09-09 改版的 Branding 頁明寫：accent 只留給主要動作與狀態指示（未讀 badge、tab bar 選中的圖示）；要表現品牌，把顏色放到內容層，讓它在 Liquid Glass 底下捲動、被玻璃帶出來。**這正是解「黑白比例太高」的官方方向**：不是把 chrome 塗上柔褐，而是讓內容區有柔褐。 | HIG [Branding](https://developer.apple.com/design/human-interface-guidelines/branding)；WWDC26「[Communicate your brand identity on iOS](https://developer.apple.com/videos/play/wwdc2026/251/)」 |
| 3 | **toolbar 按鈕 icon 優先，但動作沒有清楚符號時用文字**。主要動作（Done）獨立一組、上色，iOS 上常是**藍色（accent）的打勾**；文字按鈕要自成一組，不能和圖示按鈕放在同一塊玻璃上。 | HIG [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)；WWDC25「[Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/)」 |
| 4 | **sheet 頂列：取消在左、完成在右；完成一定要搭取消或返回；三個不能同時出現**。iOS 26 起半高 sheet 內縮、玻璃底，拉到全高變不透明。系統的 Done／Close 有獨立玻璃底，SwiftUI 有 `ButtonRole.confirm`／`.close`。 | HIG [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)（2026-03-24）；WWDC25「[Build a SwiftUI app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/)」 |
| 5 | **Web 端的「降低透明度」在 iOS Safari 抓不到**。`prefers-reduced-transparency` 在 Safari 和 iOS Safari 都**不支援**（BCD `version_added: false`），Chrome 118 起才有。Tripline 的玻璃降級（`tokens.css:2292`、`:2342`）在 iPhone PWA 上只會被 `prefers-contrast: more` 觸發。 | MDN [prefers-reduced-transparency](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency)；[browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/media.json) |

**查不到或沒有官方明文的**（細節見第 9 節）：
- iOS 26／27 返回鍵是否還顯示上一頁標題：HIG 與 UIKit 文件都沒寫。
- iOS 27 的「Liquid Glass 滑桿」：只有 WWDC26 SwiftUI 影片一句話，HIG 沒有對應條文。
- Apple 自家 App 的品牌色分布：官方沒有逐 App 描述。

---

## 2. Liquid Glass：哪些用、哪些不用、顏色與降級

### 2.1 用在哪、不用在哪【原生建議】

| 主張 | 原文重點 | 出處 |
|---|---|---|
| 玻璃是控制項與導覽的**獨立功能層**，浮在內容層上 | 「Liquid Glass forms a distinct functional layer for controls and navigation elements — like tab bars and sidebars — that floats above the content layer」 | [Materials](https://developer.apple.com/design/human-interface-guidelines/materials)（2025-09-09） |
| **內容層不用玻璃** | 「Don't use Liquid Glass in the content layer.」內容層用 standard materials。例外是 slider、toggle 這類「互動中」的瞬間元件 | 同上 |
| 自訂控制項**少用** | 「Use Liquid Glass effects sparingly… Limit these effects to the most important functional elements in your app.」 | 同上；[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) |
| **不要玻璃疊玻璃** | 「always avoid glass on glass」；上層元素改用 fills、transparency、vibrancy | WWDC25「[Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/)」 |
| 系統元件自動套用 | 「standard components like bars, sheets, popovers, and controls automatically adopt this material」 | Adopting Liquid Glass |
| 列表不要做成玻璃 | 「Consider this tableview: making it Liquid Glass would make it compete with other elements and muddy the hierarchy.」 | Meet Liquid Glass |
| 選單也是玻璃 | 「Menus… adopt Liquid Glass, and menu items for common actions use icons」 | Adopting Liquid Glass |
| sheet 是玻璃 | 「Modal views like sheets and action sheets adopt Liquid Glass… half sheets are inset… When a half sheet expands to full height, it transitions to a more opaque appearance」 | Adopting Liquid Glass |

**整理成元件清單**：

| 元件 | 玻璃？ | 備註 |
|---|---|---|
| Tab bar | ✅ | iOS 浮在底部（[Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)「Its items rest on a Liquid Glass background」） |
| Toolbar／navigation bar | ✅（**bar 本身透明，按鈕群組各自一塊玻璃**） | UIKit：「the bar background is now transparent by default」、「the system automatically separates them into visual groups of items. Each group shares a glass background」（WWDC25「[Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/)」） |
| Sheet、popover、menu、action sheet | ✅ | 見上表 |
| 浮動按鈕（自訂） | 可，用 `.glass`／`.glassProminent` | 少量使用 |
| 列表、卡片、時間軸、內容背景 | ❌ | 用 standard materials 或實底 |
| Slider、toggle | 只在互動中 | Materials 例外條文 |

**Regular 與 Clear 兩種變體**：
- Regular：多數系統元件用這種，會模糊並調整背景亮度；文字多的元件（alert、sidebar、popover）用它。
- Clear：高透明，**只用在照片、影片這類豐富背景上**。底下內容亮時加 35% 不透明度的深色遮罩。
- 兩者「should never be mixed」（Meet Liquid Glass）。

### 2.2 玻璃上的顏色【原生建議】

出自 [Color](https://developer.apple.com/design/human-interface-guidelines/color) §Liquid Glass color（2025-12-16）：

- 玻璃**本身沒有顏色**，取自背後的內容。
- toolbar、tab bar 這類**小元件**預設是**單色**：底下內容亮就變深、暗就變淺。sidebar 這類**大元件**較不透明，也不做深淺翻轉（Meet Liquid Glass）。
- 「Apply color sparingly」：只給真正需要強調的元素，例如狀態指示或主要動作。
- **強調主要動作時，上色在背景、不在符號或文字**：「the system applies the app accent color to the background in prominent buttons — such as the Done button」。
- 「Refrain from adding color to the background of multiple controls.」
- **內容繽紛的 App**：toolbar、tab bar 用單色。**內容以單色為主的 App**：「choosing your brand color as the app accent color can be an effective way to tailor your app experience」。
- 自訂色要提供淺色、深色兩版，**每版再加一個 Increase Contrast 版**。即使只出一種外觀，也要兩版都給，因為 Liquid Glass 會在兩者間切換。

UIKit 同義：「Bar buttons use labelColor by default… To tint the button background, set the style to prominent」（WWDC25 284）。SwiftUI：「You can still tint icons… but use this to convey meaning… not just for visual effect」（WWDC25 323）。

### 2.3 降低透明度、提高對比時的退回【原生建議】

| 設定 | 系統玻璃的行為 | 出處 |
|---|---|---|
| Reduce Transparency | 「makes Liquid Glass frostier and obscures more of the content behind it」 | Meet Liquid Glass |
| Increase Contrast | 「makes elements predominantly black or white and highlights them with a contrasting border」 | 同上 |
| Reduce Motion | 「decreases the intensity of some effects and disables any elastic properties」 | 同上 |
| 自動套用 | 用系統元件就自動生效；自訂元件要自己測 | 同上；Adopting Liquid Glass |
| SwiftUI 環境值 | `accessibilityReduceTransparency` 為 true 時「backgrounds should not be semi-transparent; they should be opaque」 | [文件](https://developer.apple.com/documentation/swiftui/environmentvalues/accessibilityreducetransparency) |

**iOS 26 → 27**：
- iOS 26.1 加入「顯示與亮度 → Liquid Glass」的「清透／染色」選項。**這只查到新聞與 Apple 社群討論，沒有查到 support.apple.com 原文**。
- iOS 27：WWDC26「[What's new in SwiftUI](https://developer.apple.com/videos/play/wwdc2026/269/)」說「Liquid Glass has a refined look and automatically responds to the new Liquid Glass slider to adjust its tint」，App 不必改程式就會套用新外觀。HIG Materials 沒有對應改版（最後一次是 2025-09-09）。所以**只能確定「有新滑桿、外觀有調整」，查不到滑桿的具體範圍與行為**。

---

## 3. 按鈕

### 3.1 icon 還是文字【原生建議】

| 規則 | 原文 | 出處 |
|---|---|---|
| **toolbar：符號優先** | 「Prefer simple, recognizable symbols for items instead of text, except for actions like edit that aren't well-represented by symbols.」 | [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) §Actions |
| 符號不加外框 | 「Prefer system-provided symbols without borders… Borders (like outlined circle symbols) aren't necessary because the section provides a visible container」 | 同上 |
| **沒有清楚符號就用文字** | 「a checkmark can look like confirm, making actions like Select or Edit easy to misread. When there's no clear shorthand, a text label is always the better choice.」 | WWDC25 356 |
| 文字按鈕自成一組 | 「Keep actions with text labels separate」；「don't mix text and icons across items that share a background」 | Toolbars；Adopting Liquid Glass |
| 每個 icon 都要有無障礙標籤 | 「always specify an accessibility label for each icon」 | Adopting Liquid Glass |
| 一般按鈕：短文字比 icon 清楚就用文字 | 「Consider using text when a short label communicates more clearly than an icon」，動詞開頭 | [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) §Content |
| 標準符號 | Done＝`checkmark`、Cancel＝`xmark`、More＝`ellipsis`、Add＝`plus`、Delete＝`trash` | [Icons](https://developer.apple.com/design/human-interface-guidelines/icons) §Standard icons |
| 返回與關閉用標準鈕、不寫「Back」「Close」字 | 「Prefer the standard symbols for each, and don't use a text label that says Back or Close.」 | Toolbars §Navigation |

**什麼時候用文字**：
- 沒有公認符號的動作：Edit、Select（WWDC25 356 的例子）。
- 需要短文字才講得清楚的動作：Buttons 頁的「Add to Cart」。
- 「完成」：iOS 慣例是**上色的打勾**（WWDC25 356：「appears tinted, often as a blue checkmark on iOS」）。
- 「取消」：iOS sheet 慣例在左上。Icons 頁的 Cancel 符號是 `xmark`。HIG Sheets 的示意圖說明是「A rounded close button appears in the upper-left corner of the sheet」。

### 3.2 樣式與何時用【原生建議】

| 樣式（SwiftUI） | 用途 | 出處 |
|---|---|---|
| `plain`／borderless | toolbar 內的一般動作（bar 本身提供容器） | Toolbars「without borders」 |
| `bordered` | 次要動作；iOS 26 起預設膠囊形 | WWDC25 323「Bordered buttons now have a capsule shape by default」 |
| `borderedProminent` | 畫面內最主要的動作（accent 底） | Buttons §Style |
| `glass` | 浮在內容上的自訂按鈕，依情境套玻璃 | [`glass`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glass)（iOS 26.0） |
| `glassProminent` | 浮在內容上的主要動作；「similar to the borderedProminent style」 | [`glassProminent`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glassprominent)（iOS 26.0） |
| toolbar 的 `.prominent` | Done、Submit 這類關鍵動作；**只能一個、放 trailing** | Toolbars「Use the `.prominent` style for key actions such as Done or Submit… Only specify one primary action, and put it on the trailing side」；UIKit [`UIBarButtonItem.Style.prominent`](https://developer.apple.com/documentation/uikit/uibarbuttonitem/style-swift.enum/prominent)「will not be visually grouped with other items」 |

**數量**：「Keep the number of prominent buttons to one or two per view」（Buttons）；toolbar 主要動作只能一個（Toolbars）。

**區分偏好選項靠樣式不靠大小**：「Use style — not size — to visually distinguish the preferred choice」（Buttons）。

### 3.3 顏色與角色【原生建議】

- **主要角色用 accent、破壞性用系統紅**：「a primary button uses an app's accent color, whereas a destructive button uses the system red color」（Buttons §Role）。
- **破壞性動作不能是主要角色**，即使它最常被選：「Don't assign the primary role to a button that performs a destructive action」（同上）。
- 選單裡的破壞性項目用紅字，選了之後要確認（[Pull-down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons)）。
- 內容層已經很繽紛時，按鈕文字用預設單色（Buttons、Toolbars 都有這條，2025-12-16 加入）。
- SwiftUI iOS 26 新增 [`ButtonRole.confirm`](https://developer.apple.com/documentation/swiftui/buttonrole/confirm)（「confirms an operation」）與 [`ButtonRole.close`](https://developer.apple.com/documentation/swiftui/buttonrole/close)（「Unlike a cancel operation, a close operation doesn't lose progress」）。文件範例只寫 `Button(role: .confirm) { … }`、沒有給 label，代表系統會提供標準外觀。**文件沒有明寫外觀是打勾還是 ✕**，打勾的說法來自 WWDC25 356。

### 3.4 最小點擊尺寸

- 【原生建議】iOS「at least 44x44 pt」，visionOS 60×60（[Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) §Best practices）。
- 【網頁要求】WCAG 2.2 SC 2.5.8（AA）「at least 24 by 24 CSS pixels」，有 Spacing、Equivalent、Inline、User Agent Control、Essential 五種例外（[Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)）。
- Tripline 已在 TitleBar 全面採 44×44（`DESIGN.md` §Page Titlebar），高於兩者。
- 自訂按鈕一定要有按下狀態：「Always include a press state for a custom button」（Buttons）。

### 3.5 iOS 26 → 27

- Buttons、Toolbars 頁最後改版都是 2025-12-16（Liquid Glass 調整），**iOS 27 沒有改這兩頁**。
- iOS 27 的新 API：
  - toolbar 的 `visibilityPriority`、`ToolbarOverflowMenu`、`topBarPinnedTrailing`（空間不足時哪些按鈕留下）。
  - `Tab(role: .prominent)`／UIKit `prominentTabIdentifier`（突出某一個 tab）。
  - iPad／Mac 選單列預設只顯示少量圖示。
  
  出處：WWDC26「[What's new in SwiftUI](https://developer.apple.com/videos/play/wwdc2026/269/)」、「[Modernize your UIKit app](https://developer.apple.com/videos/play/wwdc2026/278/)」。**這些名稱只出現在影片逐字稿，本次沒有在 API 文件頁核對**。

---

## 4. 推進頁的 navigation bar

### 4.1 標題【原生建議】

- **large title**：「Use a large title to help people stay oriented as they navigate and scroll」。捲動時轉成一般標題，回頂再變大（Toolbars §iOS）。
- iOS 26 UIKit：large title「are now placed at the top of the content scroll view, and scroll with the content underneath the bar」；另新增 subtitle（WWDC25 284）。
- 標題要短：「keep the title under 15 characters long」，不要用 App 名稱當標題（Toolbars §Titles）。
- **iOS 27**：navigation bar 可隨捲動縮小。SwiftUI `toolbarMinimizeBehavior(.onScrollDown, for: .navigationBar)`；UIKit「By default, navigation bars minimize in certain conditions defined by the system」（WWDC26 269、278）。

### 4.2 返回鍵

- 【原生建議】用**標準 Back 鈕**，不要寫「Back」字（Toolbars §Navigation）。
- 【原生建議】iOS 26 系統返回鍵獨立成一組：「my custom toolbar items are grouped separately from the system-provided back button」（WWDC25 323）。
- 【原生建議】iOS 26 可以在內容區任意位置向右滑返回：「swipe back anywhere within the content area, not just the leading edge」（WWDC25 284）。
- 【原生建議】返回鈕可長按出選單，選擇跳回更早的層級：「A Back button could let people choose a specific location to revisit」（Pull-down buttons）。
- **只有 chevron 還是帶上一頁標題**：HIG、WWDC25 三支影片、UIKit [`backButtonDisplayMode`](https://developer.apple.com/documentation/uikit/uinavigationitem/backbuttondisplaymode-swift.property) 文件**都沒寫 iOS 26／27 的預設**。`backButtonDisplayMode` 仍是 iOS 14 起的 API，預設 `.default`。**查不到，不推測**。

### 4.3 右上的 ⋯ 選單與按鈕數量

| 規則 | 原文 | 出處 |
|---|---|---|
| 放不下才加 More 選單 | 「Add a More menu to contain additional actions… only add this menu if you really need it」 | Toolbars |
| iOS 空間有限 | 「Prioritize only the most important items… Create a More menu to include additional items」 | Toolbars §iOS |
| 群組最多三組 | 「aim for a maximum of three」 | Toolbars §Item groupings |
| trailing 放什麼 | 必須一直可見的項目、inspector 開關、可選的搜尋、More 選單、主要動作（Done） | 同上 |
| bar 擠了就是訊號 | 「If your bar is feeling too crowded, use it as a cue to remove anything unnecessary and move secondary actions into a more menu」 | WWDC25 356 |
| ⋯ 的代價 | 「the ellipsis icon doesn't necessarily help them predict its contents」 | Pull-down buttons §iOS |
| 選單至少三項 | 「listing a minimum of three items can help the interaction feel worthwhile」；只有一兩項就直接放按鈕 | Pull-down buttons |
| 主要動作不要藏進選單 | 「Avoid putting all of a view's actions in one pull-down button」 | 同上 |
| 選單排序 | 常用在前、相關的分組、破壞性項目紅字 | [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) |
| 選單圖示 | 同一組要嘛全部有 icon、要嘛全部沒有；常用動作用標準 icon | Menus（2026-06-08 改版「Updated guidance for menu item icons」） |
| iOS 選單小／中排版 | 頂部一排 3–4 個只有符號（或符號＋短字）的常用動作 | Menus §iOS, iPadOS |

**HIG 沒有規定 iPhone navigation bar 的按鈕上限**。實務上【推論】：leading＝返回（＋可選一顆），trailing＝最多一組圖示（1–2 顆）＋⋯＋主要動作。群組上限三組（Toolbars）是唯一明文數字。

---

## 5. 由下而上的 sheet

### 5.1 頂列按鈕（HIG Sheets，2026-03-24 改版）【原生建議】

- 三種按鈕：**Cancel／Close**（不存檔關閉）、**Done**（完成或存檔後關閉）、**Back**（多步驟中回上一步，「It isn't intended to dismiss a sheet」）。
- **單一畫面的 sheet**：「the Cancel button belongs on the leading edge of the top toolbar. When present, the Done button belongs on the trailing edge」。
- **多步驟**：
  - 第一步：左 Cancel、右 Done（停用）。
  - 中間步驟：左 Back 取代 Cancel、右 Done（停用）。
  - 最後一步：左 Back、右 Done（可用）。
- 「**Provide an alternative to the Done button**」：Done 一定要搭 Cancel 或 Back。只有 Done 會讓人以為完成是唯一出口。
- 「**Avoid showing all three buttons — Cancel, Done, and Back — together.**」
- 一次只顯示一個 sheet；sheet 裡再開 sheet 前，先關掉第一個。
- 複雜或長流程改用全螢幕 modal。

**是否改成玻璃圓形 icon（✕ 與 ✓）**：
- **確定的部分**：
  - Icons 頁 Cancel＝`xmark`、Done＝`checkmark`。
  - iOS 上主要動作「often as a blue checkmark」（WWDC25 356）。
  - UIKit「the system "Done" and "Close" buttons… have separate glass backgrounds」（WWDC25 284）。
  - HIG Sheets 示意圖的替代文字寫「A rounded close button appears in the upper-left corner of the sheet」。
- **不確定的部分**：HIG Sheets 正文仍用「Cancel button」「Done button」這兩個詞，**沒有明文說 iOS 26 一律改成圓形 icon**。

### 5.2 Detent 與 grabber【原生建議】

- 系統兩個 detent：large（全高）、medium（約半高），可自訂。只給 medium 就不能拉到全高（Sheets §iOS）。
- iPhone 建議支援 medium 做漸進揭露（例如分享 sheet）。內容要全高才好用的（Mail、Messages 撰寫）就不給 medium。
- **可調高度的 sheet 要有 grabber**。grabber 點一下可循環 detent，也支援 VoiceOver。
- **支援下滑關閉**；有未存變更時，用 action sheet 確認。
- iOS 26：「partial height sheets are inset by default with a Liquid Glass background… When transitioning to a full height sheet, the glass background gradually transitions, becoming opaque」。有自訂 `presentationBackground` 的，考慮拿掉（WWDC25 323）。
- iOS 26：sheet 可以從觸發它的 toolbar 按鈕 zoom 展開（WWDC25 323、284）。
- iOS 26：action sheet 改成從觸發的元素長出來，不再固定在底部（Adopting Liquid Glass；WWDC25 356）。

### 5.3 主要動作放頂部還是底部

- 【原生建議】iOS sheet 的 Done 放**頂列 trailing**（Sheets）。toolbar 主要動作只有一個、放 trailing（Toolbars）。HIG 沒有「iOS sheet 主要動作放底部」的條文。
- 【原生建議】watchOS 例外：主要動作用全寬按鈕（Buttons §watchOS）。這不適用 iPhone。
- Tripline 現況：表單頁主要動作一律在標題列右側（`DESIGN.md` §表單頁主要動作，#1559），**與 HIG 一致**。

### 5.4 sheet 內的表單樣式【原生建議】

- 用 SwiftUI `Form` 搭 `grouped` 樣式，系統自動套用版面（Adopting Liquid Glass §Organization and layout）。
- iOS 26 起列表、表格、表單的列高與 padding 加大，section 圓角加大。
- **section header 改成 title-style 大小寫**，不再全大寫：「section headers no longer render entirely in capital letters」（同上）。這條對應 Tripline 的 `DAY N` 大寫 eyebrow 議題（2026-11-14 研究 P10）。
- 背景色：grouped 表格用 `systemGroupedBackground` 系列，其他用 `systemBackground` 系列（[Color](https://developer.apple.com/design/human-interface-guidelines/color) §iOS）。

### 5.5 iOS 26 → 27

- Sheets 最後一次改版是 2026-03-24（按鈕位置），**屬於 iOS 26 週期，iOS 27 沒有再改**。
- WWDC26 SwiftUI 只提到 `confirmationDialog` 與 `alert` 改用 item binding，跟 sheet 一樣（WWDC26 269）。

---

## 6. 色彩：accent 的使用範圍與「黑白比例太高」

### 6.1 官方規則【原生建議】

| 規則 | 原文 | 出處 |
|---|---|---|
| **accent 要節制** | 「Apply your app's accent color judiciously. Using your brand color too broadly can overwhelm your interface and dilute its impact.」 | [Branding](https://developer.apple.com/design/human-interface-guidelines/branding)（**2026-09-09**「Refined guidance for using brand color」） |
| **控制項上少用、留給主要動作與狀態** | 「Minimize its use on controls and instead use it intentionally for primary actions or status indicators, like badges for unread content or an icon for the selected tab in a tab bar.」 | 同上 |
| **品牌色搬進內容層** | 「To express your brand through color, consider moving it into the content layer, where it scrolls beneath Liquid Glass controls and gets picked up dynamically.」 | 同上 |
| 同一顏色不要有兩種意思 | 「if you use your brand color to indicate that a borderless button is interactive, using the same or similar color to stylize noninteractive text is confusing」 | [Color](https://developer.apple.com/design/human-interface-guidelines/color) |
| 不能只靠顏色 | 「Avoid relying solely on color to differentiate between objects, indicate interactivity, or communicate essential information」 | Color §Inclusive color |
| 淺、深、高對比三種外觀 | 自訂色要有淺色、深色兩版，各加一個 increased contrast 版 | Color |
| 單色內容的 App 可以用品牌色當 accent | 「in apps with primarily monochromatic content or backgrounds, choosing your brand color as the app accent color can be an effective way」 | Color §Liquid Glass color |
| 內容區上色要守住靜止狀態的可讀性 | 「make sure its default or resting state — like the top of a screen of scrollable content — maintains clear legibility」 | 同上 |
| toolbar 不要做背景色 | 「Reduce the use of toolbar backgrounds and tinted controls… use the content layer to inform the color and appearance of the toolbar」 | Toolbars |
| 側欄圖示色（iOS 27 週期改版） | 預設用 accent；固定色「if you use them sparingly」可以幫助辨識，例如 Mail 的 VIP 黃色 | [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars)（2026-06-08） |
| 品牌退居內容之後 | 「Ensure branding always defers to content」；不要到處放 logo | Branding |

### 6.2 WWDC26「Communicate your brand identity on iOS」的具體作法

這是 iOS 27 週期唯一專講品牌色的官方影片（[251](https://developer.apple.com/videos/play/wwdc2026/251/)）。逐字稿重點：

- 顏色「can be distracting and make an interface feel overwhelming」，要用來「create meaning such as portraying hierarchy, groupings, or indicating interaction」。
- 「Our recommendation is to **move color into the content area of your app, into the scroll view**.」
- iOS 26 之前常見的實心色 toolbar 與 tab bar「were bulky and letterboxed the content area」。現在改成：「Liquid Glass controls sit above the content layer and pick up your brand color dynamically」。
- **Slack 範例**：
  - tint 用在「sections with new information, badges to show unread messages, new message creation, and the selected state in the tab bar」。
  - 把原本的實心頂部 toolbar 色「moved… into the content area so it scrolls away」。
- **NYT Cooking**：logo 只在 Home tab 出現，而且「fades on scroll」。
- **Moonlitt**：整頁邊到邊的漸層色。
- **Crumbl**：粉彩色票延伸到 widget。
- 「Don't be afraid to use color in your app!… Exercise restraint — use it sparingly and with intention」。要有精修過的深色色票。

**Apple 自家 App（Music、Maps、Wallet、Fitness）**：官方 HIG 與上述影片**沒有逐 App 描述品牌色的分布**。只能引用的官方提及：
- Music 的 MiniPlayer 是 tab bar accessory（Tab bars §iOS）。
- Maps 在衛星模式改深色配色（Color）。
- Mail 的 VIP 用黃色圖示（Sidebars）。

其餘本次沒有實機截圖，**不寫推測**。

### 6.3 Tripline 現況對照

依 `DESIGN.md` 與 `css/tokens.css`，**未看實際畫面**：

- 語意三色已在 Phase 1（v2.55.88）退場，`--color-accent-2`／`-3` 收斂成同一個柔褐（`DESIGN.md` §非-POI 頁的分色，2026-07-26 更正註記）。目的地、角色、分區的 tone **仍在資料層計算，但視覺上沒有三色**。
- 全站不做 POI 照片（`DESIGN.md` §Material & Effects → Photos）。HIG 說的「內容層的顏色」，在 Tripline 沒有照片可以承擔。
- 選取樣式改成淡柔褐底＋`--color-selected-fg`（ADR-0013），不再是實心柔褐膠囊。
- 標題列是 ghost 按鈕，hover 才出現 `--color-accent-text`。
- 卡片是中性底（V3 方向）。

【推論】以上幾項疊加，就是擁有者說的「黑白比例太高」：**柔褐只剩選中狀態、主要按鈕與少數文字連結，內容層幾乎沒有顏色**。HIG 2026-09 的方向剛好是補這一塊：**顏色放回內容層**，而不是把 chrome 重新塗上柔褐（後者是 Toolbars、Color、Branding 三頁都反對的作法）。

另一個查到的落差：`tokens.css` 的 `@media (prefers-contrast: more)` 區塊（`:2310`）有焦點色與語意色的加強階，**沒有 `--color-accent-fill`／`--color-selected-fg` 的加強階**。HIG Color 要求自訂色「an increased contrast option for each variant」。

---

## 7. Web／PWA 與 Flutter 的實作慣例

### 7.1 Web 的玻璃

- 【網頁要求】`backdrop-filter`：「Baseline 2024 Newly available… Since September 2024」（[MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter)）。
  - 雷：父層有 `filter`、`opacity<1`、`mask`、`clip-path`、`mix-blend-mode` 或對應的 `will-change`，就會變成 backdrop root。子元素的模糊只作用在父層內，「a common source of confusion」。
- Tripline 已有 `.tp-glass` module（`tokens.css:2275`），加上 `--tabbar-*`、`--blur-glass` 兩條既有路徑，並有 `@supports not (backdrop-filter…)` 退回。**機制不缺，缺的是規則對齊**（第 8 節）。
- Web 做不到 Liquid Glass 的折射、鏡面高光與「依背景深淺翻轉前景色」。【推論】Web 版只模擬「regular 變體」：模糊＋高不透明底。不要模擬 clear 變體，因為 clear 依賴系統的動態遮罩，Web 上會讓文字對比不可控，WCAG 1.4.3 無法在 token 層算死。

### 7.2 對比與無障礙設定

| 項目 | 狀態 | 出處 |
|---|---|---|
| `prefers-reduced-transparency` | **實驗性、非 Baseline**。Chrome 118 起支援；Firefox 113 要開 flag；**Safari、iOS Safari 不支援**（`version_added: false`，[webkit.org/b/175497](https://webkit.org/b/175497)） | MDN；BCD `css/at-rules/media.json` |
| `prefers-contrast` | Baseline Widely available（2022-05 起）；Chrome 96、Firefox 101、Safari 14.1；值有 `no-preference`／`more`／`less`／`custom`，`custom` 對應 `forced-colors: active` | [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-contrast) |
| WCAG 1.4.3（AA） | 文字對比 ≥ 4.5:1 | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| WCAG 1.4.11（AA） | UI 元件與必要圖形對相鄰色 ≥ 3:1 | 同上 |
| WCAG 1.4.1（A） | 顏色不能是唯一的資訊手段 | 同上 |
| WCAG 2.4.11（AA） | 取得焦點的元件不能被作者內容完全遮住（浮動 tab bar、玻璃標題列要注意） | 同上 |
| WCAG 2.5.8（AA） | 點擊目標 ≥ 24×24 CSS px | [Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |

**對 Tripline 的影響**：
- iPhone 使用者在 iOS 開「降低透明度」時，PWA **拿不到** `prefers-reduced-transparency`。`tokens.css:2292` 與 `:2342` 的降級只會被 `prefers-contrast: more` 觸發。
- iOS 的「增加對比」是否對應 Safari 的 `prefers-contrast: more`：**本次沒有查到 WebKit 官方說明，未驗證**。
- 【推論】因此玻璃在**預設狀態**就要保證可讀，不能靠降級救。現有 `--tabbar-tint: rgba(255,255,255,0.42)`（`tokens.css:341`）偏透明，標籤對比要依最壞背景計算。

### 7.3 Flutter（Cupertino）對應元件

| iOS 慣例 | Flutter 元件 | 文件重點（api.flutter.dev） |
|---|---|---|
| navigation bar＋自動返回 chevron | [`CupertinoNavigationBar`](https://api.flutter.dev/flutter/cupertino/CupertinoNavigationBar-class.html) | 「The leading widget will automatically be a back chevron icon button (or a cancel button in case of a fullscreen dialog)」；背景不透明度非 1 時「it will produce a blurring effect」 |
| large title | [`CupertinoSliverNavigationBar`](https://api.flutter.dev/flutter/cupertino/CupertinoSliverNavigationBar-class.html) | iOS-11 式大標題，捲動收合；橫向固定收合 |
| 由下而上 sheet | [`showCupertinoSheet`](https://api.flutter.dev/flutter/cupertino/showCupertinoSheet.html)／[`CupertinoSheetRoute`](https://api.flutter.dev/flutter/cupertino/CupertinoSheetRoute-class.html) | 下滑關閉；`useNestedNavigation` 可在 sheet 內推頁。**本次讀到的說明沒有提 medium detent 或 grabber** |
| action sheet | [`CupertinoActionSheet`](https://api.flutter.dev/flutter/cupertino/CupertinoActionSheet-class.html) | 搭 `showCupertinoModalPopup`「sliding it up from the bottom」。與 iOS 26「從觸發元素長出」不同 |
| 實心／淡色按鈕 | [`CupertinoButton.filled`](https://api.flutter.dev/flutter/cupertino/CupertinoButton-class.html)／[`.tinted`](https://api.flutter.dev/flutter/cupertino/CupertinoButton/CupertinoButton.tinted.html) | tinted：「background color is derived from the CupertinoTheme's primaryColor + transparency. The foreground color is the… primaryColor」 |
| 長按選單 | [`CupertinoContextMenu`](https://api.flutter.dev/flutter/cupertino/CupertinoContextMenu-class.html) | — |
| accent | [`CupertinoThemeData.primaryColor`](https://api.flutter.dev/flutter/cupertino/CupertinoThemeData/primaryColor.html) | 「in iOS styling, the primaryColor is more sparsely used than in Material Design where the primaryColor can appear on non-interactive surfaces like the AppBar background」，與 HIG Branding 同義 |
| 增加對比 | [`MediaQueryData.highContrast`](https://api.flutter.dev/flutter/widgets/MediaQueryData/highContrast.html) | 「On iOS, this corresponds to the "Increase Contrast" setting」 |
| 降低透明度 | **沒有對應欄位** | [`AccessibilityFeatures`](https://api.flutter.dev/flutter/dart-ui/AccessibilityFeatures-class.html) 只有 accessibleNavigation、boldText、disableAnimations、highContrast、invertColors、onOffSwitchLabels、reduceMotion、autoPlay*、deterministicCursor、supportsAnnounce |
| Liquid Glass | **本次抓的 Cupertino 文件頁都沒提到 Liquid Glass** | — |

---

## 8. Tripline 建議

【owner 決策】「timeline editorial no-glass」「Inter」「柔褐受控 tint」「表單主要動作在標題列右側、手機也顯示文字」（#1559）都保留。下表標出哪些會碰到這些決策。新 layout 依 `AGENTS.md` 先過 prototype gate。

| # | 建議 | 依據 | 碰到 owner 決策？ | 需 prototype？ |
|---|---|---|---|---|
| T1 | **把柔褐搬進內容層**：行程詳情頂部加一塊會捲走的「行程 hero」（行程名、日期、目的地，`--color-accent-subtle`／`-bg` 漸層或色塊）。它在玻璃標題列下捲動，標題列本身維持中性。 | Branding 2026-09；WWDC26 251 Slack 範例 | 否（timeline 本體仍 no-glass、中性卡片） | **是** |
| T2 | 標題列、底部 tab bar 維持**中性材質＋單色圖示**，不塗柔褐底 | Toolbars「Reduce the use of toolbar backgrounds and tinted controls」；Color §Liquid Glass color | 否，符合現況 | 否 |
| T3 | **主要動作才用實心柔褐**（`--color-accent-fill`），每個畫面最多一顆，放標題列 trailing | Toolbars `.prominent`；Buttons「one or two per view」 | 否，符合 #1559 | 否 |
| T4 | 手機標題列「完成」可改**柔褐實心底的打勾**（`aria-label="完成"`）；「建立」「儲存」「送出」等沒有公認符號的動作**保留文字** | WWDC25 356；Icons（Done＝`checkmark`） | **是**：#1559 定「手機也顯示文字 label」。只有「完成」受影響，請 owner 決定 | 否（樣式變化） |
| T5 | 標題列的圖示鈕與文字鈕**分開成不同群組**（間距或分隔），不要出現「文字＋圖示看起來像同一顆」 | Toolbars「Keep actions with text labels separate」 | 否 | 否 |
| T6 | 返回鍵只用 chevron（`aria-label` 寫「返回〈上一頁〉」），不寫「返回」二字；`backLabelVisible` 的「‹ 上一頁名」維持在桌機 | Toolbars「don't use a text label that says Back」 | 否 | 否 |
| T7 | ⋯ 選單內至少三項；只有一兩項時直接放按鈕；破壞性項目放最後、紅字、二次確認；同組 icon 全有或全無 | Pull-down buttons；Menus 2026-06-08 | 否 | 否 |
| T8 | 由下而上的 sheet（帳號 sheet、InputModal 類）頂列統一：**左 ✕／取消、右 完成**；多步驟時左邊換成 ‹；三顆不同時出現；可調高度才放 grabber（`DESIGN.md` 已有此條） | Sheets 2026-03-24 | 否 | 視個案 |
| T9 | **補 accent 的提高對比階**：`prefers-contrast: more` 加 `--color-accent-fill`、`--color-selected-fg`、`--color-accent-text` 的加強值（淺色與深色各一） | Color「an increased contrast option for each variant」 | 否 | 否 |
| T10 | **玻璃的預設狀態就要可讀**：iOS Safari 拿不到 `prefers-reduced-transparency`。把 `--tabbar-tint` 的 alpha 依最壞背景重算，或對標籤加 vibrancy 等效的實底 | MDN／BCD；Meet Liquid Glass「Regular… works… over any content」 | 否 | 否 |
| T11 | 禁止玻璃疊玻璃：玻璃面上的按鈕改用 fill／透明度，不再包一層 `tp-glass` | Meet Liquid Glass「always avoid glass on glass」 | 否（D3 已由 #1690 處理側欄） | 否 |
| T12 | section header、Day 標籤考慮改 title-style 大小寫（`Day 1` 而非 `DAY 1`） | Adopting Liquid Glass §Organization and layout | **是**：大寫 eyebrow 是 Web editorial 風格（2026-11-14 P10／D9 已記為待選） | 否 |

**建議順序**：
- 先做 T9、T10、T5、T7（不動版面）。
- T1 是解決「黑白比例」的主力，走 prototype gate。
- T4、T12 請 owner 決定。

### 主色顯示區域與規則

對照 `DESIGN.md` 的 token：淺色文字用 `--color-accent-text`（`#8A6038`），選中前景用 `--color-selected-fg`（淺 `#6F4C2C`／深 `#D0A576`），實心底用 `--color-accent-fill`，淡底用 `-subtle`／`-bg`。

**✅ 柔褐「應該出現」的區域**

| # | 區域 | 呈現 | 來源 |
|---|---|---|---|
| C1 | **主要動作**（完成、建立、儲存、確認幣別） | `--color-accent-fill` 實心底＋白字或白色符號；每畫面 ≤1 顆（toolbar）、≤2 顆（內容區） | Buttons；Toolbars；Color「apply color to the background rather than to symbols or text」 |
| C2 | **選中狀態**：底部 tab、側欄主導覽、Day tab | `--color-accent-bg` 底＋`--color-selected-fg` 前景＋實心 icon（ADR-0013，現況） | Branding「an icon for the selected tab in a tab bar」 |
| C3 | **狀態指示**：分帳衝突數、未讀、「進行中」「今天」標記 | 柔褐小 badge 或圓點＋文字（不能只靠顏色） | Branding「badges for unread content」；Color §Inclusive |
| C4 | **內容層的品牌區塊**：行程 hero、行程卡的目的地色帶或封面漸層、空狀態插圖 | `-subtle`／`-bg` 淡底或漸層，放在**會捲動的內容裡**，不放在 bar 上 | Branding「moving it into the content layer」；WWDC26 251 |
| C5 | **內容裡的裝飾圖示與結構線**：時間軸節點與連接線、卡片類型 icon 圓底、Day eyebrow 的序號 | `aria-hidden` 裝飾可用 `--color-accent`；承載資訊的用 `-text` 深階 | `DESIGN.md` §Color Approach 例外條文 |
| C6 | **可互動文字**：連結、「從常去國家挑」這類文字鈕 | `--color-accent-text`；**非互動文字不要用柔褐** | Color「Avoid using the same color to mean different things」 |
| C7 | **焦點框** | `--color-focus-ring`（現況） | `DESIGN.md` §Focus Indicator |
| C8 | **空狀態** | 柔褐插圖或圖示＋一顆實心主要動作（「建立行程」） | 【推論】由 C1＋C4 組合；HIG 未逐條規定 |

**❌ 柔褐「不要出現」的區域**

| # | 區域 | 理由 |
|---|---|---|
| X1 | 標題列、底部 tab bar、側欄的**整片背景** | Toolbars「Reduce the use of toolbar backgrounds」；WWDC26 251 說實心色 bar「letterboxed the content」 |
| X2 | 標題列裡**每一顆**圖示都上柔褐 | Meet Liquid Glass「When every element is tinted, nothing stands out」 |
| X3 | 同一畫面多顆實心柔褐按鈕 | Color「Refrain from adding color to the background of multiple controls」 |
| X4 | 非互動的內文、標題用柔褐 | Color：與互動色混淆 |
| X5 | 破壞性動作用柔褐 | Buttons：破壞性＝系統紅（Tripline `--color-destructive`） |
| X6 | 玻璃面上再疊一層柔褐玻璃 | Meet Liquid Glass「avoid glass on glass」 |
| X7 | 資訊色（info）用柔褐 | `DESIGN.md` §Semantic Colors：info 用 systemBlue，避免與 CTA 混淆（現況） |

**通則**

1. **比例的目標**【推論】：讓「內容層的柔褐面積」大於「chrome 的柔褐面積」。chrome 只保留 C1、C2、C3 三種點狀用色。
2. **每個柔褐用法都要有意義**：主要、選中、狀態、品牌區塊、可互動，五選一。說不出屬於哪一類就不要上色。
3. **三種外觀都要過**：淺色、深色、提高對比（T9）。文字 ≥4.5:1、非文字 UI ≥3:1（WCAG 1.4.3、1.4.11）。
4. **顏色之外還要有第二訊號**：選中換實心 icon、狀態加文字（WCAG 1.4.1；HIG Color §Inclusive）。
5. **Day palette 例外不變**：10 色只用於地圖 polyline 與地圖卡片（`DESIGN.md` §Data Visualization 例外）。

---

## 9. 來源清單

### Apple HIG（2026-12-21 從 JSON 端點取得原文）

| 頁面 | 頁內最新 change log |
|---|---|
| [Materials](https://developer.apple.com/design/human-interface-guidelines/materials) | 2025-09-09 Updated guidance for Liquid Glass |
| [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) | 2025-12-16 Updated guidance for Liquid Glass |
| [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)（含原 Navigation bars，2025-06-09 併入） | 2025-12-16 |
| [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) | 2026-03-24 Updated guidance for button placement |
| [Color](https://developer.apple.com/design/human-interface-guidelines/color) | 2025-12-16 |
| [Branding](https://developer.apple.com/design/human-interface-guidelines/branding) | **2026-09-09** Refined guidance for using brand color |
| [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) | 2026-06-08 sidebar icon colors |
| [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | 2026-06-08 Updated terminology and art |
| [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) | 2026-06-08 menu item icons |
| [Pull-down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons) | 2022-09-14 |
| [Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views) | 2026-06-08 scroll edge effects |
| [Icons](https://developer.apple.com/design/human-interface-guidelines/icons) | 2025-06-09 Standard icons 表 |
| [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 2025-06-09 |
| [What's new](https://developer.apple.com/design/whats-new/) | 改版總表（iOS 27 週期：2026-06-08 起） |

### Apple Developer 文件

- [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
- [Applying Liquid Glass to custom views](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views)
- SwiftUI：[`Glass`](https://developer.apple.com/documentation/swiftui/glass)、[`glassEffect(_:in:)`](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:))、[`Glass.clear`](https://developer.apple.com/documentation/swiftui/glass/clear)、[`PrimitiveButtonStyle.glass`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glass)、[`.glassProminent`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glassprominent)、[`ButtonRole.confirm`](https://developer.apple.com/documentation/swiftui/buttonrole/confirm)、[`ButtonRole.close`](https://developer.apple.com/documentation/swiftui/buttonrole/close)、[`ToolbarSpacer`](https://developer.apple.com/documentation/swiftui/toolbarspacer)、[`sharedBackgroundVisibility(_:)`](https://developer.apple.com/documentation/swiftui/toolbarcontent/sharedbackgroundvisibility(_:))、[`ToolbarItemPlacement.confirmationAction`](https://developer.apple.com/documentation/swiftui/toolbaritemplacement/confirmationaction)、[`accessibilityReduceTransparency`](https://developer.apple.com/documentation/swiftui/environmentvalues/accessibilityreducetransparency)
- UIKit：[`UIBarButtonItem.Style.prominent`](https://developer.apple.com/documentation/uikit/uibarbuttonitem/style-swift.enum/prominent)、[`UIButton.Configuration.prominentGlass()`](https://developer.apple.com/documentation/uikit/uibutton/configuration-swift.struct/prominentglass())、[`backButtonDisplayMode`](https://developer.apple.com/documentation/uikit/uinavigationitem/backbuttondisplaymode-swift.property)

### WWDC 影片（逐字稿）

- WWDC25 [219 Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/)
- WWDC25 [356 Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/)
- WWDC25 [323 Build a SwiftUI app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/)
- WWDC25 [284 Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/)
- WWDC26 [251 Communicate your brand identity on iOS](https://developer.apple.com/videos/play/wwdc2026/251/)
- WWDC26 [269 What's new in SwiftUI](https://developer.apple.com/videos/play/wwdc2026/269/)
- WWDC26 [278 Modernize your UIKit app](https://developer.apple.com/videos/play/wwdc2026/278/)

### Web 與 Flutter

- MDN：[backdrop-filter](https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter)、[prefers-reduced-transparency](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-transparency)、[prefers-contrast](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-contrast)
- [mdn/browser-compat-data `css/at-rules/media.json`](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/media.json)（2026-12-21 main）
- W3C：[WCAG 2.2](https://www.w3.org/TR/WCAG22/)、[Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- api.flutter.dev：`CupertinoNavigationBar`、`CupertinoSliverNavigationBar`、`showCupertinoSheet`、`CupertinoSheetRoute`、`CupertinoActionSheet`、`CupertinoButton`（`.tinted`）、`CupertinoContextMenu`、`CupertinoThemeData.primaryColor`、`MediaQueryData.highContrast`、`AccessibilityFeatures`（連結見第 7.3 節）

### Repo

- `DESIGN.md`（§Palette、§Color Approach、§Material & Effects、§Page Titlebar、§Desktop Sidebar、§Compact Bottom Nav、§表單頁主要動作、§Modal Dialogs）
- `css/tokens.css:239,341,2275,2292,2310,2342`
- `docs/research/2026-11-14-desktop-hig-apple-web-flutter-parity.md`

### 未驗證（明確標記）

- **iOS 26／27 返回鍵是否顯示上一頁標題**：HIG、UIKit 文件、WWDC25 284／323／356 都沒寫。
- **iOS 27「Liquid Glass 滑桿」的範圍與行為**：只有 WWDC26 269 的一句話；HIG Materials 沒有改版。iOS 26.1「清透／染色」設定只查到新聞與 Apple 社群，沒有 support.apple.com 原文。
- **iOS 26 sheet 頂列是否一律變成圓形玻璃 ✕／✓**：只有圖片替代文字、UIKit「separate glass backgrounds」與「blue checkmark」的說法；HIG 正文仍寫 Cancel／Done 按鈕。
- **iOS 27 新 API 名稱**（`visibilityPriority`、`ToolbarOverflowMenu`、`topBarPinnedTrailing`、`toolbarMinimizeBehavior`、`Tab(role: .prominent)`、`prominentTabIdentifier`）：只出自影片逐字稿，沒有逐一在 API 文件頁核對。UIKit 影片提到旁白與畫面程式碼的名稱不一致。
- **Apple 自家 App 的品牌色分布**（Music、Maps、Wallet、Fitness）：官方沒有描述，本次沒有實機截圖。
- **iOS「增加對比」是否觸發 Safari 的 `prefers-contrast: more`**：沒有查到 WebKit 官方說明。
- **Flutter 是否有 Liquid Glass 元件或 sheet detent**：本次讀的 Cupertino 文件頁都沒有提到。沒有查 Flutter 的 release notes 或 GitHub issue。
- **Tripline 實際畫面**：沒看，「黑白比例」依擁有者描述與 token 判斷。
- HIG [Layout](https://developer.apple.com/design/human-interface-guidelines/layout)（2026-09-09）與 WWDC26「Principles of great design」本次**沒有讀**。
