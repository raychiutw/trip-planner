# 旅程分帳：外部同類產品怎麼做

日期：2026-12-20　　範圍：只讀研究，未修改程式碼。給「分帳」grill 用。

## 問題

Tripline 要加一個功能：旅伴記錄誰先墊了錢，每筆支出可以均分或自訂分攤，最後算出誰該付誰多少。這份研究查同類產品的四件事：

1. 分帳成員一定要有帳號嗎？
2. 分攤方式有哪些？
3. 多幣別與匯率怎麼處理？
4. 結算與還款怎麼算、怎麼記？

**分類標籤**：
- **【來源】**：官方說明中心、官方網站或原始碼的明文。
- **【推論】**：我的判斷，不是來源寫的。

**版本基準**：
- Spliit 原始碼：`spliit-app/spliit` commit `f293974`（2026-11-13）。
- 其他產品的說明頁都是 2026-12-20 查的。部分 Splitwise 回覆是論壇舊文，選單名稱可能已經改過。

## 摘要（對 Tripline 最有用的 7 點）

1. **多幣別有兩派做法。** Splitwise 預設按幣別分開算餘額，簡化債務也在各幣別內各自做；Tricount、Settle Up、Wanderlog、Spliit 則是每筆支出在記帳當下就換算成群組主幣別。owner 選的「先按幣別分開結算，需要時再輸入匯率合併」屬於 Splitwise 那一派，而且讓使用者自己定匯率，正好補上 Splitwise 使用者一直在要、卻還沒做的「群組自訂匯率」。
2. **整趟旅程用同一個匯率是常見需求。** Settle Up 的說明直接建議覆寫成全程同一個匯率。所以「匯率在結算時輸入一次、存在行程上」是合理的做法。
3. **分帳成員可以只有名字。** Splitwise 有 placeholder member，之後補上 email 就能讓他存取；Splid 完全不需要註冊；Tricount 可以直接用名字加人。這支持「名字為主，可以對應到帳號」的做法。
4. **有記錄的成員不能刪除。** Tricount 只允許刪除沒有出現在任何帳裡的成員；Settle Up 建議取消勾選「新支出預設包含此成員」，而不是刪除，以免改掉歷史帳。
5. **零頭用最大餘數法分配，並輪流分給不同人。** Spliit 先給每人整數部分，剩下的單位依餘數大小分配；餘數相同時，依支出 id 雜湊決定從誰開始，避免每次都是同一個人多付。
6. **還款就是一種特殊的支出。** Spliit 把還款存成支出，只是加上 `isReimbursement` 標記。Tricount 也提醒，記一筆還款不會真的轉帳，要等錢實際收到才記。
7. **最接近的競品 Wanderlog** 把支出放在行程裡的一個獨立分頁，要有編輯權限才能記帳；欄位有金額、分類、說明、付款人、分攤對象、日期，另外還有「整趟預算」功能。

## 功能比較

| | Splitwise | Tricount | Settle Up | Splid | Spliit（開源） | Wanderlog |
|---|---|---|---|---|---|---|
| 沒有帳號的成員 | 可以（placeholder，只能在網頁版加） | 可以（用名字加） | 可以 | 可以（完全不需註冊） | 可以（只有名字） | 要是 tripmate |
| 均分／金額／百分比／份數 | 都有 | 均分、自訂 | 都有（含成員預設權重） | 查不到細節 | 都有 | 每筆可選參與者，其他查不到 |
| 一筆多人付款 | 不確定（論壇舊文說不打算做，目前 app 未確認） | 查不到 | 查不到 | 查不到 | 不行（一位付款人） | 查不到 |
| 多幣別 | 各幣別分開；Pro 可一鍵換成預設幣別 | 換成主幣別，每日匯率，可覆寫 | 換成群組幣別，每日自動匯率，可覆寫 | 自動換算 150 多種幣別 | 每筆存原幣、原金額與匯率 | 換成預算幣別 |
| 簡化債務 | 有，預設關閉，在各幣別內各自做 | 有 | 有 | 有 | 有（貪婪配對，排序穩定） | 有（「誰欠誰」） |
| 還款記錄 | 有 | 有（錢到了才記） | 有 | 有 | 有（存成支出加標記） | 查不到 |

## 各產品細節

