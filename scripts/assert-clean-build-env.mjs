/**
 * 正式／stage 的 npm build 腳本（`build`、`build:staging`）先跑這支（#1825）：
 * 環境變數裡殘留的 `VITE_API_BASE_URL`／`VITE_APP_ENVIRONMENT` 會蓋過 `.env.<mode>`（Vite 的 loadEnv 以 process.env 優先），
 * 讓 stage 產物連到別的 api，或 production 帶出 stage 標籤。部署用的 build 一律只讀 env 檔，殘留就拒絕。
 * 本機 e2e 刻意覆寫 api 網址時直接用 `vite build`，不經過這支。
 * `VITE_APP_VERSION` 是 stage workflow 明確注入的，不在禁止之列。
 */
const forbidden = ['VITE_API_BASE_URL', 'VITE_APP_ENVIRONMENT'];
const leaked = forbidden.filter((k) => process.env[k] !== undefined);
if (leaked.length > 0) {
  console.error(`拒絕 build：環境變數 ${leaked.join('、')} 會蓋過 .env.<mode>（部署用的 build 只讀 env 檔）。請 unset 後再 build。`);
  process.exit(1);
}
