import { useEffect } from 'react';
import { getNewApiAuth } from '../lib/auth';
import type { StoredLogin } from '../lib/auth/client';

export function useStoredLoginCheck(onChecked?: (stored: StoredLogin) => void): void {
  useEffect(() => {
    let isMounted = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const stored = await getNewApiAuth().checkStoredLogin();
        if (isMounted) onChecked?.(stored);
      } catch {
        return;
      }
    };
    const onVisible = () => { void check(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      isMounted = false;
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [onChecked]);
}
