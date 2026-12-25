import { asFields, type Fields } from './fieldMerge';

export const versionOf = (value: unknown) => (typeof value === 'number' ? value : null);
export const rowPath = (path: string) => path.split('?')[0]!;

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
