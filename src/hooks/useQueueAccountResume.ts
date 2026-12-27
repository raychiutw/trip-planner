import { useEffect } from 'react';
import { isOtherAccountSignedIn, subscribeAccountChange } from '../lib/auth/accountChange';
import { resumeQueueAccount } from '../lib/signedInAccount';

export function useQueueAccountResume(): void {
  useEffect(() => {
    const resume = () => { if (document.visibilityState === 'visible') void resumeQueueAccount(); };
    const onAccountChange = () => { if (!isOtherAccountSignedIn()) void resumeQueueAccount(); };
    const unsubscribe = subscribeAccountChange(onAccountChange);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      unsubscribe();
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
}
