import { localizeEvent } from "../../i18n/events";
import { useTranslation } from "../../i18n/context";
import { getDefeatLabel } from "../../constants/gameMeta";
import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { Character, GameModeType, Role } from '../../types/game';
import { getKillerRoleName, getDetectiveRoleName, getGameModeTitle } from '../../constants/gameMeta';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { CaseChronicle, type CaseSummary } from '../CaseChronicle';
import { Button } from '../ui/Button';
import { Icons } from '../ui/Icons';
import { soundManager } from '../../utils/audio';

export type TvRematchRoleAction = 'SWAP' | 'RANDOM' | 'SAME';

export interface TvVictoryScreenProps {
  winner: Role;
  mode: GameModeType;
  killer?: Character;
  detective?: Character;
  killerNickname?: string;
  detectiveNickname?: string;
  elapsedTime?: string;
  chronicle?: CaseSummary;
  turnCount?: number;
  eliminatedCount?: number;
  onRestart: (roleAction?: TvRematchRoleAction) => void;
  onExitToLobby: () => void;
}

export const TvVictoryScreen: React.FC<TvVictoryScreenProps> = ({
  winner,
  mode,
  killer,
  detective,
  killerNickname,
  detectiveNickname,
  elapsedTime = '--:--',
  chronicle,
  turnCount = 0,
  eliminatedCount = 0,
  onRestart,
  onExitToLobby,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const tvCascadeEase = [0.22, 1, 0.36, 1] as const;
  const isKillerWinner = winner === 'KILLER';
  const [rematchRoleAction, setRematchRoleAction] = useState<TvRematchRoleAction>('SWAP');
  const [focusedControl, setFocusedControl] = useState<'RESTART' | 'LOBBY'>('RESTART');
  const chronicleRef = useRef<HTMLButtonElement>(null);
  const radioGroupRef = useRef<HTMLDivElement>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  const lobbyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const control = focusedControl === 'RESTART' ? restartRef.current : lobbyRef.current;
    control?.focus({ preventScroll: true });
  }, [focusedControl]);

  const killerRoleName = mode === 'SECRET_SERVICE' && killerNickname ? killerNickname : getKillerRoleName(mode, lang);
  const detectiveRoleName = mode === 'SECRET_SERVICE' && detectiveNickname ? detectiveNickname : getDetectiveRoleName(mode, lang);
  const modeTitle = getGameModeTitle(mode, lang);

  // Клавиатурная навигация D-Pad для пульта ТВ
  useEffect(() => {
    const ROLE_OPTIONS: TvRematchRoleAction[] = ['SWAP', 'RANDOM', 'SAME'];
    const focusRadio = (roleAction: TvRematchRoleAction) => {
      radioGroupRef.current
        ?.querySelector<HTMLButtonElement>(`[data-rematch-role="${roleAction}"]`)
        ?.focus({ preventScroll: true });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const isUp = e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19;
      const isDown = e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20;
      const isLeft = e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21;
      const isRight = e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22;
      const isConfirm = ['Enter', ' '].includes(e.key) || [13, 32, 23, 66].includes(e.keyCode);

      if (
        activeEl?.getAttribute('role') === 'radio' ||
        activeEl?.closest('[role="radiogroup"]')
      ) {
        const currentRole = (activeEl.getAttribute('data-rematch-role') as TvRematchRoleAction | null) ?? rematchRoleAction;
        const idx = ROLE_OPTIONS.indexOf(currentRole);
        if (isLeft) {
          e.preventDefault();
          soundManager.play('click');
          const next = ROLE_OPTIONS[(idx - 1 + ROLE_OPTIONS.length) % ROLE_OPTIONS.length];
          setRematchRoleAction(next);
          focusRadio(next);
          return;
        }
        if (isRight) {
          e.preventDefault();
          soundManager.play('click');
          const next = ROLE_OPTIONS[(idx + 1) % ROLE_OPTIONS.length];
          setRematchRoleAction(next);
          focusRadio(next);
          return;
        }
        if (isUp) {
          if (chronicleRef.current) {
            e.preventDefault();
            soundManager.play('click');
            chronicleRef.current.focus({ preventScroll: true });
          }
          return;
        }
        if (isDown) {
          e.preventDefault();
          soundManager.play('click');
          (focusedControl === 'RESTART' ? restartRef : lobbyRef).current?.focus({ preventScroll: true });
          return;
        }
        if (isConfirm) {
          e.preventDefault();
          soundManager.play('click');
          setRematchRoleAction(currentRole);
          return;
        }
        return;
      }

      if (chronicleRef.current && document.activeElement === chronicleRef.current) {
        if (isDown) {
          e.preventDefault();
          soundManager.play('click');
          focusRadio(rematchRoleAction);
          return;
        }
        if (isConfirm) {
          e.preventDefault();
          chronicleRef.current.click();
          return;
        }
        if (isLeft) {
          e.preventDefault();
          restartRef.current?.focus({ preventScroll: true });
          return;
        }
        if (isRight) {
          e.preventDefault();
          lobbyRef.current?.focus({ preventScroll: true });
          return;
        }
        return;
      }

      if (isUp) {
        e.preventDefault();
        soundManager.play('click');
        focusRadio(rematchRoleAction);
        return;
      }
      if (isLeft) {
        e.preventDefault();
        soundManager.play('click');
        setFocusedControl('RESTART');
      } else if (isRight) {
        e.preventDefault();
        soundManager.play('click');
        setFocusedControl('LOBBY');
      } else if (isConfirm) {
        e.preventDefault();
        soundManager.play('confirm');
        if (focusedControl === 'RESTART') {
          onRestart(rematchRoleAction);
        } else {
          onExitToLobby();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedControl, rematchRoleAction, onRestart, onExitToLobby]);

  const killerPortraitUrl = killer?.id ? getCharacterPortraitPath(killer.id) : '';
  const detectivePortraitUrl = detective?.id ? getCharacterPortraitPath(detective.id) : '';

  return (
    <div className="tv-root relative h-[100dvh] w-full bg-background-main text-white select-none overflow-hidden font-sans flex flex-col justify-between px-[3vw] py-[3vh] box-border">
      {/* Драматический нео-нуар градиент победы на угольной базе #07080B */}
      <div
        className={`absolute inset-0 pointer-events-none ${
          isKillerWinner
            ? 'bg-[image:var(--neo-tv-victory-threat-bg)]'
            : 'bg-[image:var(--neo-tv-victory-law-bg)]'
        }`}
      />
      <div
        className={`absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,${
          isKillerWinner ? 'rgba(225,29,72,0.12)' : 'rgba(37,99,235,0.12)'
        },transparent_60%)] pointer-events-none`}
      />

      {/* Верхняя строка статуса */}
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-3 relative z-10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
              isKillerWinner
                ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                : 'bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.9)]'
            }`}
          />
          <span className="text-xs lg:text-sm font-display uppercase tracking-[0.2em] text-zinc-300 font-bold whitespace-normal break-words leading-tight">
            {g.caseClosureReportCaps} {modeTitle}
          </span>
        </div>
        <div className="text-xs font-display uppercase tracking-wider text-zinc-300 font-bold shrink-0 whitespace-nowrap">
          {g.matchResult}
        </div>
      </div>

      {/* Центральная триумфальная зона (16:9 без скролла) */}
      <div className="flex-1 flex flex-col justify-center items-center gap-3 lg:gap-4 py-2 relative z-10 w-full max-w-6xl mx-auto min-h-0">
        {/* Акцентная карточка исхода партии */}
        <motion.div
          data-testid="tv-victory-outcome-card"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.26, delay: 0, ease: tvCascadeEase }}
          className={`neo-panel relative w-full rounded-neo-panel-large border border-t-2 px-4 py-3 sm:px-6 sm:py-4 lg:px-8 lg:py-5 overflow-hidden shrink-0 ${
            isKillerWinner
              ? 'border-rose-500/35 border-t-rose-500/90 bg-gradient-to-b from-rose-950/55 via-background-surface/90 to-background-main/95 shadow-[0_18px_48px_rgba(0,0,0,0.85),0_0_38px_rgba(225,29,72,0.22)]'
              : 'border-blue-500/35 border-t-blue-500/90 bg-gradient-to-b from-blue-950/55 via-background-surface/90 to-background-main/95 shadow-[0_18px_48px_rgba(0,0,0,0.85),0_0_38px_rgba(37,99,235,0.22)]'
          }`}
        >
          <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-5">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1 w-full sm:w-auto">
              <div
                aria-hidden="true"
                className={`w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 rounded-neo-panel border flex items-center justify-center shrink-0 ${
                  isKillerWinner
                    ? 'bg-rose-950/80 border-rose-500/60 text-rose-300 shadow-[0_0_24px_rgba(225,29,72,0.35)]'
                    : 'bg-blue-950/80 border-blue-500/60 text-blue-300 shadow-[0_0_24px_rgba(37,99,235,0.35)]'
                }`}
              >
                {isKillerWinner ? (
                  <Icons.Crosshair className="w-7 h-7 lg:w-8 lg:h-8" />
                ) : (
                  <Icons.Trophy className="w-7 h-7 lg:w-8 lg:h-8" />
                )}
              </div>
              <div className="min-w-0 text-center sm:text-left">
                <div
                  className={`text-xs sm:text-sm font-display uppercase tracking-[0.25em] font-bold mb-0.5 ${
                    isKillerWinner ? 'text-rose-300' : 'text-blue-300'
                  }`}
                >
                  {isKillerWinner ? g.crimeCommitted : g.caseSolved}
                </div>
                <h1
                  title={isKillerWinner ? g.victoryName(killerRoleName) : g.victoryName(detectiveRoleName)}
                  className={`text-2xl sm:text-4xl lg:text-5xl font-black uppercase tracking-wider font-display leading-tight whitespace-normal break-words [overflow-wrap:anywhere] max-w-full ${
                    isKillerWinner
                      ? 'text-rose-400 drop-shadow-[0_0_32px_rgba(244,63,94,0.45)]'
                      : 'text-blue-400 drop-shadow-[0_0_32px_rgba(59,130,246,0.45)]'
                  }`}
                >
                  {isKillerWinner ? g.victoryName(killerRoleName) : g.victoryName(detectiveRoleName)}
                </h1>
              </div>
            </div>

            {/* Компактная сводка материалов следствия */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.24, delay: shouldReduceMotion ? 0 : 0.14, ease: tvCascadeEase }}
              className="flex items-center gap-2 sm:gap-3 shrink-0"
            >
              <div className="rounded-neo-control border border-white/10 bg-background-main/80 px-3 py-1.5 text-center min-w-[76px]">
                <div className="text-lg lg:text-2xl font-mono font-black tabular-nums text-white leading-tight">{elapsedTime}</div>
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase">{g.time}</div>
              </div>
              <div className="rounded-neo-control border border-white/10 bg-background-main/80 px-3 py-1.5 text-center min-w-[76px]">
                <div className="text-lg lg:text-2xl font-display font-black tabular-nums text-white leading-tight">{turnCount}</div>
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase">{g.totalTurns}</div>
              </div>
              <div className="rounded-neo-control border border-white/10 bg-background-main/80 px-3 py-1.5 text-center min-w-[76px]">
                <div className="text-lg lg:text-2xl font-display font-black tabular-nums text-rose-400 leading-tight">{eliminatedCount}</div>
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase">{g.eliminated}</div>
              </div>
            </motion.div>
          </div>
        </motion.div>

        {/* Симметричная сетка раскрытия ролей (Преступник vs Сыщик) */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.28, delay: shouldReduceMotion ? 0 : 0.26, ease: tvCascadeEase }}
          className="grid grid-cols-2 gap-3 sm:gap-5 lg:gap-6 w-full flex-1 min-h-0 items-stretch max-h-[48dvh]"
        >
          {/* Левая карточка: Тайная личность преступника */}
          <div
            className={`neo-panel p-3 sm:p-4 lg:p-5 rounded-neo-panel-large border-t-2 shadow-neo-tv-panel flex flex-col justify-between min-h-0 min-w-0 overflow-hidden transition-colors ${
              isKillerWinner
                ? 'border-rose-400/70 border-t-rose-400 ring-1 ring-rose-500/35 shadow-[0_14px_38px_rgba(0,0,0,0.85),0_0_30px_rgba(225,29,72,0.22)]'
                : 'border-white/10 border-t-rose-500/55 bg-background-surface/75'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
              <span className="text-xs lg:text-sm font-display uppercase tracking-widest text-rose-300 font-bold">
                {g.criminalSSecretIdentity}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-neo-badge font-display text-[11px] lg:text-xs font-black uppercase tracking-wider ${
                  isKillerWinner
                    ? 'bg-rose-600 text-white shadow-[0_0_12px_rgba(225,29,72,0.45)]'
                    : 'bg-zinc-900 border border-white/10 text-zinc-300'
                }`}
              >
                {isKillerWinner ? g.winner : g.defeat}
              </span>
            </div>

            <div className="flex-1 min-h-0 flex items-center gap-3 sm:gap-4 lg:gap-5">
              <div className="relative aspect-[3/4] h-full max-w-[35%] max-h-[min(24dvh,18rem)] sm:max-h-[min(27dvh,22rem)] rounded-neo-panel overflow-hidden border border-rose-500/45 shadow-neo-card bg-background-main shrink-0">
                {killerPortraitUrl ? (
                  <img
                    src={killerPortraitUrl}
                    alt={killer?.name || g.criminal}
                    className={`w-full h-full object-cover object-top ${
                      !isKillerWinner ? 'grayscale contrast-110 brightness-75' : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-400 font-sans text-xs">
                    {g.noPhotoCaps}
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent pointer-events-none" />
                {!isKillerWinner && killer?.isArrested ? (
                  <div
                    className={`neo-arrest-gate ${shouldReduceMotion ? '' : 'neo-arrest-gate--animate'}`}
                    aria-hidden="true"
                  >
                    <div className="neo-arrest-bars" />
                    <div className="neo-arrest-flash" />
                    <div
                      data-testid="tv-victory-stamp-band"
                      className="neo-arrest-stamp neo-stamp-band--arrested"
                    >
                      <span className="neo-stamp-band-text">
                        {localizeEvent(getDefeatLabel(killer), g)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="neo-stamp-band-zone neo-stamp-band-zone--victory" aria-hidden="true">
                    <div
                      data-testid="tv-victory-stamp-band"
                      className={`neo-stamp-band ${
                        isKillerWinner
                          ? 'neo-stamp-band--dead'
                          : killer?.unmaskedSpyIndex !== undefined
                            ? 'neo-stamp-band--exposed'
                            : killer?.isAlive === false
                              ? 'neo-stamp-band--dead'
                              : 'neo-stamp-band--neutral'
                      }`}
                    >
                      <span className="neo-stamp-band-text">
                        {isKillerWinner ? g.victory : localizeEvent(getDefeatLabel(killer), g)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 overflow-hidden flex flex-col justify-center text-left gap-1.5">
                <span
                  title={killerRoleName}
                  className="inline-block max-w-full w-fit whitespace-normal break-words leading-tight px-2 py-0.5 rounded-neo-badge border border-rose-500/40 bg-rose-950/60 text-xs font-display font-bold uppercase tracking-wider text-rose-200"
                >
                  {killerRoleName}
                </span>
                <div
                  title={killer?.name || g.unknown}
                  className="text-lg sm:text-xl lg:text-2xl 2xl:text-3xl font-black text-white font-display uppercase whitespace-normal break-words [overflow-wrap:anywhere] line-clamp-2 leading-tight"
                >
                  {killer?.name || g.unknown}
                </div>
                <div className="pt-2 mt-1 border-t border-border-subtle flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs lg:text-sm text-zinc-400 min-w-0 overflow-hidden">
                  <span className="font-sans font-bold uppercase shrink-0">{g.playerCaps}</span>
                  <span
                    title={killerNickname || g.criminalAgent}
                    className="font-bold text-white whitespace-normal break-words [overflow-wrap:anywhere] line-clamp-2 min-w-0 leading-tight"
                  >
                    {killerNickname || g.criminalAgent}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Правая карточка: Раскрытие роли детектива */}
          <div
            className={`neo-panel p-3 sm:p-4 lg:p-5 rounded-neo-panel-large border-t-2 shadow-neo-tv-panel flex flex-col justify-between min-h-0 min-w-0 overflow-hidden transition-colors ${
              !isKillerWinner
                ? 'border-blue-400/70 border-t-blue-400 ring-1 ring-blue-500/35 shadow-[0_14px_38px_rgba(0,0,0,0.85),0_0_30px_rgba(37,99,235,0.22)]'
                : 'border-white/10 border-t-blue-500/55 bg-background-surface/75'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
              <span className="text-xs lg:text-sm font-display uppercase tracking-widest text-blue-300 font-bold">
                {g.caseFiles}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-neo-badge font-display text-[11px] lg:text-xs font-black uppercase tracking-wider ${
                  !isKillerWinner
                    ? 'bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.45)]'
                    : 'bg-zinc-900 border border-white/10 text-zinc-300'
                }`}
              >
                {!isKillerWinner ? g.winner : localizeEvent(getDefeatLabel(detective), g)}
              </span>
            </div>

            <div className="flex-1 min-h-0 flex items-center gap-3 sm:gap-4 lg:gap-5">
              <div className="relative aspect-[3/4] h-full max-w-[35%] max-h-[min(24dvh,18rem)] sm:max-h-[min(27dvh,22rem)] rounded-neo-panel overflow-hidden border border-blue-500/45 shadow-neo-card bg-background-main shrink-0">
                {detectivePortraitUrl ? (
                  <img
                    src={detectivePortraitUrl}
                    alt={detective?.name || g.detective}
                    className={`w-full h-full object-cover object-top ${
                      isKillerWinner ? 'grayscale contrast-110 brightness-75' : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-400 font-sans text-xs">
                    {g.detectiveCaps}
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />
              </div>

              <div className="min-w-0 flex-1 overflow-hidden flex flex-col justify-center text-left gap-1.5">
                <span
                  title={detectiveRoleName}
                  className="inline-block max-w-full w-fit whitespace-normal break-words leading-tight px-2 py-0.5 rounded-neo-badge border border-blue-500/40 bg-blue-950/60 text-xs font-display font-bold uppercase tracking-wider text-blue-200"
                >
                  {detectiveRoleName}
                </span>
                <div
                  title={detective?.name || g.investigationTeam}
                  className="text-lg sm:text-xl lg:text-2xl 2xl:text-3xl font-black text-white font-display uppercase whitespace-normal break-words [overflow-wrap:anywhere] line-clamp-2 leading-tight"
                >
                  {detective?.name || g.investigationTeam}
                </div>
                <div className="pt-2 mt-1 border-t border-border-subtle flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs lg:text-sm text-zinc-400 min-w-0 overflow-hidden">
                  <span className="font-sans font-bold uppercase shrink-0">{g.playerCaps}</span>
                  <span
                    title={detectiveNickname || g.investigatingAgent}
                    className="font-bold text-white whitespace-normal break-words [overflow-wrap:anywhere] line-clamp-2 min-w-0 leading-tight"
                  >
                    {detectiveNickname || g.investigatingAgent}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Нижняя панель действий (D-Pad TV навигация) */}
      <div className="w-full relative z-10 shrink-0 pt-2.5 border-t border-border-subtle flex flex-col items-center gap-2.5">
        {chronicle && <CaseChronicle summary={chronicle} buttonRef={chronicleRef} />}
        <div
          ref={radioGroupRef}
          className="inline-flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-neo-panel bg-background-surface/90 border border-white/10 shadow-inner"
          role="radiogroup"
          aria-label={g.rematchRoles}
        >
          {([
            { id: 'SWAP', label: g.swapRolesLabel },
            { id: 'RANDOM', label: g.rndRandomRoles },
            { id: 'SAME', label: g.sameRolesLabel },
          ] as const).map((opt) => {
            const isSelected = rematchRoleAction === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                data-rematch-role={opt.id}
                aria-checked={isSelected}
                onClick={() => {
                  soundManager.play('click');
                  setRematchRoleAction(opt.id);
                }}
                className={`neo-btn min-h-[44px] px-3.5 py-1.5 rounded-neo-control text-xs lg:text-sm font-display font-bold uppercase tracking-wider cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                  isSelected
                    ? 'neo-btn-law text-blue-50 shadow-[0_0_15px_rgba(37,99,235,0.35)]'
                    : 'neo-btn-secondary text-zinc-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-3 sm:gap-4 w-full max-w-2xl">
          <Button
            ref={restartRef}
            variant={focusedControl === 'RESTART' ? 'primary-danger' : 'secondary'}
            data-tv-victory-btn="restart"
            tabIndex={0}
            onFocus={() => setFocusedControl('RESTART')}
            onClick={() => {
              soundManager.play('confirm');
              onRestart(rematchRoleAction);
            }}
            className={`neo-btn flex-[1.35] min-h-[48px] lg:h-14 rounded-neo-panel font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
              focusedControl === 'RESTART'
                ? 'neo-btn-danger text-white shadow-[0_0_30px_rgba(225,29,72,0.5)] scale-102'
                : 'neo-btn-secondary text-zinc-300 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5">
              <Icons.Undo className="w-4 h-4" />
              <span>{g.playAgainRematch}</span>
            </div>
          </Button>

          <Button
            ref={lobbyRef}
            variant={focusedControl === 'LOBBY' ? 'primary' : 'secondary'}
            data-tv-victory-btn="lobby"
            tabIndex={0}
            onFocus={() => setFocusedControl('LOBBY')}
            onClick={() => {
              soundManager.play('confirm');
              onExitToLobby();
            }}
            className={`neo-btn flex-1 min-h-[48px] lg:h-14 rounded-neo-panel font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
              focusedControl === 'LOBBY'
                ? 'neo-btn-law text-white shadow-[0_0_30px_rgba(37,99,235,0.5)] scale-102'
                : 'neo-btn-secondary text-zinc-300 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5">
              <Icons.Home className="w-4 h-4" />
              <span>{g.tvLobby}</span>
            </div>
          </Button>
        </div>

        <div className="text-xs lg:text-sm font-sans uppercase tracking-wider font-semibold text-zinc-400 flex items-center gap-2">
          <span>{g.dPadLeftRightSelectEnter}</span>
        </div>
      </div>
    </div>
  );
};
