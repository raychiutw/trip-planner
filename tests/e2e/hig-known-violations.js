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
  KNOWN_TAP_VIOLATIONS: {},
};
