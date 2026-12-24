/**
 * Value: protects=標記點擊區 44×44 且不蓋到鄰近標記看得見的圓點（#1923）; fails_when=點擊區蓋到別顆圓點，或附近沒有標記時不足 44; why_new=HIG 場景的假地圖只有固定幾種間距，量不到選中標記與鄰近標記重疊的排列; seam=none; no_claim=真實 Google 地圖的事件
 */
import { describe, expect, it } from 'vitest';
import { tapAreas, type MarkerDisc, type Point } from '../../src/lib/mapClusters';

function contains(area: Point[], p: Point): boolean {
  let inside = false;
  area.forEach((a, i) => {
    const b = area[(i + 1) % area.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe('標記點擊區（#1923）', () => {
  it('附近沒有別的標記時是完整的 44×44', () => {
    const [area] = tapAreas([{ x: 100, y: 100, radius: 14 }, { x: 144, y: 100, radius: 14 }]);
    expect(area).toEqual([{ x: -22, y: -22 }, { x: 22, y: -22 }, { x: 22, y: 22 }, { x: -22, y: 22 }]);
  });

  it.each([
    ['合併門檻邊緣的兩顆', [[0, 0, 14], [32.5, 0, 14]]],
    ['合併標記旁的停留點', [[0, 0, 16], [25, 24, 14]]],
    ['選中的停留點壓住旁邊兩顆', [[0, 0, 18], [12, 5, 14], [-20, 18, 14]]],
    ['選中的停留點壓住合併標記', [[0, 0, 18], [8, 0, 16]]],
    ['攤開的三顆', [[0, 0, 14], [40, 0, 14], [20, 34.6, 14]]],
  ] as [string, [number, number, number][]][])('%s：露出來的圓點不會被別顆的點擊區蓋住', (_name, list) => {
    const discs: MarkerDisc[] = list.map(([x, y, radius]) => ({ x, y, radius }));
    const areas = tapAreas(discs);
    const stolen: string[] = [];
    let checked = 0;
    discs.forEach((owner, o) => {
      for (let x = owner.x - 20; x <= owner.x + 20; x += 0.7) {
        for (let y = owner.y - 20; y <= owner.y + 20; y += 0.7) {
          const p = { x, y };
          if (dist(p, owner) > owner.radius - 0.1) continue;
          discs.forEach((other, i) => {
            if (i === o || dist(p, other) <= other.radius) return;
            checked++;
            if (contains(areas[i]!, { x: x - other.x, y: y - other.y })) stolen.push(`${i} 蓋到 ${o}`);
          });
        }
      }
    });
    expect(checked).toBeGreaterThan(0);
    expect([...new Set(stolen)]).toEqual([]);
  });

  it('中心完全相同時，較大的那顆保留點擊區', () => {
    const [small, large] = tapAreas([{ x: 0, y: 0, radius: 14 }, { x: 0, y: 0, radius: 18 }]);
    expect(small).toEqual([]);
    expect(large).toHaveLength(4);
  });
});
