const checks = new Set<() => boolean>();

export function watchUnsavedWork(hasUnsaved: () => boolean): () => void {
  checks.add(hasUnsaved);
  return () => { checks.delete(hasUnsaved); };
}

export const hasUnsavedWork = () => [...checks].some((hasUnsaved) => hasUnsaved());
