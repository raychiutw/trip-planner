/**
 * App 與 Web 共用的色票守門（#1925，父 #1908，ADR-0022）。
 *
 * 期望值逐格抄自 DESIGN.md「對齊 Apple 內建 App（iOS 27）」的兩張色票，不從 tokens.css 推導。
 * 另外鎖住來源層的禁令：沒有純白、純黑、漸層與卡片左邊框，退役的 sage／玫瑰粉不得回來。
 * 實際畫面由 tests/e2e/hig-scenes.spec.js 驗。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { resolve, join } from 'path';
import { contrastRatio } from './__helpers__/wcag';

const ROOT = resolve(__dirname, '../..');
const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css|html|json|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const sources = [
  ...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'css')), ...walk(join(ROOT, 'functions')), ...walk(join(ROOT, 'public')),
  join(ROOT, 'index.html'),
].map((f) => ({ file: f.replace(ROOT + '/', ''), text: stripComments(readFileSync(f, 'utf8')) }));

const tokens = stripComments(readFileSync(join(ROOT, 'css/tokens.css'), 'utf8'));
const block = (header: string) => {
  const found = [...tokens.matchAll(new RegExp(`${header}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]!).find((b) => b.includes('--color-accent:'));
  if (!found) throw new Error(`tokens.css 找不到 ${header} 色票`);
  return found;
};
const SCHEMES = { 淺色: block('@theme'), 深色: block('body\\.dark') } as const;
type Scheme = keyof typeof SCHEMES;
const token = (scheme: Scheme, name: string) => {
  const m = SCHEMES[scheme].match(new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`));
  if (!m) throw new Error(`${scheme}找不到 --color-${name}`);
  return m[1]!.toUpperCase();
};

/** [角色, token, 淺色, 深色]，抄自 DESIGN.md 色彩表與次要色表。 */
const PALETTE: [string, string, string, string][] = [
  ['頁面', 'background', '#F4EDE3', '#1E1712'],
  ['卡片、側欄', 'secondary', '#FDF9F2', '#2D231B'],
  ['主要文字', 'foreground', '#2A1F18', '#F3E9DC'],
  ['次要文字', 'muted', '#655241', '#C3B19E'],
  ['分隔線', 'border', '#DCCFBD', '#4A3C30'],
  ['主要按鈕底', 'accent-fill', '#8A6038', '#D0A576'],
  ['主要按鈕字', 'accent-foreground', '#FDF9F2', '#21170F'],
  ['選中底', 'accent-bg', '#EBDDCB', '#4A3A2A'],
  ['選中字', 'selected-fg', '#6A4826', '#E8CAA6'],
  ['hero 底', 'hero', '#E9D8C1', '#3F2F20'],
  ['刪除與錯誤的字', 'destructive', '#B3261E', '#FF8A7A'],
  ['柔褐圖示底', 'accent', '#8A6038', '#D0A576'],
  ['柔褐文字', 'accent-text', '#6A4826', '#E8CAA6'],
  ['焦糖圖示底', 'caramel', '#C99A63', '#E9C897'],
  ['焦糖淡底', 'caramel-bg', '#F7E8D3', '#4D3D27'],
  ['焦糖文字', 'caramel-text', '#7D5226', '#F2DBB4'],
  ['深可可圖示底', 'cocoa', '#5A3A22', '#B07D4B'],
  ['深可可淡底', 'cocoa-bg', '#E8D8C7', '#3D2A1A'],
  ['深可可文字', 'cocoa-text', '#4F3119', '#E3BD92'],
];

