import { useEffect, useRef } from 'react';
import { watchUnsavedWork } from '../lib/unsavedWork';

export function useUnloadWarning(hasUnsaved: () => boolean): void {
  const hasUnsavedRef = useRef(hasUnsaved);
  hasUnsavedRef.current = hasUnsaved;
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedRef.current()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const unwatch = watchUnsavedWork(() => hasUnsavedRef.current());
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      unwatch();
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);
}
