import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const MANIFEST = 'contracts/split-core.json';
const RAW_BASE = process.env.SPLIT_CORE_RAW_BASE ?? 'https://raw.githubusercontent.com';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));

if (process.argv.includes('--check')) {
  const bad = [];
  for (const f of manifest.files) {
    let actual = '（不存在）';
    try { actual = sha256(readFileSync(f.to)); } catch { /* 不存在 = 不同 */ }
    if (actual !== f.sha256) bad.push(`${f.to}：清單 ${f.sha256}，實際 ${actual}`);
  }
  if (bad.length > 0) {
    console.error(`分帳核心的複本與 ${MANIFEST} 不符（不可手改，請從 api 重新同步：node scripts/sync-split-core.mjs --commit <api commit>）：\n${bad.join('\n')}`);
    process.exit(1);
  }
  console.log(`分帳核心的複本與 ${MANIFEST} 一致（${manifest.source.repo}@${manifest.source.commit}）。`);
  process.exit(0);
}

const at = process.argv.indexOf('--commit');
const commit = at === -1 ? undefined : process.argv[at + 1];
if (!commit || !/^[0-9a-f]{40}$/.test(commit)) {
  console.error('用法：node scripts/sync-split-core.mjs --commit <api 的 40 碼 commit SHA>｜--check');
  process.exit(2);
}

const files = [];
for (const f of manifest.files) {
  const url = `${RAW_BASE}/${manifest.source.repo}/${commit}/${f.from}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`下載失敗（HTTP ${res.status}）：${url}`);
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(dirname(f.to), { recursive: true });
  writeFileSync(f.to, buf);
  files.push({ ...f, sha256: sha256(buf) });
}
writeFileSync(MANIFEST, `${JSON.stringify({ ...manifest, source: { ...manifest.source, commit }, files }, null, 2)}\n`);
console.log(`已從 ${manifest.source.repo}@${commit} 同步 ${files.length} 個檔案，並更新 ${MANIFEST}。`);
