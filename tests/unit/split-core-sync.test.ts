import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, appendFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const SCRIPT = join(ROOT, 'scripts/sync-split-core.mjs');
const manifest = JSON.parse(readFileSync(join(ROOT, 'contracts/split-core.json'), 'utf8'));
const dirs: string[] = [];

function copyOfRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'split-core-'));
  dirs.push(dir);
  for (const rel of ['contracts/split-core.json', ...manifest.files.map((f: { to: string }) => f.to)]) {
    cpSync(join(ROOT, rel), join(dir, rel), { recursive: true });
  }
  return dir;
}

function check(cwd: string): number {
  try {
    execFileSync(process.execPath, [SCRIPT, '--check'], { cwd, stdio: 'ignore' });
    return 0;
  } catch (e) {
    return (e as { status: number }).status;
  }
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('分帳核心複本：sync-split-core --check', () => {
  it('複本清單記錄來源 api commit 與每個檔的 sha256', () => {
    expect(manifest.source.repo).toBe('raychiutw/trip-planner-api');
    expect(manifest.source.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.files.map((f: { from: string }) => f.from)).toEqual(['src/lib/split-core.ts', 'tests/fixtures/split-core-cases.json']);
    for (const f of manifest.files) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('複本與清單一致時通過', () => {
    expect(check(copyOfRepo())).toBe(0);
  });

  it.each(manifest.files.map((f: { to: string }) => f.to))('手改 %s 會失敗', (rel) => {
    const dir = copyOfRepo();
    appendFileSync(join(dir, rel as string), ' ');
    expect(check(dir)).toBe(1);
  });

  it('複本被刪除會失敗', () => {
    const dir = copyOfRepo();
    rmSync(join(dir, manifest.files[0].to));
    expect(check(dir)).toBe(1);
  });

  it('只改清單的 sha256 不改檔案也會失敗', () => {
    const dir = copyOfRepo();
    const m = JSON.parse(readFileSync(join(dir, 'contracts/split-core.json'), 'utf8'));
    m.files[1].sha256 = '0'.repeat(64);
    writeFileSync(join(dir, 'contracts/split-core.json'), JSON.stringify(m));
    expect(check(dir)).toBe(1);
  });
});
