import { useRef } from 'react';

export function useKnownVersion(version: number | undefined, key: string): { current: number | undefined; learn: (version: number | undefined) => void } {
  const ref = useRef({ key, current: version, learn: (_: number | undefined) => {} });
  if (ref.current.key !== key) ref.current = { ...ref.current, key, current: version };
  const known = ref.current;
  known.learn = (next) => { if (next !== undefined && next > (known.current ?? -1)) known.current = next; };
  known.learn(version);
  return known;
}
