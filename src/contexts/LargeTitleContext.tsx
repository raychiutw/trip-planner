import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface LargeTitleRegistry {
  register: (el: HTMLElement) => void;
  unregister: (el: HTMLElement) => void;
}

const RegistryContext = createContext<LargeTitleRegistry | null>(null);
const ElementContext = createContext<HTMLElement | null>(null);

export function LargeTitleProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const registry = useMemo<LargeTitleRegistry>(() => ({
    register: (el) => setElement(el),
    unregister: (el) => setElement((cur) => (cur === el ? null : cur)),
  }), []);
  return (
    <RegistryContext.Provider value={registry}>
      <ElementContext.Provider value={element}>{children}</ElementContext.Provider>
    </RegistryContext.Provider>
  );
}

export function useLargeTitleRef(enabled = true): (el: HTMLElement | null) => (() => void) | undefined {
  const registry = useContext(RegistryContext);
  return useCallback((el: HTMLElement | null) => {
    if (!enabled || !el || !registry) return undefined;
    registry.register(el);
    return () => registry.unregister(el);
  }, [enabled, registry]);
}

export function useRegisteredLargeTitle(): HTMLElement | null {
  return useContext(ElementContext);
}
