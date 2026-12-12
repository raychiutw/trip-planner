import { useCallback, useEffect, useState } from 'react';
import { typedApi, unwrap } from '../lib/api/typed';
import { toMyBots, type MyBot } from '../lib/myBots';

export async function fetchAccessTokens() {
  return unwrap(await typedApi.get('/api/account/access-tokens')).accessTokens;
}

export async function revokeMyBot(bot: Pick<MyBot, 'kind' | 'id'>): Promise<void> {
  let confirmed: boolean;
  if (bot.kind === 'token') {
    const result = unwrap(await typedApi.delete('/api/account/access-tokens/{id}', { path: { id: bot.id } }));
    confirmed = result.ok === true && result.revokedId === bot.id;
  } else {
    const result = unwrap(await typedApi.delete('/api/account/connected-apps/{client_id}', { path: { client_id: bot.id } }));
    confirmed = result.ok === true && result.revoked_client_id === bot.id;
  }
  if (!confirmed) throw new Error('Revoke not confirmed by server');
}

export function useMyBots(enabled: boolean) {
  const [bots, setBots] = useState<MyBot[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      try {
        const [tokens, apps] = await Promise.all([fetchAccessTokens(), typedApi.get('/api/account/connected-apps')]);
        if (alive) setBots(toMyBots(tokens, unwrap(apps).apps));
      } catch {
        if (alive) setError('無法載入你的 Bot，請重新整理頁面。');
      }
    })();
    return () => { alive = false; };
  }, [enabled]);

  const revoke = useCallback(async (bot: MyBot) => {
    await revokeMyBot(bot);
    setBots((prev) => prev?.filter((b) => !(b.kind === bot.kind && b.id === bot.id)) ?? null);
  }, []);

  return { bots, error, revoke };
}
