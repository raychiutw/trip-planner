import { describe, it, expect } from 'vitest';
import { dropSlot, railCollision } from '../../src/lib/crossDayMove';

describe('dropSlot（拖到另一天的插入位置）', () => {
  it('拖到某個停留點上就排在它前面', () => {
    expect(dropSlot(99, [10, 20, 30], 20)).toEqual({ before: [10], after: [20, 30] });
    expect(dropSlot(99, [10, 20], 10)).toEqual({ before: [], after: [10, 20] });
  });

  it('拖到空白處、空的那天，或目標已經不在時排在最後', () => {
    expect(dropSlot(99, [10, 20], null)).toEqual({ before: [10, 20], after: [] });
    expect(dropSlot(99, [], null)).toEqual({ before: [], after: [] });
    expect(dropSlot(99, [10], 555)).toEqual({ before: [10], after: [] });
  });

  it('目標日的清單已含這個停留點時不重複', () => {
    expect(dropSlot(99, [10, 99, 20], 20)).toEqual({ before: [10], after: [20] });
  });
});

describe('railCollision（拖曳落點）', () => {
  type C = { id: string | number; data: { current?: { dayId?: number; railContainer?: boolean } } };
  const box = (top: number, height: number) => ({ top, left: 0, width: 300, height });
  const rects = new Map<string | number, ReturnType<typeof box>>([
    ['day-1', box(0, 110)], [11, box(0, 50)], [12, box(50, 50)],
    ['day-2', box(200, 110)], [21, box(200, 50)], [22, box(250, 50)],
    ['day-3', box(400, 56)],
  ]);
  const rail = (dayId: number): C => ({ id: `day-${dayId}`, data: { current: { dayId, railContainer: true } } });
  const item = (id: number): C => ({ id, data: { current: { dayId: Math.floor(id / 10) } } });
  const containers = [rail(1), item(11), item(12), rail(2), item(21), item(22), rail(3)];
  const hits = (y: number, { from = 1, keyboard = false } = {}) => railCollision(
    (args: { droppableContainers: C[] }) => args.droppableContainers.map((c) => c.id),
    {
      active: { data: { current: { dayId: from } } },
      collisionRect: box(y - 25, 50),
      droppableRects: rects,
      droppableContainers: containers,
      pointerCoordinates: keyboard ? null : { x: 20, y },
    },
  );

  it('在別天的停留點上：只比那一天的停留點', () => {
    expect(hits(260)).toEqual([21, 22]);
  });

  it('在別天最後一個停留點下方的空白處：回傳那一天', () => {
    expect(hits(305)).toEqual(['day-2']);
    expect(hits(320)).toEqual(['day-2']);
  });

  it('在兩天之間、比較靠近下一天時：排進下一天', () => {
    expect(hits(190)).toEqual([21, 22]);
  });

  it('還沒有停留點的那天也能放', () => {
    expect(hits(420)).toEqual(['day-3']);
    expect(hits(420, { keyboard: true })).toEqual(['day-3']);
  });

  it('自己那天的空白處仍算在停留點上，才能排到最後', () => {
    expect(hits(108)).toEqual([11, 12]);
  });

  it('沒有任何一天可放時只比停留點', () => {
    expect(railCollision(
      (args: { droppableContainers: C[] }) => args.droppableContainers.map((c) => c.id),
      { active: { data: {} }, collisionRect: box(0, 50), droppableRects: rects, droppableContainers: [item(11)], pointerCoordinates: null },
    )).toEqual([11]);
  });
});