### Splitwise
- 分攤方式有均分、精確金額、百分比、份數；份數適合家庭或情侶這種有人該多付的情況。【來源】[kb：different ways to split](https://feedback.splitwise.com/knowledgebase/articles/77463-can-i-split-an-expense-by-percentages)
- 簡化債務：在不改變每個人淨額的前提下重排誰付給誰；每新增一筆就重算；預設關閉，任何成員都能在群組進階設定裡切換；多幣別時在各幣別內各自簡化。【來源】[kb：What is Simplify Debts?](https://kb.splitwise.com/balances-and-expenses/what-is-simplify-debts)
- 多幣別：預設各幣別的餘額分開顯示；改支出的幣別只換標籤、不換算金額；Pro 可以用市場匯率把全部轉成預設幣別，但會連已結清的帳一起轉，之後新增的外幣支出要再按一次。使用者要求「群組自訂匯率」，目前查不到已經推出。【來源】[kb：multiple currencies](https://kb.splitwise.com/balances-and-expenses/how-can-i-manage-a-friendship-or-group-with-multiple-currencies)、[論壇：Currency conversion](https://feedback.splitwise.com/forums/162446-general/suggestions/3323194-currency-conversion)
- 沒有帳號的成員：可以在網頁版加 placeholder member，之後補上 email 或電話就能讓他存取；官方不建議用假 email。【來源】[kb：add a friend without email](https://kb.splitwise.com/getting-started/can-i-add-a-friend-without-adding-their-email-address-or-phone-number)

### Tricount
- 一個 tricount 只有一種主幣別，支出可以用其他幣別記；還款建議一律用主幣別顯示；匯率是 app 提供的每日市場匯率，使用者可以改。【來源】[help：manage tricounts and expenses](https://help.tricount.com/articles/how-can-i-manage-my-tricounts-and-expenses)、[Terms](https://tricount.com/documents/terms-conditions)、[Multi-currency](https://tricount.com/expense-tracker-features/multi-currency-support)
- 最多 50 人；成員只要沒出現在任何帳裡，就能改名或刪除。【來源】[help：manage tricounts and expenses](https://help.tricount.com/articles/how-can-i-manage-my-tricounts-and-expenses)
- 記還款不等於轉帳，錢實際收到後才標記已付。【來源】[tricount vs Splitwise](https://tricount.com/comparisons/tricount-vs-splitwise)

### Settle Up
- 每日自動抓匯率；可以覆寫單筆的匯率或換算後金額。說明中建議整趟旅程用同一個匯率，也可以在群組設定一次改全部（批次改匯率是 Premium 功能）。【來源】[Tips](https://settleup.io/tips)、[Premium](https://settleup.app/premium)
- 成員可以設預設權重（`defaultWeight`），例如設成 2 就算兩份，設成 0 就是新支出預設不勾選；成員離開時建議取消「新支出預設包含此成員」，而不是刪除；勾選「這是我」之後，新支出預設由自己付款。【來源】[Tips](https://settleup.io/tips)、[API entities](https://api.settleup.io/entities/)

### Splid
- 不需要註冊，成員只用名字識別；支援 150 多種幣別自動換算；可以離線使用；可以匯出 PDF 或 Excel。【來源】[splid.app](http://splid.app/)、[Data deletion](https://splid.app/deletion)

### Wanderlog（最接近的競品：行程規劃 app 內建分帳）
- 在行程裡的 Expenses（$）分頁記帳；欄位有金額、分類、說明、付款人、是否分攤與分攤對象、日期；可以設整趟預算；不同幣別的支出會換成預算的幣別；tripmate 要有「Can Edit」權限才能記帳。【來源】[Wanderlog 首頁](https://wanderlog.com/)、[8 Best Travel Budgeting Tools](https://wanderlog.com/blog/2024/08/19/the-8-best-travel-budgeting-tools-of-2024/)、[Wanderlog vs TripIt](https://wanderlog.com/blog/2024/11/26/wanderlog-vs-tripit/)
- 官方說明中心查不到目前介面的說明，以上是 2024 年的部落格內容，選單名稱可能已經改過。

### TripIt／Google Travel／TravelSpend／Trail Wallet／Kittysplit
- 這次沒有查到。TravelSpend 和 Trail Wallet 偏向個人旅費記帳，不是多人分帳【推論】。

## 開源實作的觀察（Spliit `f293974`）

- **資料模型**（`prisma/schema.prisma`）：
  - `Group` 只有一個 `currency`／`currencyCode`。
  - `Participant` 只有 `name`，跟帳號無關。
  - `Expense` 有 `amount`（換算後，以最小單位存成整數）、`originalAmount`、`originalCurrency`、`conversionRate`、`paidById`（一位付款人）、`isReimbursement`、`splitMode`（`EVENLY`／`BY_SHARES`／`BY_PERCENTAGE`／`BY_AMOUNT`）、`notes`、`expenseDate`、`categoryId`。
  - `ExpensePaidFor` 記每位參與者的 `shares`。
- **分攤**（`src/lib/shares.ts`）：金額用最小單位整數計算，以最大餘數法（Hamilton apportionment）分配，保證各份加總等於原金額。餘數相同時，用支出 id 的 FNV-1a 雜湊決定從誰開始，所以每筆的零頭會輪到不同人，但同一筆支出每次算出的結果都一樣。
- **結算**（`src/lib/balances.ts`）：先算每人的「已付 − 應付」，再用貪婪法把最大債權人和最大債務人配對。排序規則固定，所以照建議付了一筆之後，剩下的建議不會整個重排。
- 【推論】貪婪配對不保證符合 Splitwise 的「不會欠原本沒欠的人」規則，但轉帳次數最多是「人數 − 1」，對旅伴規模夠用。

## 給 Tripline 的設計問題

只列問題和各產品的做法，不替我們做決定。

1. 匯率在哪裡定？每筆支出各自定（Tricount、Settle Up、Spliit），還是結算時定一次（Splitwise 使用者要求的做法）？
2. 簡化債務要能關掉嗎？（Splitwise 預設關閉）
3. 成員要不要有「新支出預設包含」和「預設份數」的設定？（Settle Up）
4. 要不要讓「目前使用者」預設成付款人？（Settle Up 的「這是我」）
5. 要不要做整趟預算？（Wanderlog）
6. 要不要能匯出？（Splid 可匯出 PDF／Excel，Splitwise 可匯出試算表）
7. 要不要離線記帳？（Splid）
