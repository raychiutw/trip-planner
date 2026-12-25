import { useCallback, useState } from 'react';

export function useMovableHost(): HTMLDivElement {
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.className = 'tp-movable-host';
    return el;
  });
  return host;
}

export function MovableSlot({ host, testId }: { host: HTMLDivElement; testId?: string }) {
  const attach = useCallback((el: HTMLDivElement | null) => { el?.appendChild(host); }, [host]);
  return <div ref={attach} className="tp-movable-host" data-testid={testId} />;
}
