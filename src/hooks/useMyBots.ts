import { useCallback, useEffect, useState } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import { toMyBots, type MyBot } from '../lib/myBots';

export function useMyBots(enabled: boolean) {
  const [bots, setBots] = useState<MyBot[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      try {
        const [tokens, apps] = await Promise.all([typedApi.get('/api/account/access-tokens'), typedApi.get('/api/account/connected-apps')]);
        if (alive) setBots(toMyBots(unwrap(tokens).accessTokens, unwrap(apps).apps));
      } catch {
        if (alive) setError('無法載入你的 Bot，請重新整理頁面。');
      }
    })();
    return () => { alive = false; };
  }, [enabled]);

  const revoke = useCallback(async (bot: MyBot) => {
    if (bot.kind === 'token') {
      const result = unwrap(await typedApi.delete('/api/account/access-tokens/{id}', { path: { id: bot.id } }));
      if (result.ok !== true || result.revokedId !== bot.id) throw new Error('Revoke not confirmed by server');
    } else {
      const result = unwrap(await typedApi.delete('/api/account/connected-apps/{client_id}', { path: { client_id: bot.id } })) as { ok: boolean; revoked_client_id: string };
      if (result.ok !== true || result.revoked_client_id !== bot.id) throw new Error('Revoke not confirmed by server');
    }
    setBots((prev) => prev?.filter((b) => !(b.kind === bot.kind && b.id === bot.id)) ?? null);
  }, []);

  return { bots, error, revoke };
}
