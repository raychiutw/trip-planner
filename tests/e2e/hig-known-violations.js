// 場景名稱 → 該場景已知的觸控目標違規（`標籤 寬x高`，CSS px）。只減不增。
// 更新方式：HIG_COLLECT=1 跑 hig-scenes.spec.js，把印出的 HIGWEB 行貼進來。
// 標籤取前 LABEL_MAX 字（hig-scenes.spec.js 截斷用）；清單只需寫穩定的前綴，比對用前綴相符，
// 所以 aria-label 後半段改動不必同步改清單。
const LABEL_MAX = 24;

// 穩定性說明（review e）：條目寫成 `標籤 寬x高` 只是為了和量測輸出（HIGWEB 行）對照；
// 比對（diffViolations）只看「標籤前綴＋最短邊」，寬度不參與，所以字型造成的寬度差幾 px 不會讓棘輪誤紅，
// 條目裡的寬度只是參考值。會讓棘輪失準的是「標籤」與「最短邊」：
//   - 標籤取自 aria-label／title／textContent，被 LABEL_MAX 截斷（日期格標籤含星期與月份，截斷後仍依賴固定的「今天」）；
//   - 最短邊是字型度量（Linux 與 macOS 不同）。
// 這份清單的數值是 Docker（Playwright v1.64.1 noble）暫定值，最終以 CI 的 HIGWEB 輸出為準；
// 不要用 macOS 本機或單次 Docker 的數字硬登記，與 CI 不同時改成 CI 的。

// 違規只看最短邊（< 44），輸入框寬度會隨建置與捲軸差幾 px，所以比對「標籤前綴＋最短邊」。
function parse(v) {
  const m = /^(.*) (\d+)x(\d+)$/.exec(v);
  return m ? { label: m[1].trim(), side: Math.min(Number(m[2]), Number(m[3])) } : { label: v.trim(), side: -1 };
}
const same = (a, b) => a.side === b.side && (a.label.startsWith(b.label) || b.label.startsWith(a.label));

/** 棘輪：fresh = 量到但不在清單（新增違規）；fixed = 在清單但沒量到（已修好該移除）。 */
function diffViolations(found, known) {
  const f = found.map(parse);
  const k = known.map(parse);
  return {
    fresh: found.filter((_, i) => !k.some((x) => same(f[i], x))),
    fixed: known.filter((_, i) => !f.some((x) => same(x, k[i]))),
  };
}

module.exports = {
  LABEL_MAX,
  diffViolations,
  KNOWN_TAP_VIOLATIONS: {
    "login": ["忘記密碼？ 64x19"],
    "login-error": ["忘記密碼？ 64x19"],
    "signup": ["signup-privacy-consent 20x20", "個資條款與隱私權政策 149x24"],
    "bot": [],
    "map": [],
    "account": [],
    "developer-apps-new": ["dev-app-new-name 292x42", "dev-app-new-scope-email 13x13", "dev-app-new-scope-offlin 13x13", "dev-app-new-scope-openid 13x13", "dev-app-new-scope-profil 13x13", "dev-app-new-type-confide 13x13", "dev-app-new-type-public 13x13"],
    // 景點列的「展開停留點」「更多動作」已於 #1638 放大到 44x44（hig-fixes.spec.js 直接量每一顆；hig-scenes 量測也不再只算視窗內）。
    "trip-detail": [],
    "trip-map": [],
    "trip-map-merged": [],
    "trip-map-merged-split": [],
    "trip-map-merged-selected": [],
    "trip-notes": [],
    "trip-print": [],
    "trip-collab": [],
    // 「移除 Day」鈕已於 #1636 放大到 44x44（hig-fixes.spec.js 直接量每一顆，不受視窗內判定影響）。
    "trip-edit": [],
    "trip-add-stop": [],
    // ── #1567 行程詳情與編輯流程新增場景（Linux 容器量測）──
    // 寬度（44、248）只是參考；比對只看標籤前綴與最短邊 38（見檔頭說明）。
    "trip-share": [],
    "trip-stop-copy": [],
    "trip-stop-move": [],
    "trip-stop-change-poi": [],
    "trip-stop-edit": [],
    "trip-stop-edit-time": [],
    "trip-stop-edit-discard": [],
    "trip-stop-places": [],
    "popup-stop-place-menu": [],
    "trip-stop-move-custom-time": [],
    // ── 彈出層場景（只量彈出層本身，不含背景頁面；以 Linux 容器的量測為準）──
    "popup-account-sheet": [],
    // 桌機寬量測（TripSheet 手機寬是 display:none）。
    "popup-trip-sheet": [],
    // ── #1566：加入行程表單與錨定選單／下拉面板（Linux 容器量測）──
    "add-to-trip": [],
    "favorite-add-to-trip": [],
    "popup-trip-card-menu": [],
    "popup-trip-actions-menu": [],
    "popup-trip-actions-menu-viewer": [],
    "popup-trip-card-hold": [],
    "popup-rail-row-hold": [],
    "trip-sort": [],
    "popup-rail-row-menu": [],
    "popup-trip-select": [],
    "popup-trip-time-picker": [],
    // 手機寬：類型 chip 36 高、「加入行程 →」34 高、勾選框 13（發現 51）。
    "favorites-list": ["選取 首里城 收藏 13x13"],
    "favorites-search": ["選取 首里城 收藏 13x13"],
    "pad-map": [],
  },
};
