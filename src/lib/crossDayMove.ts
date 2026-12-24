/**
 * crossDayMove — 把停留點拖到另一天時，決定落點與插入位置。
 */

type RailData = { dayId?: number | null; railContainer?: boolean };
type Point = { x: number; y: number };
type Box = { top: number; left: number; width: number; height: number };

function gapTo(box: Box, { x, y }: Point): number {
  return Math.hypot(
    Math.max(box.left - x, 0, x - box.left - box.width),
    Math.max(box.top - y, 0, y - box.top - box.height),
  );
}

/**
 * TripPage 的落點判斷：先找離指標最近的那一天，再找那一天最近的停留點。
 * 拖到別天的空白處（最後一個停留點下方，或還沒有停留點的那天）時回傳那一天的容器；
 * 自己那天的空白處仍算在最近的停留點上，才能排到最後。
 *
 * 用結構型別以免耦合 dnd-kit 內部型別版本。
 */
export function railCollision<
  Id extends string | number,
  Args extends {
    active: { data: { current?: RailData } };
    collisionRect: Box;
    droppableRects: { get(id: Id): Box | undefined };
    droppableContainers: Array<{ id: Id; data: { current?: RailData } }>;
    pointerCoordinates: Point | null;
  },
  Ret,
>(closest: (args: Args) => Ret[], args: Args): Ret[] {
  const { collisionRect: moving, droppableContainers: containers, droppableRects: rects } = args;
  const point = args.pointerCoordinates ?? { x: moving.left + moving.width / 2, y: moving.top + moving.height / 2 };
  const rails = containers.flatMap((c) => {
    const box = c.data.current?.railContainer ? rects.get(c.id) : undefined;
    return box ? [{ container: c, gap: gapTo(box, point) }] : [];
  });
  const items = containers.filter((c) => !c.data.current?.railContainer);
  if (rails.length === 0) return closest({ ...args, droppableContainers: items });
  const rail = rails.reduce((a, b) => (b.gap < a.gap ? b : a)).container;
  const dayId = rail.data.current?.dayId;
  const stops = items.filter((c) => c.data.current?.dayId === dayId);
  const below = stops.every((c) => {
    const box = rects.get(c.id);
    return !box || point.y > box.top + box.height;
  });
  const append = dayId !== args.active.data.current?.dayId && below;
  return closest({ ...args, droppableContainers: append ? [rail] : stops });
}

/** 拖到目標日哪個停留點上，就排在它前面；拖到空白處（null）或找不到時排在最後。 */
export function dropSlot(activeId: number, targetIds: readonly number[], overId: number | null): { before: number[]; after: number[] } {
  const ids = targetIds.filter((id) => id !== activeId);
  const over = overId == null ? -1 : ids.indexOf(overId);
  const at = over < 0 ? ids.length : over;
  return { before: ids.slice(0, at), after: ids.slice(at) };
}
