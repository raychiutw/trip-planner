let isOther = false;
const listeners = new Set<() => void>();

export const isOtherAccountSignedIn = (): boolean => isOther;

export function reportAccountChange(next: boolean): void {
  if (isOther === next) return;
  isOther = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeAccountChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
