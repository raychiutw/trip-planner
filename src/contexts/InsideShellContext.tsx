import { createContext, useContext, type ReactNode } from 'react';

type Around = 'shell' | 'sheet';

const InsideShellContext = createContext<Around | null>(null);

export const useInsideShell = () => useContext(InsideShellContext);

export function InsideShell({ kind = 'shell', children }: { kind?: Around; children: ReactNode }) {
  return <InsideShellContext.Provider value={kind}>{children}</InsideShellContext.Provider>;
}
