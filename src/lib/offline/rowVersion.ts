import { asFields, type Fields } from './fieldMerge';

export const versionOf = (value: unknown) => (typeof value === 'number' ? value : null);
export const bodyVersion = (body: unknown) => versionOf(asFields(body)?.expectedVersion);
export const rowPath = (path: string) => path.split('?')[0]!;

export function pathVersion(path: string): number | null {
  const version = new URLSearchParams(path.split('?')[1]).get('expectedVersion');
  return version && /^\d+$/.test(version) ? Number(version) : null;
}

export function withPathVersion(path: string, version: number): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('expectedVersion', String(version));
  return `${base}?${params.toString()}`;
}

export function withoutVersion(body: unknown): Fields {
  const { expectedVersion: _v, ...rest } = asFields(body) ?? {};
  return rest;
}
