import { useCallback, useState } from 'react';

/** 剛存好的值先頂著，直到 `value`（重讀回來的資料）跟上；`key` 是資料的身分，換了就重來。 */
export function useJustSaved<T extends string | null>(value: T, key: string): [T, (saved: T) => void] {
  const [state, setState] = useState<{ key: string; value: T; saved: T[] }>({ key, value, saved: [] });
  let current = state;
  if (state.key !== key) current = { key, value, saved: [] };
  else if (state.value !== value) {
    // 讀到自己較早存的那一版就繼續等；讀到最後一版或別人的版本就以資料為準。
    const waiting = state.saved.includes(value) && state.saved[state.saved.length - 1] !== value;
    current = { key, value, saved: waiting ? state.saved : [] };
  }
  if (current !== state) setState(current);
  const commit = useCallback((saved: T) => {
    setState((s) => (s.key === key ? { ...s, saved: [...s.saved, saved] } : s));
  }, [key]);
  return [current.saved.length > 0 ? current.saved[current.saved.length - 1] as T : value, commit];
}
