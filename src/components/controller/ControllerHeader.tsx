import { useTranslation } from "../../i18n/context";
import React from 'react';
import type { Character } from '../../types/game';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { hapticSelection, hapticImpactLight, hapticImpactMedium } from '../../utils/haptics';
import { getOnboardingTipCopy } from '../../utils/onboardingTips';
import { OnboardingTooltip } from '../ui/OnboardingTooltip';
import { Icons as UiIcons } from '../ui/Icons';
import { ControllerIcons as Icons } from './controllerIcons';

interface ControllerHeaderProps {
  isKiller: boolean;
  roleName: string;
  myCharacter: Character | null;
  winConditionLabel: string;
  isPeekingCharacter: boolean;
  setIsPeekingCharacter: React.Dispatch<React.SetStateAction<boolean>>;
  roleHoldTip: {
    isVisible: boolean;
    dismiss: () => void;
  };
  isLocalSfxEnabled: boolean;
  onToggleLocalSfx: () => void;
  onOpenRules: () => void;
  onOpenNotebook: () => void;
  isHost: boolean;
  onOpenTvRemote: () => void;
  onExit?: () => void;
}

export const ControllerHeader: React.FC<ControllerHeaderProps> = ({
  isKiller,
  roleName,
  myCharacter,
  winConditionLabel,
  isPeekingCharacter,
  setIsPeekingCharacter,
  roleHoldTip,
  isLocalSfxEnabled,
  onToggleLocalSfx,
  onOpenRules,
  onOpenNotebook,
  isHost,
  onOpenTvRemote,
  onExit,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  return (
  <div className="flex flex-col gap-1.5 relative z-20 shrink-0">
    <div className="controller-header flex flex-col sm:flex-row sm:items-center border-b border-white/10 pb-1.5 sm:pb-2.5 gap-2">
      <div className="relative flex-1 min-w-0">
        <div
          data-testid="controller-secret-role-card"
        style={{ '--neo-vf-color': isKiller ? 'var(--neo-viewfinder-threat)' : 'var(--neo-viewfinder-law)' } as React.CSSProperties}
        className={`neo-dossier-folder ${
          isKiller ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
        } min-w-0 select-none`}
      >
        <div className="neo-dossier-folder-spine" aria-hidden="true" />
        <div
          aria-hidden="true"
          className={`${isKiller ? 'classified-stripes' : 'classified-stripes-law'} absolute inset-0 pointer-events-none transition-opacity duration-200 ${
            isPeekingCharacter ? 'opacity-0' : 'opacity-25'
          }`}
        />
        <div className="relative z-10 flex-1 min-w-0 flex flex-col">
          <div className="flex items-center gap-2 p-1.5 sm:p-2 min-w-0">
            {/* Портрет тайного персонажа в видоискателе */}
            <div
              onPointerDown={() => {
                hapticImpactLight();
                setIsPeekingCharacter(true);
                if (roleHoldTip.isVisible) roleHoldTip.dismiss();
              }}
              onPointerUp={() => setIsPeekingCharacter(false)}
              onPointerLeave={() => setIsPeekingCharacter(false)}
              onPointerCancel={() => setIsPeekingCharacter(false)}
              onContextMenu={(e) => e.preventDefault()}
              className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-badge bg-background-main/90 border border-white/15 shrink-0 flex items-center justify-center overflow-visible cursor-pointer touch-manipulation"
            >
              <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
              <div className="w-full h-full rounded-md overflow-hidden flex items-center justify-center bg-zinc-950">
                {isPeekingCharacter && myCharacter ? (
                  <img
                    src={getCharacterPortraitPath(myCharacter.id)}
                    alt={myCharacter.name}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <span className="text-zinc-400">
                    <Icons.Eye />
                  </span>
                )}
              </div>
            </div>

            {/* Роль и имя */}
            <div className="min-w-0 flex-1 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`font-display text-[11px] sm:text-xs font-bold uppercase px-1.5 py-0.5 rounded-neo-badge tracking-wider min-w-0 break-words ${
                    isKiller
                      ? 'bg-rose-950/90 border border-rose-500/60 text-rose-100'
                      : 'bg-blue-950/90 border border-blue-500/60 text-blue-100'
                  }`}
                >
                  {roleName}
                </span>
              </div>
              <span className="text-xs sm:text-sm font-bold text-zinc-100 leading-tight whitespace-normal break-words select-none">
                {isPeekingCharacter ? (myCharacter?.name || '••••••••') : '••••••••'}
              </span>
            </div>

            {/* Тактический тумблер скрытия/показа роли */}
            <button
              type="button"
              data-testid="secret-role-toggle-btn"
              aria-pressed={isPeekingCharacter}
              aria-label={isPeekingCharacter ? g.hideRole : g.showRole}
              title={isPeekingCharacter ? g.hideRole : g.showRole}
              onClick={() => {
                hapticSelection();
                if (!isPeekingCharacter && roleHoldTip.isVisible) {
                  roleHoldTip.dismiss();
                }
                setIsPeekingCharacter((prev) => !prev);
              }}
              className={`w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-neo-control border flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                isPeekingCharacter
                  ? isKiller
                    ? 'bg-rose-950/85 border-rose-500/70 text-rose-200'
                    : 'bg-blue-950/85 border-blue-500/70 text-blue-200'
                  : 'bg-background-main/80 border-white/15 text-zinc-300 hover:border-white/30'
              }`}
            >
              <Icons.Eye />
            </button>
          </div>

          {/* Перфорация к условию победы (на мобильных раскрывается при просмотре роли для экономии высоты) */}
          <div
            data-peeking={isPeekingCharacter ? 'true' : 'false'}
            className={`controller-header-subrow neo-dossier-perforation px-2 py-1 items-center justify-between gap-2 text-[11px] font-mono text-zinc-300 leading-none ${
              isPeekingCharacter ? 'flex' : 'hidden sm:flex'
            }`}
          >
            <span className="whitespace-normal break-words">{winConditionLabel}</span>
            <span className={isPeekingCharacter ? (isKiller ? 'text-rose-300' : 'text-blue-300') : 'text-zinc-400'}>
              {isPeekingCharacter ? g.revealed : g.secret}
            </span>
          </div>
        </div>
      </div>
    </div>
    <div className="flex items-center justify-end gap-1.5 shrink-0">
      {/* Тумблер звука контроллера: Touch target ≥ 44×44px */}
      <button
        type="button"
        onClick={onToggleLocalSfx}
        aria-label={isLocalSfxEnabled ? g.controllerSoundOn : g.controllerSoundOffMuted}
        title={isLocalSfxEnabled ? g.controllerSoundOn : g.controllerSoundOffMuted}
        className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
          isLocalSfxEnabled
            ? 'neo-button-law text-blue-100'
            : 'neo-button-secondary text-zinc-400 hover:text-zinc-200'
        }`}
      >
        {isLocalSfxEnabled ? <UiIcons.VolumeOn className="w-4 h-4" /> : <UiIcons.VolumeOff className="w-4 h-4" />}
      </button>

      {/* Кнопка ПРАВИЛА И РОЛИ (?) */}
      <button
        type="button"
        onClick={() => {
          hapticImpactLight();
          onOpenRules();
        }}
        aria-label={g.rulesAndRoles}
        title={g.rulesAndRoles}
        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn neo-button-secondary text-zinc-100 flex items-center justify-center font-display font-bold text-base touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
      >
        ?
      </button>

      {/* Кнопка БЛОКНОТ */}
      <button
        type="button"
        onClick={() => {
          hapticImpactLight();
          onOpenNotebook();
        }}
        aria-label={g.notebook}
        className="h-11 min-w-[44px] min-h-[44px] rounded-neo-control justify-center px-2.5 sm:px-3 neo-btn neo-button-secondary text-xs font-sans font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-1.5 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
      >
        <Icons.Notebook />
        <span className="hidden sm:inline">{g.notebookCaps}</span>
      </button>

      {/* Кнопка [ ТВ ] для Хоста */}
      {isHost && (
        <button
          type="button"
          data-testid="host-tv-remote-btn"
          onClick={() => {
            hapticImpactMedium();
            onOpenTvRemote();
          }}
          title={g.hostTvRemote}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn neo-button-law text-blue-100 flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
        >
          <UiIcons.Tv className="w-4 h-4" />
        </button>
      )}

      {/* Кнопка Выйти */}
      {onExit && !isHost && (
        <button
          type="button"
          onClick={() => {
            hapticImpactLight();
            onExit();
          }}
          className="h-11 min-w-[44px] min-h-[44px] px-2 text-xs font-sans font-bold uppercase tracking-wider text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center justify-center rounded-neo-control hover:bg-zinc-900/40 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
        >
          {g.exit}
        </button>
      )}
    </div>
    </div>
    {roleHoldTip.isVisible && (
      <OnboardingTooltip
        message={getOnboardingTipCopy('role_hold_peek', lang)}
        onDismiss={roleHoldTip.dismiss}
        placement="inline"
        tone={isKiller ? 'threat' : 'law'}
        testId="onboarding-tip-role-hold"
        className="!mb-0"
      />
    )}
  </div>
);
};
