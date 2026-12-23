import { useTranslation } from "../../i18n/context";
import type { Character, GameState } from '../../types/game';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { getDetectiveRoleName, getKillerRoleName } from '../../constants/gameMeta';
import { triggerHaptic } from '../../utils/haptics';
import { getSpyFinalists } from '../../utils/gameLogic';
import { Button } from '../ui/Button';
import type { MobileControllerViewProps } from './MobileControllerView';
import { CaseChronicle, summarizeCase } from '../CaseChronicle';

interface ControllerMatchResultProps extends Pick<MobileControllerViewProps, 'onDispatchAction' | 'onExit' | 'isHost'> {
  gameState: GameState;
  isWinner: boolean;
  isKiller: boolean;
  myCharacter?: Character | null;
  roleName: string;
}

export function ControllerMatchResult({
  gameState, isWinner, isKiller, myCharacter, roleName, onDispatchAction, onExit, isHost,
}: ControllerMatchResultProps) {
  const { t: { gameplay: g }, lang } = useTranslation();
  const flatCards = gameState.board.flat();
  const finalists = getSpyFinalists(gameState);
  const opponentSpy = isWinner ? finalists.opponentSpy : finalists.winningSpy;
  const opponentSecretId = opponentSpy?.secretId ?? (isKiller ? gameState.detectiveSecretId : gameState.killerSecretId);
  const opponentCharacter = flatCards.find((c) => c.id === opponentSecretId);
  const opponentPortraitUrl = opponentCharacter ? getCharacterPortraitPath(opponentCharacter.id) : '';
  const myPortraitUrl = myCharacter ? getCharacterPortraitPath(myCharacter.id) : '';

  return (
    <div
      className="flex h-[100dvh] w-full max-w-full flex-col justify-between bg-background-controller p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-zinc-100 select-none font-sans overflow-hidden relative overscroll-none touch-manipulation"
      style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-0 neo-controller-atmosphere ${
          isWinner ? 'neo-controller-atmosphere-law' : 'neo-controller-atmosphere-threat'
        } pointer-events-none`}
      />

      <div className="w-full flex justify-between items-center border-b border-white/10 pb-2.5 gap-2 relative z-10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              isWinner ? 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]' : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]'
            }`}
          />
          <span className="text-xs font-mono uppercase tracking-wider text-zinc-300 font-bold whitespace-normal break-words [overflow-wrap:anywhere] leading-tight">
            {isWinner ? g.caseClosedInYourFavor : g.caseClosedAgainstYou}
          </span>
        </div>
        {onExit && (
          <Button
            variant="ghost"
            onClick={() => {
              triggerHaptic('light');
              onExit();
            }}
            className="text-xs !h-11 px-2 text-zinc-400 hover:text-white shrink-0 whitespace-nowrap"
          >
            {g.menu}
          </Button>
        )}
      </div>

      <div className="flex-1 flex flex-col justify-center items-center gap-3 py-2 min-h-0 relative z-10 w-full max-w-md mx-auto">
        <div
          className={`neo-panel relative w-full rounded-neo-panel border border-t-2 px-4 py-3 text-center overflow-hidden shrink-0 ${
            isWinner
              ? 'border-blue-500/35 border-t-blue-500/90 bg-gradient-to-b from-blue-950/55 via-background-surface/90 to-background-main/95 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
              : 'border-rose-500/35 border-t-rose-500/90 bg-gradient-to-b from-rose-950/55 via-background-surface/90 to-background-main/95 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
          }`}
        >
          <div
            className={`text-xs font-mono uppercase tracking-[0.22em] font-bold mb-1 ${
              isWinner ? 'text-blue-300' : 'text-rose-300'
            }`}
          >
            {g.investigationResults}
          </div>
          <h2
            className={`text-2xl sm:text-3xl font-black uppercase tracking-wider font-display ${
              isWinner ? 'text-blue-400' : 'text-rose-400'
            }`}
          >
            {isWinner ? g.youWin : g.youLose}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5 w-full">
          <div
            className={`neo-card p-2.5 rounded-neo-panel border-t-2 flex flex-col items-center text-center min-w-0 ${
              isKiller ? 'border-t-rose-500/75' : 'border-t-blue-500/75'
            } ${isWinner ? (isKiller ? 'ring-1 ring-rose-400/45' : 'ring-1 ring-blue-400/45') : ''}`}
          >
            <div className="w-full flex items-center justify-between gap-1 mb-1.5 min-w-0">
              <span className="text-[11px] font-mono uppercase text-zinc-400 font-bold whitespace-normal break-words [overflow-wrap:anywhere] leading-tight">{g.you}</span>
              {isWinner && (
                <span className={`px-1.5 py-0.5 rounded-neo-badge font-display text-[11px] font-black uppercase shrink-0 whitespace-nowrap ${isKiller ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'}`}>
                  {g.victory}
                </span>
              )}
            </div>
            <div className="w-16 h-20 rounded-xl overflow-hidden bg-black border border-white/15 shrink-0 mb-1.5 shadow-md">
              {myPortraitUrl ? (
                <img src={myPortraitUrl} alt={myCharacter?.name || ''} className={`w-full h-full object-cover object-top ${!isWinner ? 'grayscale opacity-75' : ''}`} />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500 font-mono">{g.photo}</div>
              )}
            </div>
            <div className="text-xs font-bold text-white leading-tight w-full whitespace-normal break-words" title={myCharacter?.name || g.character}>{myCharacter?.name || g.character}</div>
            <div className="text-xs font-mono text-zinc-400 leading-tight mt-0.5 w-full whitespace-normal break-words" title={roleName}>{roleName}</div>
          </div>

          <div
            className={`neo-card p-2.5 rounded-neo-panel border-t-2 flex flex-col items-center text-center min-w-0 ${
              isKiller ? 'border-t-blue-500/75' : 'border-t-rose-500/75'
            } ${!isWinner ? (isKiller ? 'ring-1 ring-blue-400/45' : 'ring-1 ring-rose-400/45') : ''}`}
          >
            <div className="w-full flex items-center justify-between gap-1 mb-1.5 min-w-0">
              <span className="text-[11px] font-mono uppercase text-zinc-400 font-bold whitespace-normal break-words [overflow-wrap:anywhere] leading-tight">{g.opponentCaps}</span>
              {!isWinner && (
                <span className={`px-1.5 py-0.5 rounded-neo-badge font-display text-[11px] font-black uppercase shrink-0 whitespace-nowrap ${isKiller ? 'bg-blue-600 text-white' : 'bg-rose-600 text-white'}`}>
                  {g.victory}
                </span>
              )}
            </div>
            <div className="w-16 h-20 rounded-xl overflow-hidden bg-black border border-white/15 shrink-0 mb-1.5 shadow-md">
              {opponentPortraitUrl ? (
                <img src={opponentPortraitUrl} alt={opponentCharacter?.name || ''} className={`w-full h-full object-cover object-top ${isWinner ? 'grayscale opacity-75' : ''}`} />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500 font-mono">{g.photo}</div>
              )}
            </div>
            <div className="text-xs font-bold text-white leading-tight w-full whitespace-normal break-words" title={opponentCharacter?.name || g.secretRole}>{opponentCharacter?.name || g.secretRole}</div>
            <div
              className="text-xs font-mono text-zinc-400 leading-tight mt-0.5 w-full whitespace-normal break-words"
              title={opponentSpy?.name ?? (isKiller ? getDetectiveRoleName(gameState.mode, lang) : getKillerRoleName(gameState.mode, lang))}
            >
              {opponentSpy?.name ?? (isKiller ? getDetectiveRoleName(gameState.mode, lang) : getKillerRoleName(gameState.mode, lang))}
            </div>
          </div>
        </div>
      </div>

      <div className="w-full shrink-0 pt-2 relative z-10 max-w-md mx-auto">
        <div className="mb-2"><CaseChronicle summary={summarizeCase(gameState)} /></div>
        {isHost ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary-danger"
                onClick={() => {
                  triggerHaptic('medium');
                  onDispatchAction?.({
                    type: 'TV_CONFIRM_RESTART',
                    payload: { roleAction: 'SWAP' },
                  });
                }}
                className="h-11 min-h-[44px] rounded-neo-control text-xs font-bold uppercase tracking-wider"
              >
                {g.swapRoles}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  triggerHaptic('medium');
                  onDispatchAction?.({
                    type: 'TV_CONFIRM_RESTART',
                    payload: { roleAction: 'SAME' },
                  });
                }}
                className="h-11 min-h-[44px] rounded-neo-control text-xs font-bold uppercase tracking-wider"
              >
                {g.sameRoles}
              </Button>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                triggerHaptic('light');
                onDispatchAction?.({ type: 'TV_EXIT_TO_LOBBY' });
              }}
              className="w-full h-11 min-h-[44px] rounded-neo-control text-xs font-bold uppercase tracking-wider text-zinc-200 border-white/15 hover:text-white"
            >
              {g.tvLobby}
            </Button>
          </div>
        ) : (
          <div className="neo-clearance-tag neo-clearance-tag--law w-full">
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 p-3 text-center text-xs text-zinc-300 font-sans flex items-center justify-center">
              <span>{g.waitingForTheHostSRematchDecision}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
