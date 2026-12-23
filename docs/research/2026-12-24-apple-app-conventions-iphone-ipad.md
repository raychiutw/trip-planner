# Apple 內建 App 的慣用介面風格（iPhone／iPad，iOS 27／iPadOS 27）

日期：2026-12-24　　範圍：官方資料與模擬器實拍，未修改任何程式碼　　用途：供 Tripline App 與 Web 對齊，並檢查規格 [#1908](https://github.com/raychiutw/trip-planner/issues/1908)

**分類標籤**沿用 [2026-12-21 研究](2026-12-21-ios-liquid-glass-buttons-sheets-accent-color.md)：【網頁要求】【原生建議】【owner 決策】【推論】。該篇已寫過的玻璃使用範圍、按鈕樣式、點擊尺寸、主色規則、Web 降級，這裡不重述。

**證據種類**（每項主張後面標註）：
- 〔手冊〕Apple Support 使用手冊 27 版的操作步驟。按鈕圖示取自步驟裡的小圖。
- 〔手冊圖〕同一頁附的 App 畫面。這是 Apple 官方示意圖，可看出位置、形狀與顏色，**不能拿來量尺寸**。
- 〔HIG〕〔WWDC〕設計規範與影片逐字稿。
- 手冊頁面沒有標示更新日期，只標版本。以下全是 2026-12-24 抓取的 27 版英文頁。

---

## 1. 最重要的結論

1. **表單標題列是左 ✕、右 ✓，兩顆都是圓形圖示。** 行事曆、提醒事項、時鐘、聯絡人、地圖都這樣做。✓ 用 App 主色實底，✕ 是中性玻璃。
2. **「取消」在標題列幾乎都改成 ✕。** 郵件寫信有未存內容時也是 ✕，按下後才問要不要存草稿。抽查的手冊頁裡，只有照片編輯仍寫文字「Cancel」。
3. **「儲存／加入」多半也是 ✓，但不是全部。** 密碼 App 的「Save」就是藍色打勾；Safari 書籤、股市觀察名單等仍寫文字「Save」。
4. **搜尋欄的材質看位置。** 放在工具列用玻璃，放在內容裡用一般灰底。「全部搜尋欄都用玻璃」不是 Apple 的做法。
5. **iPhone 的搜尋優先放底部；iPad 多放右上或側欄頂部。** 有分頁列的 App，頁內搜尋放在標題下方，例如音樂的播放列表。
6. **搜尋中，欄位右邊會多一顆 ✕ 圓鈕用來離開。** 它和欄內的清除鈕是兩件事。
7. **iOS 27 改為「選單圖示少用、有目的才用」，同一組要嘛全有、要嘛全無。** 不再鼓勵每一項都配圖示。
8. **iOS 27 的標題列仍沒有整條底色，但捲動時的邊緣效果變得較不透明。** 系統也新增由使用者調整玻璃透明度的滑桿。

---

## 2. 標題列【原生建議】

### 2.1 各 App 實際用什麼

| App 與畫面 | 左 | 中 | 右 | 來源 |
|---|---|---|---|---|
| 行事曆：新增事件 | ✕ | 「事件／提醒事項」切換 | ✓ 紅底 | [手冊、圖][cal] |
| 提醒事項：詳細資訊 | ✕ | 「Details」置中 | ✓ 藍底 | [手冊、圖][rem] |
| 時鐘：加入鬧鐘 | ✕ | 「Add Alarm」置中 | ✓ 橘底 | [手冊、圖][alarm] |
| 地圖：地址詳細資訊 | ✕ | 「Details」置中 | ✓ 藍底 | [手冊、圖][mapsget] |
| 聯絡人：新增（iPad） | ✕ | 「New Contact」置中 | ✓ 藍底 | [手冊、圖][pcon] |
| 郵件：寫信 | ✕ | 無；主旨是下方大字 | ↑ 送出，藍底 | [手冊、圖][mailsend] |
| 密碼：新增密碼 | 未驗證 | 未驗證 | 「Save」是 ✓ 藍底 | [手冊小圖][pw] |
| 股市：加入觀察名單 | 無 | 置中 | 只有 ✓ | [手冊圖][watch] |
| 地圖：指南清單、選地圖樣式 | 依畫面不同 | 指南是靠左大標題 | 只有 ✕ | [指南圖][guides]、[地圖][mapsget] |
| 聯絡人：檢視卡片 | ‹ | 無 | 「Edit」文字膠囊 | [手冊圖][pcon] |
| 郵件：收件匣 | ‹ | 標題靠左，附副標題 | 「Select」文字膠囊、… 分開 | [手冊圖][filter] |

### 2.2 歸納

- **返回**：多數只有 ‹ 圓鈕。例外是行事曆，月檢視顯示「‹ 2026」、日檢視顯示「‹ April」，因為上一層名稱有定位作用（[月檢視圖][month]）。這補上 12-21 研究「返回鍵是否帶文字」的未知項。
- **✕ 與「取消」**：HIG 的 Sheets 仍以 Cancel／Close 稱呼左側按鈕，實際 App 畫成 ✕（[Sheets][sheets]，2026-03-24）。有兩種用途：
  - 旁邊有 ✓：✕ 代表不存檔離開。
  - 單獨一顆：純粹關閉，沒有東西會遺失。
- **有未存內容時**：按 ✕ 後才詢問。郵件會出現「Save Draft」選項（[手冊][draft]）；HIG 也以此為 action sheet 範例（[Action sheets][as]）。
- **仍用文字「取消」的地方**：
  - 照片編輯：手冊寫 Done 與 Cancel，取消後再按「Discard Changes」（[手冊][photoedit]）。
  - 地圖離線下載：底部並排「Cancel」「Download」膠囊（[手冊圖][offline]）。
  - 警告視窗：HIG 規定一律寫 Cancel（[Alerts][alerts]，2024-02-02）。
- **「儲存／加入」**：
  - 341 頁 iPhone 手冊中，86 頁用「Done」圖示鈕，13 頁寫文字 Save、13 頁寫文字 Done。這是依關鍵字挑出的內建 App 頁面，不是全書統計。
  - 文字 Save 的例子：[Safari 書籤][bookmark]、[股市建立觀察名單][watch]、[語音備忘錄新增檔案夾][voice]、[離線地圖改名][offline]。手冊沒有附這些畫面，**按鈕位置與形狀未驗證**；命名這類小輸入框可能是警告視窗，不是標題列。
  - 【推論】送出「目前這張表單」用 ✓；沒有公認符號的動作才用文字。
- **文字與圖示不共用一塊玻璃**：Edit、Select 自成一顆（[Toolbars][toolbars]，2025-12-16）。
- **標題位置有三種**：
  - 視窗、設定的子頁、檔案的檔案夾：置中小標題。
  - 根頁與內容清單：靠左大標題，在按鈕下方，例如提醒事項清單、檔案的瀏覽、音樂。
  - 需要副標題時：靠左小標題，緊接返回鈕，例如郵件收件匣、日記捲動後（[圖][journal]）。
- **新增按鈕**：提醒事項、日記放右下角，用清單或 App 顏色的實底圓鈕；行事曆放右上（[提醒事項圖][remget]、[月檢視圖][month]）。兩種都存在。

---

## 3. 搜尋【原生建議】

### 3.1 各 App 的位置

| App | iPhone | iPad | 來源 |
|---|---|---|---|
| 設定 | 底部欄位 | 側欄頂部 | [iPhone][set]、[iPad][pset] |
| 郵件 | 底部；空間不足時縮成按鈕 | 右上；結果在清單欄 | [iPhone][mailsearch]、[iPad][pmail] |
| 備忘錄 | 底部工具列 | 右側工具列 | [Search fields][sf]；手冊只寫按搜尋鈕 |
| 聯絡人 | 清單底部 | 右上 | [iPhone][con]、[iPad][pcon2] |
| 訊息、天氣 | 底部 | 本次未查 | [訊息][msg]、[天氣][weather] |
| 行事曆 | 右上放大鏡 | 右上欄位 | [iPhone][calsearch]、[iPad 圖][pcal] |
| 提醒事項 | 右上放大鏡 | 右上欄位 | [iPhone][remsearch]、[iPad 圖][prem] |
| 地圖 | 底部面板的頂端 | 左側浮動面板的頂端 | [iPhone][place]、[iPad][pplace] |
| 檔案 | 標題下方，灰底 | 按搜尋鈕展開 | [iPhone 圖][files]、[iPad][pfiles] |
| 音樂 | 搜尋分頁；資料庫另有頁內欄位 | 側欄項目，欄位在內容頂部 | [iPhone 圖][music]、[iPad][pmusic] |
| 照片 | 分頁列右側獨立圓鈕 | 本次未查 | [相簿圖][albums]、[搜尋][photosearch] |

- 沒有單一標準位置，選擇依據是「怎麼導覽」和「搜尋範圍多大」（WWDC26「[Design intuitive search experiences][w292]」）。
- 底部已被佔用時才放上方。股市的底部有面板，所以搜尋在上方（同上）。

### 3.2 外觀與行為

- **形狀**：全部是膠囊，左側放大鏡，右側常有麥克風。
- **材質**：WWDC26 明說，工具列上用玻璃，內容捲動區用一般內容樣式（[292][w292]）。音樂「Search Playlists」、檔案「Search」都是灰底膠囊，與畫面相符。
- **清除**：有文字才出現，在欄位內（同上）；[檔案手冊][filesfind] 稱它為開始新的搜尋。
- **離開搜尋**：欄位右側出現 ✕ 圓鈕。郵件、訊息、設定、照片、地圖都有。文件仍叫它 Cancel，畫面已不是文字。
- **送出**：用鍵盤的搜尋鍵，欄位旁沒有搜尋按鈕。建議邊打邊出結果（[Search fields][sf]）。
- **範圍切換（scope bar）**：
  - 郵件在結果上方放「All Mailboxes／Current Mailbox」。
  - 照片放「Photos／Collections」，音樂分 Apple Music／資料庫，檔案可選位置或標籤。
  - 預設用較大的範圍，再讓人縮小（同上）。
- **篩選**：
  - 郵件的篩選鈕在**左下**，啟用時變藍並寫出「Filtered by…」；搜尋在右下（[圖][filter]）。
  - 地圖把類別做成搜尋欄下方的橫向標籤（[圖][mapsget]）。
  - 沒有查到「篩選固定在搜尋欄右側」的通則。
- **iPad 建議**：最近搜尋可用選單呈現；空間不足時欄位縮成按鈕（[292][w292]）。

### 3.3 iOS 27 的搜尋分頁

- HIG 於 2026-06-08 改寫，分成兩種（[Search fields][sf]）：
  - **一般分頁**：和其他分頁同一塊玻璃，點進探索頁。Apple TV 屬於這種；手冊的 iOS 27 音樂畫面也是這樣。
  - **按鈕外觀**：獨立一顆，點了直接出鍵盤，結束後回到原分頁。電話是官方例子。
- 開發上可把任一分頁設為突出分頁，不限搜尋（WWDC26「[Modernize your UIKit app][w278]」）。

---

## 4. 選單【原生建議】

- **上排快捷**：中型是三項，圖示加短字；小型是四項，只有圖示。官方例子是備忘錄的掃描、鎖定、釘選（[Menus][menus]）。
- **分組**：用分隔線。Safari 頁面選單分成閱讀器、分享與書籤、頁面工具、延伸功能（[圖][bookmark]）；檔案的「…」依操作、檢視、排序、檢視選項分組（[手冊][files]）。
- **長度**：長按選單一般不超過約三組，項目要少（[Context menus][cm]，2023-12-05）。
- **圖示（iOS 27 修訂）**：
  - 2026-06-08 改為節制使用，用在常見動作、主要功能、檔案位置等。找不到清楚的圖示就不放（[Menus][menus]）。
  - 同一組全部有或全部沒有。
  - iPadOS 選單列預設只留少數圖示，影片說的是「某些情境」（[278][w278]）。**iPhone 的「…」是否自動隱藏圖示：未驗證**；手冊的 Safari、音樂選單仍有圖示。
- **刪除**：
  - 放選單最後，紅字（[Context menus][cm]）。
  - 選了之後再確認：iPhone 用 action sheet，iPad 用 popover（[Pull-down buttons][pd]）。
  - 不一定都在選單。行事曆、聯絡人把刪除放在詳細頁最下方；提醒事項清單則在「…」裡（[行事曆][pcal2]、[聯絡人][con]、[清單][remlist]）。
- **長按與「…」的關係**：
  - 規則是長按裡有的，主介面也要找得到，**不是**兩份必須相同（[Context menus][cm]）。
  - 檔案的長按管「這個檔案」，「…」管「這個檔案夾」（[手冊][filesorg]）。
- **不可用的項目**：長按選單直接隱藏；一般選單則變淡，讓人知道有這功能（[Context menus][cm]、[Menus][menus]）。
- **iOS 27 新增**：選單在有相關內容時，系統會自動加「Ask Siri」（[278][w278]）。

---

## 5. 點選項目怎麼開【原生建議】

| 工作 | iPhone | iPad | 來源 |
|---|---|---|---|
| 行事曆：新增事件 | 接近全高的底部視窗 | 靠近 ＋ 的浮動視窗，底下行事曆仍看得到 | [iPhone][cal]、[iPad][pcal] |
| 行事曆：看事件 | 點事件開詳細資訊；推進或視窗**未驗證** | 日檢視在右欄顯示，右上「Edit」 | [iPhone][cal]、[iPad 圖][pcal2] |
| 行事曆：編輯事件 | 詳細資訊按「Edit」，完成按 ✓ | 同左；視窗種類**未驗證** | 同上 |
| 提醒事項：詳細資訊 | 接近全高的底部視窗 | 浮動視窗（App 內見 §10.2） | [iPhone][rem]、[iPad][pcal] |
| 聯絡人：新增 | ✓ 完成；視窗種類未拍到 | 置中視窗，底下變暗，**有拖曳把手** | [iPhone][con]、[iPad 圖][pcon] |
| 聯絡人：編輯 | 卡片按「Edit」，整頁，左 ✕ 右 ✓（§10.2） | 未拍到 | [iPhone][conedit]、[iPad][pconedit] |
| 聯絡人：分享欄位 | 未驗證 | 有箭頭的 popover | [圖][pcon] |
| 地圖：地點卡、路線 | 可拉動的底部面板，有把手，半高時是玻璃 | 左側浮動面板，地圖仍可操作 | [iPhone 圖][mapsget]、[iPad 圖][pplace] |
| 郵件：寫信 | 只有全高 | 手冊圖是全螢幕；HIG 說會開新視窗 | [Sheets][sheets]、[圖][psend]、[Windows][win] |
| 設定、檔案 | 推進頁 | 側欄加內容 | [iPad 圖][pset] |

- **medium／large 與把手**：內容可以先看一半再展開才給 medium；打字為主的只用全高。可調高度才放把手（[Sheets][sheets]）。行事曆、提醒事項、時鐘的表單圖都**沒有**把手，郵件與地圖有；iPad 的新增聯絡人視窗也有。
- **全螢幕**：留給影片、照片或多步驟編輯（[Modality][modal]，2023-12-05）。
- **iPad**：視窗優先用 page／form sheet（[Sheets][sheets]）；看清單又看內容用分割畫面（[Split views][sv]，2025-06-09）。inspector 用在補充目前選取的內容；本次沒有找到這幾個 App 使用 inspector 的手冊證據。
- **一次一個視窗**：同 12-21 研究 §5.1。
- **行內直接編輯**：
  - 提醒事項直接點項目打字，ⓘ 才開完整欄位；區段名稱也能直接點來改（[加入細節][remdetail]、[清單][remlist]、[購物清單][grocery]）。
  - 行事曆長按事件拖曳，可直接改時間或長度（[手冊][cal]）。
  - 備忘錄直接編輯內文。

---

## 6. 日期、清單與儲存【原生建議】

| 項目 | Apple 做法 | 來源 |
|---|---|---|
| 日期與時間欄位 | 行事曆 iPhone：同一列兩個灰色膠囊，日期與時間分開點，在欄位下方展開（§10.2）。iPad 收成一列摘要 | [iPhone 圖][cal]、[iPad 圖][pcal] |
| 時間滾輪 | 時鐘直接放在表單頂部；提醒事項在「時間」那列下方展開，不換頁 | [時鐘圖][alarm]、[iPad 圖][pcal] |
| 選擇器原則 | 放在欄位旁或下方，避免切換畫面；分鐘可改 5 或 15 分間隔 | [Pickers][pick]（2023-06-05） |
| 清單列 | 會進下一層的列右側有 ›；數量或目前值在 › 左邊 | [提醒事項圖][remget] |
| 直接排序 | 提醒事項、天氣長按後拖曳，不必進編輯模式 | [清單][remlist]、[天氣][weather] |
| 編輯模式排序 | 世界時鐘、郵件信箱、釘選清單按 Edit 後拖右側把手，✓ 結束 | [時鐘][clock]、[信箱][mailbox] |
| 左滑 | 提醒事項、備忘錄、鬧鐘是刪除；郵件左滑到底直接執行最右側動作 | [提醒事項][remdel]、[備忘錄][notedel]、[信箱][mailbox] |
| 右滑 | 正向動作：提醒事項縮排、清單釘選、日記書籤 | [清單][remlist]、[多份清單][multi]、[日記][journal] |
| 刪除確認 | **能復原就不問**：提醒事項與備忘錄先進「最近刪除」30 天，在那裡永久刪除才再按一次。**不能復原就問**：聯絡人要按兩次 | [提醒事項][remdel]、[備忘錄][notedel]、[聯絡人][con] |
| 明確儲存 | 行事曆、提醒事項、鬧鐘、聯絡人：✕ 放棄、✓ 生效 | §2.1 |
| 直接生效 | 設定的開關、提醒事項清單內打勾沒有儲存步驟。備忘錄的 ✓ 在手冊寫成「儲存筆記」，中途離開是否保留手冊未說明 | [備忘錄][notecreate] |

---

## 7. iPad 特有【原生建議】

- **分頁列在上方**，可切換成側欄。音樂就是這樣，兩者內容都能自訂（[Tab bars][tabs]，2026-06-08；[手冊][pmusiccus]）。
- **側欄優先給內容多的 App**：設定、提醒事項、備忘錄、郵件。側欄最多兩層，更深就加中間清單欄（[Sidebars][side]，2026-06-08）。
- **標題**：不和 iPhone 視窗一樣置中。提醒事項、行事曆的大標題靠左，在按鈕下方；視窗內標題仍置中（[提醒事項圖][prem]、[聯絡人圖][pcon]）。
- **視窗控制鈕**在左上角，會佔到標題列。App 按鈕要往內讓開（[Windows][win]，2025-06-09）。
- **縮放**：不看裝置種類或方向，只看可用空間（[278][w278]）。縮窄後，備忘錄與郵件把搜尋移到清單欄上方（[Search fields][sf]）。
- **工具列放不下**：系統自動收進選單，可指定哪些優先留下（WWDC26「[What's new in SwiftUI][w269]」）。

---

## 8. 底色與透明度【原生建議】

- **分組表單**：淺灰底、白色圓角卡片。設定、行事曆表單、提醒事項首頁、檔案的瀏覽都是（[設定圖][pset]、[行事曆圖][cal]、[提醒事項圖][remget]）。
- **單純清單或文件**：直接白底、沒有卡片。提醒事項的單一清單、郵件、檔案夾內容屬於這種（[提醒事項圖][remget]、[郵件圖][filter]）。
- **半高視窗**透出後方內容，拉高後變不透明；地圖的路線與搜尋畫面可對照（[圖][mapsget]）。
- **標題列**：沒有整條色塊或分隔線，按鈕各自有玻璃底。HIG 建議減少自訂工具列底色，需要區隔時改用 scroll edge effect（[Toolbars][toolbars]、[Layout][layout] 2026-09-09）。
- **iOS 27 的變動**：
  - 自動樣式有了新外觀，不再是在 soft 與 hard 之間切換；以前指定 soft 的 App 要重新檢查（[278][w278]）。
  - 頂部按鈕多、有玻璃外的文字、或有固定表頭時，自動樣式會更不透明（[Scroll views][scroll]，2026-06-08）。
  - 標題列可在捲動時收起，由系統決定時機（[278][w278]）。
  - Liquid Glass 滑桿從最透明到完全著色（[iOS 27 新功能][new27]）。這補上 12-21 研究未能確認的滑桿範圍。
- 【推論】Web 無法讀到使用者的滑桿設定，頂部漸層宜偏不透明，不要只靠淡淡的模糊。

---

## 9. 與 #1908 對照

【owner 決策】#1908 的內容已由擁有者於 2026-12-24 同意。下表只指出和 Apple 的差異，要不要改由擁有者決定。

| # | 項目 | Apple 做法 | #1908 目前寫法 | 結果 | 建議 |
|---|---|---|---|---|---|
| 1 | 表單左上 | ✕ 圓鈕 | 有未存內容時用「取消」文字膠囊 | **衝突** | 改 ✕，無障礙名稱仍叫「取消」；有未存內容才跳確認 |
| 2 | 儲存、加入、建立 | 主要是 ✓；部分小輸入仍是文字 | 一律文字膠囊 | **多半衝突** | 送出整張表單改 ✓，無障礙名稱寫實際動作 |
| 3 | 移動、複製 | 沒有清楚符號就用文字 | 文字膠囊 | 一致 | 保留文字 |
| 4 | 完成 | ✓ 圓形，主色實底 | 柔褐圓形打勾 | 一致 | 保留；柔褐等同各 App 自己的主色 |
| 5 | 桌機「完成」 | Mac 用醒目文字鈕（[356][w356]） | 文字，改膠囊 | 一致 | 保留 |
| 6 | 自動儲存的視窗 | 沒有東西可放棄時只放一顆：股市只有 ✓，選地圖樣式只有 ✕ | 左 ✕，右 ✓ | **衝突** | 只留一顆；兩顆並存會讓人以為 ✕ 是放棄修改 |
| 7 | 搜尋欄材質 | 工具列用玻璃，內容裡用灰底 | 全部玻璃，已註明是例外 | **衝突** | 標題列或底部的用玻璃；標題下方、視窗內的用灰底膠囊 |
| 8 | 搜尋欄位置（手機） | 有分頁列的 App，頁內搜尋在標題下方 | 行程清單常駐；沒寫確切位置 | 大致一致 | 寫明在標題下方 |
| 9 | 搜尋欄位置（iPad） | 搜尋清單放側欄頂部；跨欄搜尋放右上 | 沒寫 | **缺漏** | 行程過濾放側欄頂部；探索放右上或內容頂部 |
| 10 | 離開搜尋 | 欄位右側 ✕ 圓鈕 | 只有清除鈕 | **缺漏** | 補上，和清除分開 |
| 11 | 搜尋鈕、清除鈕、膠囊 | 鍵盤送出、有字才清除、膠囊 | 相同 | 一致 | 保留 |
| 12 | 篩選位置 | 郵件在左下；地圖用標籤 | 搜尋欄右側玻璃圓鈕 | 不同，無通則 | 可保留；聚焦時右側要讓給 ✕，並學郵件寫出篩選內容 |
| 13 | 選單圖示 | 節制；同組全有或全無 | 每項都有圖示 | **與 iOS 27 衝突** | 常用動作的組保留；「上移一格」這類找不到清楚符號的組整組不放 |
| 14 | 選單長度 | 長按約三組以內 | 行程選單上排加四組，停留點四組 | **衝突**（長按時） | 長按只留最常用；完整項目放「…」 |
| 15 | 長按與「…」 | 長按的項目要能在別處找到，不必相同 | 同一份選單 | 不同 | 改成長按是「…」的子集 |
| 16 | 上排三項快捷 | 備忘錄有同樣做法 | 分享、共編、健檢 | 一致 | 保留 |
| 17 | 刪除 | 選單最後、紅字，或詳細頁最下方；之後確認 | 兩處都有 | 一致 | 補寫確認方式；若能復原則可不問 |
| 18 | 沒有權限的項目 | 長按隱藏；一般選單暫時不可用則變淡 | 不出現 | 大致一致 | 沒權限就隱藏；暫時不能用則變淡 |
| 19 | 手機編輯停留點 | 新增事件、提醒事項詳細資訊用底部視窗 | 底部視窗 | 一致 | 用接近全高；欄位多，不要停在半高 |
| 20 | iPad 編輯停留點 | 聯絡人新增用置中視窗；行事曆用浮動視窗保留背景 | 置中視窗 | 一致 | 保留；想邊看時間軸，可參考行事曆 |
| 21 | 拖曳把手 | 可調高度才放 | 底部視窗都有把手 | **部分衝突** | 固定全高的表單拿掉把手，仍可下拉關閉 |
| 22 | 新增行程、停留點 | 行事曆新增事件用視窗 | 整頁 | 不同 | 欄位多可保留整頁；若是模態整頁，左上用 ✕ 而非 ‹ |
| 23 | 選日期、時間（手機） | 欄位列內的膠囊；滾輪在欄位下方或表單內 | 底部選擇器 | **部分衝突** | HIG 允許放在底部，但視窗內的表單以欄位下方展開較合適，不要多蓋一層視窗 |
| 24 | 標題位置 | 視窗置中；根頁、清單靠左大標題 | 手機整頁一律置中 | **部分衝突** | 行程清單、收藏等根頁用靠左大標題；子頁置中 |
| 25 | iPad 標題 | 靠左，在按鈕下方 | 整頁靠左 | 一致 | 保留；視窗內置中 |
| 26 | 標題列底色 | 透明，邊緣效果在 iOS 27 更不透明 | 透明加漸層遮蔽 | 一致 | 漸層加強到標題清楚可讀 |
| 27 | 排序 | 長按直接拖，另有把手模式 | 另有整頁排序模式 | 一致 | 時間軸也支援長按拖曳；要和長按選單分清楚 |

**建議先請擁有者決定**：1、2、6、7、13、14。其餘可在原型階段調整。

【網頁要求】✕ 與 ✓ 只有圖示，Web 必須有可辨識名稱，例如 `aria-label="取消"`、`aria-label="儲存"`（[WCAG 2.2 SC 4.1.2](https://www.w3.org/TR/WCAG22/#name-role-value)）。

---

## 10. 實機畫面（模擬器，iOS 26.3／iPadOS 26.3）

2026-12-24 用 XCUITest 操作 Apple 內建 App，讀出按鈕名稱、位置與尺寸，並逐張看截圖。機型是 iPhone 17（402×874pt）與 iPad Pro 11 吋直向（834×1210pt），繁體中文、淺色。

**限制**：這台電腦沒有 iOS 27 模擬器。以下只證明 26.3 的樣子；27 的差異仍以前面各節的官方來源為準。截圖含 Apple 的畫面，不放進公開 repo。

### 10.1 尺寸

| 元件 | 讀到的值 |
|---|---|
| 返回 ‹ | 44×44pt |
| 標題列 ✕、✓、… | 可點元素 36×36pt；從像素量，看得到的圓約 44pt |
| 文字「編輯」 | 可點元素 58×36pt，外面包一顆膠囊 |
| 底部工具列搜尋欄 | 高 38pt；聯絡人寬 276pt，設定寬 336pt |
| 標題下方搜尋欄（檔案） | 370×44pt，灰底膠囊 |
| 地圖面板搜尋欄 | 未聚焦 42pt，聚焦 44pt；右側離開鈕 44×44pt |
| iPad 右上搜尋欄 | 高 44pt，寬 150–280pt |
| 設定清單列 | 高 52pt |

### 10.2 畫面

| App 與畫面 | 看到的做法 |
|---|---|
| 行事曆：新增 | 接近全高的底部視窗，沒有把手。✕、置中「新增」、✓。沒填標題時 ✓ 是灰色，填了變紅底 |
| 行事曆：有內容時按 ✕ | 從 ✕ 的位置展開小視窗：「確定要捨棄新的行程嗎？」，只有一顆紅字「捨棄所作更動」。點旁邊就回到編輯 |
| 行事曆：日期、時間 | 點日期膠囊，月曆在那一列下方展開；點時間膠囊，滾輪在同一位置展開。都沒有另開視窗，選中的膠囊文字變主色 |
| 行事曆：長按事件 | 橫向小選單：剪下、拷貝、刪除、複製；事件兩端出現把手，可拖曳改時間 |
| 提醒事項：詳細資訊（iPhone） | 接近全高的底部視窗，沒有把手。✕、置中標題、✓ |
| 提醒事項：詳細資訊（iPad） | 從 ⓘ 旁展開的浮動視窗，寬 333pt，內容相同 |
| 提醒事項：長按一筆 | 上排兩項快捷「詳細資訊、刪除」，下面四組。每一項都有圖示 |
| 提醒事項：輸入中 | 直接在清單裡打字；標題列多出 ✓，與「…」分開 |
| 聯絡人：檢視（iPhone） | ‹ 與文字「編輯」膠囊 |
| 聯絡人：編輯（iPhone） | 整頁，不是底部視窗。左 ✕、右 ✓，還沒改動時 ✓ 是灰色。「刪除聯絡人」在最下方，紅字 |
| 聯絡人：新增（iPad） | 置中視窗，寬 580pt，底下變暗。✕、置中標題、✓ |
| 聯絡人：長按（iPad） | 四組：訊息與郵件、拷貝與分享、設定成我的名片、刪除（紅字） |
| 檔案：「…」 | 三組：操作、檢視方式、排序。**前兩組有圖示，排序那組整組沒有** |
| 地圖：搜尋中 | 欄位右側出現獨立的 ✕ 圓鈕 |
| 地圖：地點卡 | 有把手的底部面板，左上分享、右上 ✕；iPad 是左側浮動面板 |

### 10.3 補上的答案

- 聯絡人編輯在 iPhone 是整頁加 ✕／✓，所以「整頁」也可以用 ✕，不一定要 ‹。
- 按 ✕ 後的確認從按鈕位置展開，只列出捨棄。
- 日期與時間在欄位下方展開。
- 長按選單實際有到四組的例子（提醒事項、聯絡人），所以「約三組」是建議，不是硬性上限。

---

## 11. 未驗證

- iOS 27 的實際外觀：捲動邊緣效果、選單圖示是否自動隱藏、玻璃滑桿。
- 行事曆事件的詳細資訊與編輯：自動操作沒有成功打開，仍不知道是視窗還是推進頁。
- 文字「Save」：Safari 書籤、股市觀察名單、離線地圖等畫面的實際位置與形狀。
- 照片編輯的 Done／Cancel：手冊寫文字，沒有附圖。
- 備忘錄、郵件：模擬器沒有這兩個 App。

[cal]: https://support.apple.com/guide/iphone/create-and-edit-events-in-calendar-iph3d110f84/27/ios/27
[calsearch]: https://support.apple.com/guide/iphone/search-for-events-iph2c9ef44ad/27/ios/27
[month]: https://support.apple.com/guide/iphone/change-how-you-view-events-iphfd1054569/27/ios/27
[rem]: https://support.apple.com/guide/iphone/create-reminders-iph88463e18/27/ios/27
[remget]: https://support.apple.com/guide/iphone/get-started-with-reminders-iphc7880ecd6/27/ios/27
[remsearch]: https://support.apple.com/guide/iphone/search-your-lists-iphd82e33605/27/ios/27
[remlist]: https://support.apple.com/guide/iphone/edit-and-organize-a-list-iph82596cb20/27/ios/27
[remdetail]: https://support.apple.com/guide/iphone/add-details-iphec7a1de82/27/ios/27
[remdel]: https://support.apple.com/guide/iphone/delete-and-recover-reminders-iph51b488c05/27/ios/27
[grocery]: https://support.apple.com/guide/iphone/make-a-grocery-list-iph80ba26e1f/27/ios/27
[multi]: https://support.apple.com/guide/iphone/organize-multiple-lists-iph2c6cf708e/27/ios/27
[alarm]: https://support.apple.com/guide/iphone/set-an-alarm-iph2909d3a74/27/ios/27
[clock]: https://support.apple.com/guide/iphone/see-the-world-clock-iph1ac0b4af/27/ios/27
[con]: https://support.apple.com/guide/iphone/add-and-use-contact-information-iph3e0ca2db/27/ios/27
[conedit]: https://support.apple.com/guide/iphone/edit-contacts-iph89a9c71d8/27/ios/27
[mapsget]: https://support.apple.com/guide/iphone/get-started-with-maps-iph6ef6ef377/27/ios/27
[place]: https://support.apple.com/guide/iphone/get-information-about-places-iph8c9c2528b/27/ios/27
[guides]: https://support.apple.com/guide/iphone/organize-places-with-custom-guides-iph0a53d4d7f/27/ios/27
[offline]: https://support.apple.com/guide/iphone/download-offline-maps-iphcfb5f5bc6/27/ios/27
[mailsend]: https://support.apple.com/guide/iphone/send-email-iph742b6abb1/27/ios/27
[mailsearch]: https://support.apple.com/guide/iphone/search-for-email-iphb2eab8035/27/ios/27
[draft]: https://support.apple.com/guide/iphone/save-an-email-draft-iph37c056e7/27/ios/27
[filter]: https://support.apple.com/guide/iphone/filter-emails-iph057d5e515/27/ios/27
[mailbox]: https://support.apple.com/guide/iphone/organize-email-in-mailboxes-iph376ef8aa3/27/ios/27
[notecreate]: https://support.apple.com/guide/iphone/create-and-format-notes-iph1ac0b3a2/27/ios/27
[notedel]: https://support.apple.com/guide/iphone/delete-and-recover-notes-iph904eee369/27/ios/27
[set]: https://support.apple.com/guide/iphone/find-settings-iph079e1fe9d/27/ios/27
[files]: https://support.apple.com/guide/iphone/modify-files-and-folders-iphc61044c11/27/ios/27
[filesfind]: https://support.apple.com/guide/iphone/find-and-view-files-and-folders-iphe4bff8827/27/ios/27
[filesorg]: https://support.apple.com/guide/iphone/organize-files-and-folders-iphab82e0798/27/ios/27
[music]: https://support.apple.com/guide/iphone/get-started-with-music-iph850be8527/27/ios/27
[msg]: https://support.apple.com/guide/iphone/search-iph17c111fb6/27/ios/27
[weather]: https://support.apple.com/guide/iphone/check-the-weather-in-other-locations-ipha39110aad/27/ios/27
[journal]: https://support.apple.com/guide/iphone/view-and-search-journal-entries-iph6257be047/27/ios/27
[photosearch]: https://support.apple.com/guide/iphone/search-for-photos-and-videos-iph392d77d5f/27/ios/27
[photoedit]: https://support.apple.com/guide/iphone/edit-photos-and-videos-iphb08064d57/27/ios/27
[albums]: https://support.apple.com/guide/iphone/create-and-work-with-photo-albums-iphc0fc668ab/27/ios/27
[pw]: https://support.apple.com/guide/iphone/create-a-password-for-a-website-or-app-iph4ebb320ea/27/ios/27
[watch]: https://support.apple.com/guide/iphone/manage-watchlists-iph4fff7afb5/27/ios/27
[bookmark]: https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/27/ios/27
[voice]: https://support.apple.com/guide/iphone/organize-recordings-iph73bfaba07/27/ios/27
[new27]: https://support.apple.com/guide/iphone/whats-new-in-ios-27-iphfed2c4091/27/ios/27
[pcal]: https://support.apple.com/guide/ipad/get-started-with-calendar-ipad99d9847f/27/ipados/27
[pcal2]: https://support.apple.com/guide/ipad/create-and-edit-events-in-calendar-ipadafeefacf/27/ipados/27
[pcon]: https://support.apple.com/guide/ipad/get-started-with-contacts-ipad99df09b7/27/ipados/27
[pcon2]: https://support.apple.com/guide/ipad/add-and-use-contact-information-ipade9c38f9a/27/ipados/27
[pconedit]: https://support.apple.com/guide/ipad/edit-contacts-ipad91801c48/27/ipados/27
[prem]: https://support.apple.com/guide/ipad/get-started-with-reminders-ipadbb76bb3f/27/ipados/27
[pset]: https://support.apple.com/guide/ipad/find-settings-ipadba23b9b4/27/ipados/27
[pmail]: https://support.apple.com/guide/ipad/search-for-email-ipadedcc14e6/27/ipados/27
[psend]: https://support.apple.com/guide/ipad/send-email-ipad99a3f013/27/ipados/27
[pplace]: https://support.apple.com/guide/ipad/get-information-about-places-ipad58171d60/27/ipados/27
[pfiles]: https://support.apple.com/guide/ipad/find-and-view-files-and-folders-ipadb3b759ed/27/ipados/27
[pmusic]: https://support.apple.com/guide/ipad/search-for-music-ipad9f012e62/27/ipados/27
[pmusiccus]: https://support.apple.com/guide/ipad/customize-music-ipad5fc2cef3/27/ipados/27
[toolbars]: https://developer.apple.com/design/human-interface-guidelines/toolbars
[sheets]: https://developer.apple.com/design/human-interface-guidelines/sheets
[sf]: https://developer.apple.com/design/human-interface-guidelines/search-fields
[menus]: https://developer.apple.com/design/human-interface-guidelines/menus
[cm]: https://developer.apple.com/design/human-interface-guidelines/context-menus
[pd]: https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons
[as]: https://developer.apple.com/design/human-interface-guidelines/action-sheets
[alerts]: https://developer.apple.com/design/human-interface-guidelines/alerts
[modal]: https://developer.apple.com/design/human-interface-guidelines/modality
[pick]: https://developer.apple.com/design/human-interface-guidelines/pickers
[sv]: https://developer.apple.com/design/human-interface-guidelines/split-views
[side]: https://developer.apple.com/design/human-interface-guidelines/sidebars
[tabs]: https://developer.apple.com/design/human-interface-guidelines/tab-bars
[win]: https://developer.apple.com/design/human-interface-guidelines/windows
[layout]: https://developer.apple.com/design/human-interface-guidelines/layout
[scroll]: https://developer.apple.com/design/human-interface-guidelines/scroll-views
[w356]: https://developer.apple.com/videos/play/wwdc2025/356/
[w269]: https://developer.apple.com/videos/play/wwdc2026/269/
[w278]: https://developer.apple.com/videos/play/wwdc2026/278/
[w292]: https://developer.apple.com/videos/play/wwdc2026/292/
