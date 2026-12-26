export type Fields = Record<string, unknown>;

export function asFields(value: unknown): Fields | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : null;
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return a === b;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameValue(item, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as Fields).filter((k) => (a as Fields)[k] !== undefined);
    const kb = Object.keys(b as Fields).filter((k) => (b as Fields)[k] !== undefined);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => sameValue((a as Fields)[k], (b as Fields)[k]));
  }
  return false;
}

export function pick<T>(fields: Record<string, T>, keys: readonly string[]): Record<string, T> {
  return Object.fromEntries(keys.filter((k) => k in fields).map((k) => [k, fields[k]!]));
}

function groupView(group: readonly string[], side: Fields, base: Fields): Fields {
  return Object.fromEntries(group.map((f) => [f, f in side ? side[f] : base[f]]));
}

export function rebaseMerge(base: Fields, ours: Fields, theirs: Fields, groups: readonly (readonly string[])[] = []): string[] {
  const conflicts: string[] = [];
  const grouped = new Set(groups.flat());
  for (const group of groups) {
    const before = groupView(group, base, base);
    const mine = groupView(group, ours, base);
    const latest = groupView(group, theirs, base);
    if (!sameValue(mine, before) && !sameValue(latest, before) && !sameValue(mine, latest)) conflicts.push(...group);
  }
  for (const field of Object.keys(ours)) {
    if (grouped.has(field)) continue;
    const before = base[field];
    const mine = ours[field];
    const latest = theirs[field];
    if (sameValue(mine, before) || sameValue(latest, before) || sameValue(mine, latest)) continue;
    conflicts.push(field);
  }
  return conflicts;
}

export function dirtyFields(base: Fields, ours: Fields): string[] {
  return Object.keys(ours).filter((f) => !sameValue(ours[f], base[f]));
}

export function reapply(base: Fields | null | undefined, ours: Fields, theirs: Fields, groups: readonly (readonly string[])[] = []): { mine: Fields; conflicts: string[] } {
  const before = base ?? {};
  const changed = pick(ours, dirtyFields(before, ours));
  const conflicts = rebaseMerge(before, changed, theirs, groups);
  return { mine: { ...pick(before, conflicts), ...changed }, conflicts };
}
