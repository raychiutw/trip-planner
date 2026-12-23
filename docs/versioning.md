# 版號規則

格式是 `主版.次版.修訂`（`x.y.z`），四個 repo 各自獨立編號，不必相同。

| 遞增 | 什麼時候 |
|---|---|
| 主版 `x` | 舊版不能再用，或產品大改版。由擁有者決定 |
| 次版 `y` | 新功能，或使用者明顯感覺得到的改變；修訂歸零 |
| 修訂 `z` | 修正問題、小幅調整 |

- 一版有多項改動時，取最高的一級。
- 版號只增不減，發過的不重用。
- 只改文件或 CI、使用者不受影響時，不遞增版號。
- 功能 PR 不改版號；發版 PR 集中改版號與 `CHANGELOG.md`。只有一個 PR 的版本可以直接在那個 PR 改。
- `CHANGELOG.md` 寫使用者看得懂的變更並附票號。

## 這個 repo

發版時一起改 `VERSION`、`package.json`、`package-lock.json`、`CHANGELOG.md`；不一致時 `tests/unit/version-sync.test.ts` 會失敗。

- 合併進 `master` 只部署 stage，版號由 `scripts/beta-version.sh` 算出。
- 正式站手動觸發 `deploy-production.yml`，成功後自動建立 `v<x.y.z>` tag 與 GitHub Release，不手動建。步驟見 [`deploy.md`](deploy.md)。
- 使用者在帳號頁最下方看得到版號與 commit。
