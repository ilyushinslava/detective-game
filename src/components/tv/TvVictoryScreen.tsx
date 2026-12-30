import { localizeEvent } from "../../i18n/events";
import { useTranslation } from "../../i18n/context";
import { getDefeatLabel } from "../../constants/gameMeta";
import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { Character, GameModeType, Role, SpyPlayer } from '../../types/game';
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
  otherAgents?: Pick<SpyPlayer, 'id' | 'name' | 'trophies'>[];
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
  otherAgents,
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
  const standings = mode === 'SECRET_SERVICE' && otherAgents?.length ? otherAgents : undefined;
  const split = standings && standings.length >= 6 ? Math.ceil(standings.length / 2) : 0;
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

  const winnerChar = isKillerWinner ? killer : detective;
  const loserChar = isKillerWinner ? detective : killer;
  const winnerPortraitUrl = isKillerWinner ? killerPortraitUrl : detectivePortraitUrl;
  const loserPortraitUrl = isKillerWinner ? detectivePortraitUrl : killerPortraitUrl;
  const winnerRoleName = isKillerWinner ? killerRoleName : detectiveRoleName;
  const loserRoleName = isKillerWinner ? detectiveRoleName : killerRoleName;
  const winnerNickname = isKillerWinner
    ? (killerNickname || g.criminalAgent)
    : (detectiveNickname || g.investigatingAgent);
  const loserNickname = isKillerWinner
    ? (detectiveNickname || g.investigatingAgent)
    : (killerNickname || g.criminalAgent);
  const winnerFallbackName = isKillerWinner ? g.unknown : g.investigationTeam;
  const loserFallbackName = isKillerWinner ? g.investigationTeam : g.unknown;

  const loserStampClass = loserChar?.isArrested
    ? 'neo-stamp-band--arrested'
    : loserChar?.unmaskedSpyIndex !== undefined
      ? 'neo-stamp-band--exposed'
      : loserChar?.isAlive === false
        ? 'neo-stamp-band--dead'
        : 'neo-stamp-band--neutral';
  const loserStampLabel = localizeEvent(getDefeatLabel(loserChar), g);

  return (
    <div className="tv-root relative h-screen h-[100dvh] w-full bg-background-main text-white select-none overflow-hidden font-sans flex flex-col justify-between px-[3vw] py-[2.5vh] box-border">
      {/* Драматический нео-нуар градиент победы на угольной базе #07080B */}
      <div
        className={`absolute top-0 right-0 bottom-0 left-0 pointer-events-none ${
          isKillerWinner
            ? 'bg-[image:var(--neo-tv-victory-threat-bg)]'
            : 'bg-[image:var(--neo-tv-victory-law-bg)]'
        }`}
      />
      <div
        className={`absolute top-0 right-0 bottom-0 left-0 bg-[radial-gradient(circle_at_bottom_left,${
          isKillerWinner ? 'rgba(225,29,72,0.12)' : 'rgba(37,99,235,0.12)'
        },transparent_60%)] pointer-events-none`}
      />

      {/* Верхняя строка статуса */}
      <div className="flex items-center justify-between space-x-3 border-b border-white/[0.08] pb-3 relative z-10 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
              isKillerWinner ? 'bg-rose-500' : 'bg-blue-500'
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

      {/* Центральный кинематографичный сплит (Вариант A, 16:9 без скролла и без «коробки в коробке») */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[2fr_3fr] gap-6 lg:gap-10 py-4 relative z-10 w-full max-w-7xl mx-auto items-stretch">
        {/* Левая колонка: чистый портрет победителя (object-cover object-top) */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.26, ease: tvCascadeEase }}
          className="relative rounded-neo-panel-large overflow-hidden border border-white/10 bg-background-surface min-h-0 flex flex-col justify-end"
        >
          {winnerPortraitUrl ? (
            <>
              <img
                src={winnerPortraitUrl}
                alt={winnerChar?.name || winnerFallbackName}
                className="absolute top-0 right-0 bottom-0 left-0 w-full h-full object-cover object-top contrast-105"
              />
              <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-background-main via-background-main/80 to-transparent pointer-events-none" />
            </>
          ) : (
            <div className="absolute top-0 right-0 bottom-0 left-0 flex items-center justify-center text-zinc-400 font-sans text-sm">
              {isKillerWinner ? g.noPhotoCaps : g.detectiveCaps}
            </div>
          )}

          <div className="relative z-10 p-5 lg:p-7 flex flex-col space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center space-x-2">
              <span
                className={`px-2.5 py-0.5 rounded-neo-badge font-display text-xs font-black uppercase tracking-wider text-white ${
                  isKillerWinner ? 'bg-rose-600' : 'bg-blue-600'
                }`}
              >
                {g.winner}
              </span>
              <span
                title={winnerRoleName}
                className={`font-mono text-xs lg:text-sm font-bold uppercase tracking-wider whitespace-normal break-words leading-tight ${
                  isKillerWinner ? 'text-rose-300' : 'text-blue-300'
                }`}
              >
                {winnerRoleName}
              </span>
            </div>

            <div
              title={winnerChar?.name || winnerFallbackName}
              className="text-2xl sm:text-3xl lg:text-4xl font-black text-white font-display uppercase whitespace-normal break-words [overflow-wrap:anywhere] leading-tight"
            >
              {winnerChar?.name || winnerFallbackName}
            </div>

            <div className="pt-1.5 border-t border-white/15 flex flex-wrap items-baseline space-x-2 text-xs lg:text-sm text-zinc-300 min-w-0">
              <span className="font-sans font-bold uppercase text-zinc-400 shrink-0">{g.playerCaps}</span>
              <span
                title={winnerNickname}
                className="font-bold text-white whitespace-normal break-words [overflow-wrap:anywhere] min-w-0 leading-tight"
              >
                {winnerNickname}
              </span>
            </div>
          </div>
        </motion.div>

        {/* Правая колонка: вердикт, плоская телеметрия, соперник и управление D-Pad */}
        <motion.div
          data-testid="tv-victory-outcome-card"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.26, ease: tvCascadeEase }}
          className={`flex flex-col justify-between min-h-0 min-w-0 py-1 ${standings ? 'space-y-2' : 'space-y-4'}`}
        >
          <div className={`flex flex-col min-w-0 ${standings ? 'space-y-2' : 'space-y-4'}`}>
            {/* Заголовок исхода */}
            <div className="min-w-0">
              {!standings && <div
                className={`text-xs sm:text-sm font-display uppercase tracking-[0.22em] font-bold mb-1 ${
                  isKillerWinner ? 'text-rose-300' : 'text-blue-300'
                }`}
              >
                {isKillerWinner ? g.crimeCommitted : g.caseSolved}
              </div>}
              <h1
                title={g.victoryName(winnerRoleName)}
                className={`${standings ? 'text-3xl lg:text-4xl' : 'text-3xl sm:text-5xl lg:text-6xl'} font-black uppercase tracking-wider font-display leading-none whitespace-normal break-words [overflow-wrap:anywhere] ${
                  isKillerWinner ? 'text-rose-400' : 'text-blue-400'
                }`}
              >
                {g.victoryName(winnerRoleName)}
              </h1>
            </div>

            {/* Плоская строка статистики на тонких разделителях */}
            <div className="grid grid-cols-3 divide-x divide-white/[0.08] border-y border-white/[0.08] py-3">
              <div className="pr-4">
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase tracking-wider">
                  {g.time}
                </div>
                <div className="text-xl lg:text-3xl font-mono font-black tabular-nums text-white leading-tight mt-0.5">
                  {elapsedTime}
                </div>
              </div>
              <div className="px-4">
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase tracking-wider">
                  {g.totalTurns}
                </div>
                <div className="text-xl lg:text-3xl font-display font-black tabular-nums text-white leading-tight mt-0.5">
                  {turnCount}
                </div>
              </div>
              <div className="pl-4">
                <div className="text-[11px] font-sans font-semibold text-zinc-400 uppercase tracking-wider">
                  {g.eliminated}
                </div>
                <div className="text-xl lg:text-3xl font-display font-black tabular-nums text-rose-400 leading-tight mt-0.5">
                  {eliminatedCount}
                </div>
              </div>
            </div>

            {standings ? (
              <div className={split ? 'grid grid-cols-2 gap-6' : ''}>
                {(split ? [standings.slice(0, split), standings.slice(split)] : [standings]).map((column, index) => (
                  <ul key={index} className="min-w-0 divide-y divide-white/10">
                    {column.map(agent => (
                      <li key={agent.id} className="flex items-center justify-between space-x-3 py-2 text-lg leading-tight">
                        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{agent.name}</span>
                        <span className="flex shrink-0 items-center space-x-2 font-mono tabular-nums">
                          <Icons.Trophy className="w-5 h-5 text-zinc-400" />
                          <span>{agent.trophies}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            ) : (
            <div className="flex items-center justify-between space-x-4 pb-4 border-b border-white/[0.08] min-w-0">
              <div className="flex items-center space-x-4 min-w-0 flex-1">
                <div className="relative aspect-[3/4] h-20 lg:h-24 rounded-neo-card overflow-hidden border border-white/15 bg-background-surface shrink-0">
                  {loserPortraitUrl ? (
                    <img
                      src={loserPortraitUrl}
                      alt={loserChar?.name || loserFallbackName}
                      className="w-full h-full object-cover object-top grayscale contrast-110 brightness-75"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-500 text-xs">
                      {isKillerWinner ? g.detectiveCaps : g.noPhotoCaps}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col space-y-0.5">
                  <span
                    title={loserRoleName}
                    className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-400 whitespace-normal break-words leading-tight"
                  >
                    {loserRoleName}
                  </span>
                  <div
                    title={loserChar?.name || loserFallbackName}
                    className="text-lg lg:text-2xl font-black text-zinc-100 font-display uppercase whitespace-normal break-words [overflow-wrap:anywhere] leading-tight"
                  >
                    {loserChar?.name || loserFallbackName}
                  </div>
                  <div className="flex flex-wrap items-baseline space-x-2 text-xs lg:text-sm text-zinc-400 min-w-0">
                    <span className="font-sans font-bold uppercase shrink-0">{g.playerCaps}</span>
                    <span
                      title={loserNickname}
                      className="font-bold text-zinc-200 whitespace-normal break-words [overflow-wrap:anywhere] min-w-0 leading-tight"
                    >
                      {loserNickname}
                    </span>
                  </div>
                </div>
              </div>

              <div
                data-testid="tv-victory-stamp-band"
                className={`px-3 py-1.5 rounded-neo-badge border font-display text-xs lg:text-sm font-black uppercase tracking-widest shrink-0 ${loserStampClass} ${
                  loserChar?.isArrested
                    ? 'border-blue-500/50 bg-blue-950/50 text-blue-200'
                    : 'border-rose-500/45 bg-rose-950/45 text-rose-200'
                }`}
              >
                <span className="neo-stamp-band-text">{loserStampLabel}</span>
              </div>
            </div>
            )}
          </div>

          {/* Нижняя зона управления (D-Pad TV навигация) */}
          <div className="w-full shrink-0 flex flex-col items-stretch space-y-3">
            {chronicle && (
              <div className="flex justify-start">
                <CaseChronicle summary={chronicle} buttonRef={chronicleRef} />
              </div>
            )}

            <div
              ref={radioGroupRef}
              className="inline-flex flex-wrap items-center space-x-2"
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
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-neo-control border text-xs lg:text-sm font-display font-bold uppercase tracking-wider cursor-pointer transition-colors motion-reduce:transition-none focus:ring-2 focus:ring-blue-400/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                      isSelected
                        ? 'bg-white/10 border-white/30 text-white'
                        : 'bg-transparent border-white/10 text-zinc-400 hover:text-white hover:border-white/20'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center space-x-3 w-full">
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
                className={`neo-btn flex-[1.4] min-h-[52px] rounded-neo-control font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
                  focusedControl === 'RESTART'
                    ? 'neo-btn-danger text-white shadow-[0_10px_28px_rgba(225,29,72,0.4)]'
                    : 'neo-btn-secondary text-zinc-300 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-center space-x-2.5">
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
                className={`neo-btn flex-1 min-h-[52px] rounded-neo-control font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
                  focusedControl === 'LOBBY'
                    ? 'neo-btn-law text-white'
                    : 'neo-btn-secondary text-zinc-300 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-center space-x-2.5">
                  <Icons.Home className="w-4 h-4" />
                  <span>{g.tvLobby}</span>
                </div>
              </Button>
            </div>

            <div className="text-xs font-sans uppercase tracking-wider font-semibold text-zinc-400">
              <span>{g.dPadLeftRightSelectEnter}</span>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
