/** stage 網頁的識別標籤（#1825）：只有 VITE_APP_ENVIRONMENT 是 `staging` 才有，production 一律 null。 */
export function stageLabel(environment: string | undefined, version: string): string | null {
  return environment === 'staging' ? `Stage · v${version}` : null;
}
