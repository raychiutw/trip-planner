import { createContext, useContext, type ReactNode } from 'react';

type ShellKind = 'shell' | 'sheet';

const InsideShellContext = createContext<ShellKind | null>(null);

export const useInsideShell = () => useContext(InsideShellContext);

export function InsideShell({ kind = 'shell', children }: { kind?: ShellKind; children: ReactNode }) {
  return <InsideShellContext.Provider value={kind}>{children}</InsideShellContext.Provider>;
}
