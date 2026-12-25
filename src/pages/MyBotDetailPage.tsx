import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { useMyBots } from '../hooks/useMyBots';
import { useMyTrips, type MyTrip } from '../hooks/useMyTrips';
import { scopeDescription, scopeLabel } from '../lib/accessScopes';
import { MY_BOT_KIND_LABEL, expiringInDays, myBotDetailFacts, revokeConfirmMessage, type MyBot } from '../lib/myBots';
import { routes } from '../lib/routes';
import AppShell from '../components/shell/AppShell';
import DesktopSidebarConnected from '../components/shell/DesktopSidebarConnected';
import GlobalBottomNav from '../components/shell/GlobalBottomNav';
import TitleBar from '../components/shell/TitleBar';
import { FormGroup, FormRow } from '../components/form/FormRows';
import ErrorBanner from '../components/shared/ErrorBanner';
import ConfirmModal from '../components/shared/ConfirmModal';
import { ACCESS_TOKENS_STYLES } from '../components/access-tokens/accessTokensStyles';
import { MY_BOTS_STYLES } from '../components/my-bots/myBotsStyles';

function tripLabel(id: string, trips: MyTrip[] | undefined): string {
  const trip = trips?.find((t) => t.tripId === id);
  return trip?.title || trip?.name || id;
}

function Detail({ bot, trips, onRevoke }: { bot: MyBot; trips: MyTrip[] | undefined; onRevoke: () => void }) {
  const daysLeft = expiringInDays(bot);
  return (
    <>
      {daysLeft !== null && (
        <div className="tp-at-warn tp-mybot-warn" role="note" data-testid="my-bot-expiring">
          <span className="tp-at-warn-icon" aria-hidden="true">!</span>
          <div>
            <b>即將到期</b>
            還有 {Math.max(0, daysLeft)} 天就到期，到期後 Bot 就不能再存取你的行程。可以按「重新建立」用同樣的設定建立新的一組，再換進 Bot 的設定。
          </div>
        </div>
      )}
      <FormGroup testId="my-bot-facts">
        <FormRow label="類型" value={MY_BOT_KIND_LABEL[bot.kind]} />
        {daysLeft !== null && <FormRow label="狀態" value="即將到期" />}
        {myBotDetailFacts(bot).map((f) => <FormRow key={f.label} label={f.label} value={f.value} />)}
      </FormGroup>

      <FormGroup title="存取範圍" testId="my-bot-scopes">
        {bot.scopes.length === 0 && <FormRow label="無" />}
        {bot.scopes.map((s) => <FormRow key={s} label={<span title={s}>{scopeLabel(s)}</span>} detail={scopeDescription(s)} />)}
      </FormGroup>

      <FormGroup title="行程範圍" testId="my-bot-trips">
        {bot.tripRange.kind === 'all'
          ? <FormRow label="全部行程" detail="包含之後新建或加入的行程" />
          : bot.tripRange.tripIds.map((id) => <FormRow key={id} label={<span>{tripLabel(id, trips)}</span>} />)}
      </FormGroup>

      {bot.kind === 'token' && (
        <FormGroup note="用同樣的設定建立新的一組，再換進 Bot 的設定。">
          <Link className="tp-form-line is-action tp-mybot-recreate" to={routes.botConnect(bot.id)} data-testid="my-bot-recreate"><span className="tp-form-line-label">重新建立</span></Link>
        </FormGroup>
      )}
      <FormGroup>
        <FormRow label="撤銷" action danger onPress={onRevoke} testId="my-bot-revoke" />
      </FormGroup>
    </>
  );
}

export default function MyBotDetailPage() {
  const { user } = useRequireAuth();
  const navigate = useNavigate();
  const { kind, id } = useParams();
  const { bots, error, revoke } = useMyBots(!!user);
  const { trips } = useMyTrips(user?.id);
  const [confirming, setConfirming] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const bot = bots?.find((b) => b.kind === kind && b.id === id);
  const backToList = () => navigate(routes.bot());

  async function confirmRevoke() {
    if (!bot) return;
    setRevokeError(null);
    setRevokeBusy(true);
    try {
      await revoke(bot);
      setConfirming(false);
      navigate(routes.bot(), { replace: true });
    } catch {
      setRevokeError('撤銷失敗，請重試。');
      setRevokeBusy(false);
    }
  }

  if (!user) return null;

  const main = (
    <div className="tp-at-shell" data-testid="my-bot-detail">
      <TitleBar title={bot?.name ?? 'Bot'} back={backToList} backLabel="我的 Bot" />
      <div className="tp-at-inner is-form">
        {error && <ErrorBanner message={error} testId="my-bot-error" />}
        {bots === null && !error && <div className="tp-at-loading">載入中…</div>}
        {bots !== null && !bot && (
          <div className="tp-at-section">
            <div className="tp-at-empty" data-testid="my-bot-not-found">
              <h3>找不到這個 Bot</h3>
              <p>它可能已經撤銷或到期了。</p>
              <Link className="tp-btn" to={routes.bot()}>回到我的 Bot</Link>
            </div>
          </div>
        )}
        {bot && <Detail bot={bot} trips={trips} onRevoke={() => { setRevokeError(null); setConfirming(true); }} />}
      </div>
    </div>
  );

  return (
    <>
      <style>{ACCESS_TOKENS_STYLES + MY_BOTS_STYLES}</style>
      <AppShell sidebar={<DesktopSidebarConnected />} main={main} bottomNav={<GlobalBottomNav authed={user !== null} />} />
      <ConfirmModal
        open={confirming && !!bot}
        title={bot ? `撤銷「${bot.name}」？` : ''}
        message={bot ? revokeConfirmMessage(bot) : ''}
        warning={revokeError ?? undefined}
        confirmLabel="撤銷"
        cancelLabel="取消"
        busy={revokeBusy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => { setRevokeError(null); setConfirming(false); }}
      />
    </>
  );
}
