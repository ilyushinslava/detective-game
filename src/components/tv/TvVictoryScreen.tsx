import React, { useState, useEffect, useRef } from 'react';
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
  const isKillerWinner = winner === 'KILLER';
  const [rematchRoleAction, setRematchRoleAction] = useState<TvRematchRoleAction>('SWAP');
  const [focusedControl, setFocusedControl] = useState<'RESTART' | 'LOBBY'>('RESTART');
  const chronicleRef = useRef<HTMLButtonElement>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  const lobbyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const control = focusedControl === 'RESTART' ? restartRef.current : lobbyRef.current;
    control?.focus({ preventScroll: true });
  }, [focusedControl]);

  const killerRoleName = mode === 'SECRET_SERVICE' && killerNickname ? killerNickname : getKillerRoleName(mode);
  const detectiveRoleName = mode === 'SECRET_SERVICE' && detectiveNickname ? detectiveNickname : getDetectiveRoleName(mode);
  const modeTitle = getGameModeTitle(mode);

  // Клавиатурная навигация D-Pad для пульта ТВ
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (chronicleRef.current && (e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19)) {
        e.preventDefault();
        chronicleRef.current.focus({ preventScroll: true });
        return;
      }
      if (chronicleRef.current && document.activeElement === chronicleRef.current) {
        if (e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20) {
          e.preventDefault();
          (focusedControl === 'RESTART' ? restartRef : lobbyRef).current?.focus();
          return;
        }
        if (['Enter', ' '].includes(e.key) || [13, 32, 23, 66].includes(e.keyCode)) {
          e.preventDefault();
          chronicleRef.current.click();
          return;
        }
        if (e.key === 'ArrowLeft' || e.keyCode === 21) restartRef.current?.focus();
        if (e.key === 'ArrowRight' || e.keyCode === 22) lobbyRef.current?.focus();
      }
      if (e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21) {
        e.preventDefault();
        soundManager.play('click');
        setFocusedControl('RESTART');
      } else if (e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22) {
        e.preventDefault();
        soundManager.play('click');
        setFocusedControl('LOBBY');
      } else if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32 || e.keyCode === 23 || e.keyCode === 66) {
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
    <div className="tv-root relative h-[100dvh] w-full bg-background-main text-white select-none overflow-hidden font-sans flex flex-col justify-between p-4 sm:p-6 lg:p-8 box-border">
      {/* Драматический нео-нуар градиент победы на угольной базе #07080B */}
      <div
        className={`absolute inset-0 bg-[radial-gradient(ellipse_120%_80%_at_50%_-10%,${
          isKillerWinner ? '#3b0816_0%,#14080e_45%' : '#0b1e42_0%,#09101d_45%'
        },rgb(var(--neo-background-main))_100%)] pointer-events-none`}
      />
      <div
        className={`absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,${
          isKillerWinner ? 'rgba(225,29,72,0.12)' : 'rgba(37,99,235,0.12)'
        },transparent_60%)] pointer-events-none`}
      />

      {/* Верхняя строка статуса */}
      <div className="flex items-center justify-between border-b border-border-subtle pb-3 relative z-10 shrink-0">
        <div className="flex items-center gap-3">
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
              isKillerWinner
                ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                : 'bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.9)]'
            }`}
          />
          <span className="text-xs lg:text-sm font-display uppercase tracking-[0.2em] text-zinc-300 font-bold">
            ПРОТОКОЛ ЗАКРЫТИЯ ДЕЛА • {modeTitle}
          </span>
        </div>
        <div className="text-xs font-display uppercase tracking-wider text-zinc-300 font-bold">
          РЕЗУЛЬТАТ ПАРТИИ
        </div>
      </div>

      {/* Центральная триумфальная зона (16:9 без скролла) */}
      <div className="flex-1 flex flex-col justify-center items-center py-2 relative z-10 w-full max-w-6xl mx-auto min-h-0">
        {/* Главный заголовок триумфа */}
        <div className="neo-enter-dossier text-center mb-4 lg:mb-6 shrink-0">
          <div
            className={`text-xs sm:text-sm font-display uppercase tracking-[0.25em] font-bold mb-1.5 ${
              isKillerWinner ? 'text-rose-400' : 'text-blue-400'
            }`}
          >
            {isKillerWinner ? 'ПРЕСТУПЛЕНИЕ СОВЕРШЕНО' : 'ДЕЛО РАСКРЫТО'}
          </div>
          <h1
            className={`text-3xl sm:text-4xl lg:text-5xl font-black uppercase tracking-wider font-display drop-shadow-lg ${
              isKillerWinner
                ? 'text-rose-500 drop-shadow-[0_0_35px_rgba(244,63,94,0.45)]'
                : 'text-blue-500 drop-shadow-[0_0_35px_rgba(59,130,246,0.45)]'
            }`}
          >
            {isKillerWinner ? `ПОБЕДА: ${killerRoleName}` : `ПОБЕДА: ${detectiveRoleName}`}
          </h1>
        </div>

        {/* Сетка досье и разоблачения тайной личности */}
        <div className="neo-enter-dossier grid grid-cols-2 gap-2 sm:gap-6 lg:gap-8 w-full items-stretch max-h-[58vh]">
          {/* Левая колонка: Сорванная маска преступника */}
          <div className="neo-panel p-2 sm:p-4 lg:p-6 rounded-neo-panel-large border-t-2 border-t-rose-500/65 shadow-neo-tv-panel flex flex-col items-center justify-between text-center min-h-0 min-w-0">
            <div className="text-xs font-display uppercase tracking-widest text-rose-300/90 font-bold mb-2">
              ТАЙНАЯ ЛИЧНОСТЬ ПРЕСТУПНИКА
            </div>

            <div className="relative aspect-[3/4] h-44 sm:h-52 lg:h-60 max-h-[26dvh] rounded-neo-panel overflow-hidden border border-rose-500/40 shadow-neo-card bg-background-main my-auto shrink-0">
              {killerPortraitUrl ? (
                <img
                  src={killerPortraitUrl}
                  alt={killer?.name || 'Преступник'}
                  className={`w-full h-full object-cover object-top ${
                    !isKillerWinner ? 'grayscale contrast-110 brightness-75' : ''
                  }`}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500 font-sans text-xs">
                  НЕТ ФОТО
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent pointer-events-none" />
              <div className="neo-stamp-band-zone neo-stamp-band-zone--victory" aria-hidden="true">
                <div
                  data-testid="tv-victory-stamp-band"
                  className={`neo-stamp-band ${
                    !isKillerWinner ? 'neo-stamp-band--alibi' : 'neo-stamp-band--dead'
                  }`}
                >
                  <span className="neo-stamp-band-text">
                    {!isKillerWinner
                      ? mode === 'SECRET_SERVICE'
                        ? 'РАСКРЫТ'
                        : 'АРЕСТОВАН'
                      : 'РАСКРЫТ'}
                  </span>
                </div>
              </div>
              <div className="absolute bottom-2 left-2 right-2 z-30 text-left">
                <div className="text-sm lg:text-base font-black text-white font-display whitespace-normal break-words leading-tight">
                  {killer?.name || 'Неизвестный'}
                </div>
                <div className="text-xs font-sans text-rose-300 font-bold whitespace-normal break-words leading-snug mt-0.5">
                  {killerRoleName}
                </div>
              </div>
            </div>

            <div className="mt-2 w-full pt-2 border-t border-border-subtle flex items-center justify-between gap-3 text-xs text-zinc-400">
              <span className="font-sans font-bold uppercase text-xs shrink-0">ИГРОК:</span>
              <span className="font-bold text-white whitespace-normal break-words leading-tight text-right">
                {killerNickname || 'Агент Преступника'}
              </span>
            </div>
          </div>

          {/* Правая колонка: Досье партии и детектив */}
          <div className="neo-panel p-2 sm:p-4 lg:p-6 rounded-neo-panel-large border-t-2 border-t-blue-500/65 shadow-neo-tv-panel flex flex-col justify-between min-h-0 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
              <span className="text-xs font-display uppercase tracking-widest text-blue-300/90 font-bold">
                МАТЕРИАЛЫ СЛЕДСТВИЯ
              </span>
              <span className="text-xs font-mono text-zinc-400 font-bold">{elapsedTime}</span>
            </div>

            <div className="grid grid-cols-2 gap-1 sm:gap-3 my-auto">
              <div className="neo-panel min-w-0 p-1 sm:p-3 rounded-neo-panel text-center">
                <div className="text-2xl lg:text-3xl font-black text-white font-display">{turnCount}</div>
                <div className="text-[11px] sm:text-sm lg:text-base font-sans font-semibold text-zinc-300 uppercase mt-0.5">Всего ходов</div>
              </div>
              <div className="neo-panel min-w-0 p-1 sm:p-3 rounded-neo-panel text-center">
                <div className="text-2xl lg:text-3xl font-black text-rose-400 font-display">{eliminatedCount}</div>
                <div className="text-[11px] sm:text-sm lg:text-base font-sans font-semibold text-zinc-300 uppercase mt-0.5">Устранено</div>
              </div>
            </div>

            {/* Блок детектива */}
            <div className="neo-panel p-1.5 sm:p-3 rounded-neo-panel border-blue-500/35 flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-3">
              <div className="w-12 h-12 rounded-neo-control overflow-hidden bg-background-main shrink-0 border border-blue-500/40">
                {detectivePortraitUrl ? (
                  <img
                    src={detectivePortraitUrl}
                    alt={detective?.name || 'Сыщик'}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-500 font-sans text-xs">
                    СЫЩИК
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-display uppercase text-blue-400 font-bold tracking-wider whitespace-normal break-words leading-tight">
                  {detectiveRoleName}
                </div>
                <div className="text-sm font-bold text-white whitespace-normal break-words leading-tight font-display mt-0.5">
                  {detective?.name || 'Следственная группа'}
                </div>
                <div className="text-xs text-zinc-300 whitespace-normal break-words leading-snug font-sans mt-0.5">
                  Игрок: {detectiveNickname || 'Агент Следствия'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Нижняя панель действий (D-Pad TV навигация) */}
      <div className="w-full relative z-10 shrink-0 pt-2 border-t border-border-subtle flex flex-col items-center gap-2">
        {chronicle && <CaseChronicle summary={chronicle} buttonRef={chronicleRef} />}
        <div className="flex items-center justify-center gap-2 w-full max-w-2xl" role="radiogroup" aria-label="Распределение ролей на реванш">
          {([
            { id: 'SWAP', label: '⇄ Поменяться ролями' },
            { id: 'RANDOM', label: '[RND] Случайные роли' },
            { id: 'SAME', label: '↻ Те же роли' },
          ] as const).map((opt) => {
            const isSelected = rematchRoleAction === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  soundManager.play('click');
                  setRematchRoleAction(opt.id);
                }}
                className={`neo-btn px-3 py-1.5 rounded-neo-control text-xs lg:text-sm font-display font-bold uppercase tracking-wider cursor-pointer ${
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

        <div className="flex items-center justify-center gap-4 w-full max-w-2xl">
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
            className={`neo-btn flex-1 h-12 lg:h-14 rounded-neo-panel font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
              focusedControl === 'RESTART'
                ? 'neo-btn-danger text-white shadow-[0_0_30px_rgba(225,29,72,0.5)] scale-102'
                : 'neo-btn-secondary text-zinc-300 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5">
              <Icons.Undo className="w-4 h-4" />
              <span>СЫГРАТЬ ЕЩЁ (РЕВАНШ)</span>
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
            className={`neo-btn flex-1 h-12 lg:h-14 rounded-neo-panel font-display font-black uppercase tracking-wider text-sm lg:text-base cursor-pointer ${
              focusedControl === 'LOBBY'
                ? 'neo-btn-law text-white shadow-[0_0_30px_rgba(37,99,235,0.5)] scale-102'
                : 'neo-btn-secondary text-zinc-300 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5">
              <Icons.Home className="w-4 h-4" />
              <span>В ТВ-ЛОББИ</span>
            </div>
          </Button>
        </div>

        <div className="text-sm lg:text-base font-sans uppercase tracking-wider font-semibold text-zinc-300 flex items-center gap-2">
          <span>D-PAD: ВЛЕВО/ВПРАВО • ВЫБОР: [ENTER]</span>
        </div>
      </div>
    </div>
  );
};