describe('App 與 Web 共用色票', () => {
  it.each(PALETTE)('%s（--color-%s）是 %s／%s', (_role, name, light, dark) => {
    expect(token('淺色', name)).toBe(light);
    expect(token('深色', name)).toBe(dark);
  });

  const SURFACES = ['background', 'secondary', 'tertiary', 'hover', 'accent-bg', 'hero'];
  const TEXT_PAIRS: [string, string[]][] = [
    ['foreground', [...SURFACES, 'caramel-bg', 'cocoa-bg']],
    ['muted', [...SURFACES, 'caramel-bg', 'cocoa-bg']],
    ['accent-text', SURFACES],
    ['selected-fg', SURFACES],
    ['destructive', [...SURFACES, 'destructive-bg']],
    ['caramel-text', ['background', 'secondary', 'caramel-bg']],
    ['cocoa-text', ['background', 'secondary', 'cocoa-bg']],
    ['accent-foreground', ['accent-fill', 'accent-deep']],
    ['caramel-foreground', ['caramel']],
    ['cocoa-foreground', ['cocoa']],
  ];
  it.each(['淺色', '深色'] as Scheme[])('%s：文字與它會疊到的每一種底至少 4.5:1', (scheme) => {
    const low = TEXT_PAIRS.flatMap(([fg, bgs]) => bgs.map((bg) => ({ pair: `${fg} on ${bg}`, ratio: contrastRatio(token(scheme, fg), token(scheme, bg)) })))
      .filter((p) => p.ratio < 4.5);
    expect(low).toEqual([]);
  });

  it.each(['淺色', '深色'] as Scheme[])('%s：焦點框對頁面底至少 3:1，且和實心按鈕分得開', (scheme) => {
    expect(contrastRatio(token(scheme, 'focus-ring'), token(scheme, 'background'))).toBeGreaterThanOrEqual(3);
  });
  it('深色焦點框和實心按鈕不同值', () => {
    expect(token('深色', 'focus-ring')).not.toBe(token('深色', 'accent-fill'));
  });
});

describe('退役的顏色不得回來', () => {
  const RETIRED = /#A97A4A|#7A5430|#F47B5E|#CBA06E|#E0BC90|#FFFBF5|#FAF4EA|#1C1C1E|#2C2C2E|#3A3A3C|169,\s*122,\s*74/i;
  it('舊底色與舊品牌棕沒有殘留', () => {
    expect(sources.filter((s) => RETIRED.test(s.text)).map((s) => s.file)).toEqual([]);
  });
  it('sage 綠與玫瑰粉沒有殘留（名稱、token）', () => {
    expect(sources.filter((s) => /--color-accent-[23]\b|["'](sage|pink)["']/.test(s.text)).map((s) => s.file)).toEqual([]);
  });
});

describe('沒有純白、純黑、漸層與卡片左邊框', () => {
  /** 紙張與列印維持白底；QR code 要白底才掃得到。 */
  const PAPER = ['src/lib/tripPrintStyles.ts', 'src/components/print/renderTripPrintPdf.tsx', 'src/lib/shareQr.ts'];
  const screen = sources
    .filter((s) => /^(src|css)\//.test(s.file) && !PAPER.includes(s.file))
    .map((s) => ({ ...s, text: s.text.replace(/body\.theme-print\s*\{[^}]*\}/g, '') }));
  const hits = (re: RegExp, ignore: RegExp | null = null) =>
    screen.flatMap((s) => s.text.split('\n').filter((l) => re.test(l) && !(ignore && ignore.test(l))).map((l) => `${s.file}: ${l.trim().slice(0, 120)}`));

  it('沒有純白或純黑的文字、底色與邊框（陰影與遮罩除外）', () => {
    expect(hits(/#fff(?:fff)?\b|#000(?:000)?\b|\btext-white\b|\bbg-white\b|rgba?\(\s*255,\s*255,\s*255/i, /mask-image|shadow/)).toEqual([]);
  });
  it('沒有漸層（遮罩除外）', () => {
    expect(hits(/(linear|radial|conic)-gradient\(/, /mask-image/)).toEqual([]);
  });
  it('沒有粗於 1px 的左邊框（旋轉中的圓圈除外）', () => {
    expect(hits(/border-(left|inline-start)(-width)?:\s*(?!none|0)[2-9]/)).toEqual([]);
  });
});

describe('頁面出現前的底色和頁面一致', () => {
  const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
  it('深色的瀏覽器外框是深色頁面底；安裝後的啟動畫面是淺色頁面底', () => {
    expect(read('src/hooks/useDarkMode.ts')).toMatch(/dark: '#1E1712'/);
    expect(read('public/dark-mode-init.js')).toContain("'#1E1712'");
    expect(JSON.parse(read('public/manifest.json')).background_color).toBe('#F4EDE3');
  });
});
