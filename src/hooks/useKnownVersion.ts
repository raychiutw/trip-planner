import { useRef } from 'react';

export function useKnownVersion(version: number | undefined, key: string): { current: number | undefined; learn: (version: number | undefined) => boolean } {
  const ref = useRef({ key, current: version, learn: (_: number | undefined): boolean => true });
  if (ref.current.key !== key) ref.current = { ...ref.current, key, current: version };
  const known = ref.current;
  known.learn = (next) => {
    if (next === undefined) return true;
    if (next < (known.current ?? -1)) return false;
    known.current = next;
    return true;
  };
  known.learn(version);
  return known;
}
