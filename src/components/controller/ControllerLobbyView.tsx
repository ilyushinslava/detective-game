import React from 'react';
import type { GameModeType } from '../../types/game';
import { GAME_MODES_META } from '../../constants/gameMeta';
import { Button } from '../ui/Button';
import { hapticSelection, hapticImpactLight, hapticConfirm } from '../../utils/haptics';

export interface ControllerLobbyViewProps {
  roomCode: string;
  isHost: boolean;
  myClientId?: string;
  isTvReconnecting?: boolean;
  myNickname: string;
  isReady: boolean;
  onToggleReady: () => void;
  players: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }>;
  readyClients: Set<string>;
  selectedMode: GameModeType;
  onSelectMode?: (mode: GameModeType) => void;
  roleDistribution: 'RANDOM' | 'HOST_KILLER' | 'HOST_DETECTIVE';
  onSelectRoleDistribution?: (dist: 'RANDOM' | 'HOST_KILLER' | 'HOST_DETECTIVE') => void;
  onLeaveRoom?: () => void;
}

export const ControllerLobbyView: React.FC<ControllerLobbyViewProps> = ({
  roomCode,
  isHost,
  myClientId,
  isTvReconnecting,
  myNickname,
  isReady,
  onToggleReady,
  players,
  readyClients,
  selectedMode,
  onSelectMode,
  roleDistribution,
  onSelectRoleDistribution,
  onLeaveRoom,
}) => {
  const playerEntries = Object.entries(players || {});
  const opponentEntry = playerEntries.find(([id, player]) =>
    !player.isDisconnected && (myClientId ? id !== myClientId : isHost ? !player.isHost : player.isHost)
  );
  const opponent = opponentEntry ? opponentEntry[1] : null;
  const opponentId = opponentEntry ? opponentEntry[0] : null;
  const opponentReady = opponentId ? readyClients.has(opponentId) : false;

  const MODES: Array<{ id: GameModeType; label: string; badge: string }> = [
    { id: 'MANIAC_VS_OPERATIVE', label: GAME_MODES_META.MANIAC_VS_OPERATIVE.title.ru, badge: 'МАНЬЯК' },
    { id: 'THIEF_HUNT', label: GAME_MODES_META.THIEF_HUNT.title.ru, badge: 'ВОР' },
    { id: 'SECRET_SERVICE', label: GAME_MODES_META.SECRET_SERVICE.title.ru, badge: 'ШПИОНЫ' },
  ];

  return (
    <div
      className="flex h-[100dvh] w-full max-w-full flex-col justify-between bg-background-controller p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-zinc-100 select-none font-sans overflow-hidden relative overscroll-none touch-manipulation"
      style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
    >
      {/* Деликатный фирменный Neo-Noir фон со свечением */}
      <div aria-hidden="true" className="absolute inset-0 neo-controller-atmosphere pointer-events-none" />

      {/* Верхняя статусная панель */}
      <div className="w-full flex justify-between items-center border-b border-white/10 pb-2.5 gap-2 relative z-10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 rounded-full shrink-0 bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]" />
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-display uppercase tracking-wider text-zinc-200 font-bold">
              ВЫ В ЛОББИ
            </div>
            <div className="text-xs font-mono font-bold text-zinc-400 whitespace-normal break-words leading-tight" title={`КОМНАТА #${roomCode}`}>КОМНАТА #{roomCode}</div>
          </div>
        </div>
        {onLeaveRoom && (
          <Button
            variant="ghost"
            onClick={() => {
              hapticImpactLight();
              onLeaveRoom();
            }}
            className="shrink-0 max-w-[46%] sm:max-w-none whitespace-normal sm:whitespace-nowrap text-center leading-tight text-[11px] !h-auto min-h-[44px] py-1.5 px-2.5 rounded-neo-control font-sans font-bold uppercase tracking-wider text-zinc-400 hover:text-white"
          >
            ПОКИНУТЬ ЛОББИ
          </Button>
        )}
      </div>

      {/* Центральный блок контента */}
      <div className="flex-1 flex flex-col justify-start gap-2.5 sm:gap-3 py-2.5 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar relative z-10 w-full max-w-md mx-auto">
        {/* Карточка пропуска и готовности текущего игрока */}
        <div className="neo-dossier-folder neo-dossier-folder--law shrink-0">
          <div className="neo-dossier-folder-spine" aria-hidden="true" />
          <div className="relative z-10 flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="relative w-10 h-10 rounded-neo-card-compact bg-background-main/90 border border-white/15 flex items-center justify-center text-blue-300 font-display text-sm font-black shrink-0">
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                  {isHost ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-amber-400" aria-hidden="true">
                      <path d="M3 18h18l-2-10-4.5 4L12 6l-2.5 6L5 8l-2 10z" />
                    </svg>
                  ) : (
                    <span>{(myNickname || 'И').slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-display uppercase tracking-widest text-zinc-400 font-bold">
                    {isHost ? 'ХОСТ КОМНАТЫ' : 'ИГРОК'}
                  </div>
                  <div className="text-sm sm:text-base font-display font-black text-white leading-tight whitespace-normal break-words" title={myNickname}>{myNickname}</div>
                </div>
              </div>
              {isReady ? (
                <span className="neo-dossier-stamp shrink-0 whitespace-normal sm:whitespace-nowrap text-center">
                  ГОТОВ К ИГРЕ
                </span>
              ) : (
                <span className="text-[11px] font-display font-bold px-2.5 py-1 rounded-neo-badge border border-white/12 bg-zinc-900/90 text-zinc-400 uppercase tracking-wider shrink-0 whitespace-normal sm:whitespace-nowrap text-center">
                  НЕ ГОТОВ
                </span>
              )}
            </div>

            <div className="neo-dossier-perforation pt-2.5">
              <Button
                variant={isReady ? 'law' : 'secondary'}
                onClick={() => {
                  if (isReady) {
                    hapticSelection();
                  } else {
                    hapticConfirm();
                  }
                  onToggleReady();
                }}
                className="w-full !h-auto min-h-[44px] py-2 px-3 rounded-neo-control font-sans font-bold uppercase tracking-wide sm:tracking-wider text-xs sm:text-sm whitespace-normal sm:whitespace-nowrap text-center leading-tight transition-colors"
              >
                <div className="flex items-center justify-center gap-2">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isReady ? 'bg-white' : 'bg-zinc-400'}`} />
                  <span>{isReady ? 'ОТМЕНИТЬ ГОТОВНОСТЬ' : 'ПОДТВЕРДИТЬ ГОТОВНОСТЬ'}</span>
                </div>
              </Button>
            </div>
          </div>
        </div>

        {/* Карточка статуса второго игрока (оппонента) */}
        <div className="neo-dossier-folder neo-dossier-folder--law shrink-0">
          <div className="neo-dossier-folder-spine" aria-hidden="true" />
          <div className="relative z-10 flex-1 min-w-0 p-2.5 sm:p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-neo-card-compact bg-background-main/90 border border-white/15 flex items-center justify-center text-zinc-300 font-mono text-xs font-bold shrink-0">
                {opponent ? '2' : '?'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-display uppercase text-zinc-400 font-bold tracking-wider">ОППОНЕНТ</div>
                <div
                  className="text-xs sm:text-sm font-display font-bold text-zinc-200 leading-tight whitespace-normal break-words"
                  title={opponent ? opponent.nickname : undefined}
                >
                  {opponent ? opponent.nickname : 'Ожидание подключения...'}
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {opponent ? (
                opponentReady ? (
                  <span className="neo-dossier-stamp whitespace-normal sm:whitespace-nowrap text-center">ГОТОВ</span>
                ) : (
                  <span className="text-[11px] font-display font-bold px-2.5 py-1 rounded-neo-badge border border-white/12 bg-zinc-900/90 text-zinc-400 uppercase tracking-wider whitespace-normal sm:whitespace-nowrap text-center">
                    ОЖИДАНИЕ
                  </span>
                )
              ) : (
                <span className="text-[11px] font-display font-bold text-zinc-500 tracking-wider whitespace-normal sm:whitespace-nowrap text-center">ПОИСК...</span>
              )}
            </div>
          </div>
        </div>

        {/* Настройки партии (Хост управляет, Гость видит выбранное) */}
        {isHost ? (
          <div className="neo-dossier-folder neo-dossier-folder--law shrink-0">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 p-3 flex flex-col gap-2.5">
              <div className="flex flex-col gap-1.5">
                <div className="text-[11px] font-display uppercase tracking-widest text-zinc-400 font-bold">
                  РЕЖИМ ИГРЫ (ВЫБОР ХОСТА)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {MODES.map((m) => {
                    const isSelected = selectedMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          if (!isSelected) hapticSelection();
                          onSelectMode?.(m.id);
                        }}
                        className={`min-h-[44px] py-2 px-1.5 rounded-neo-control text-center border transition-colors cursor-pointer touch-manipulation flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                          isSelected
                            ? 'bg-blue-950/80 border-blue-500 text-white font-black shadow-[0_0_12px_rgba(37,99,235,0.3)]'
                            : 'bg-zinc-900/60 border-white/10 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <div className="text-[11px] font-display font-bold uppercase tracking-wider leading-tight whitespace-normal break-words text-center">{m.badge}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="neo-dossier-perforation pt-2.5 flex flex-col gap-1.5">
                <div className="text-[11px] font-display uppercase tracking-widest text-zinc-400 font-bold">
                  РАСПРЕДЕЛЕНИЕ РОЛЕЙ
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'RANDOM', label: 'СЛУЧАЙНО' },
                    { id: 'HOST_KILLER', label: 'Я — ПРЕСТУПНИК' },
                    { id: 'HOST_DETECTIVE', label: 'Я — ДЕТЕКТИВ' },
                  ].map((r) => {
                    const isSelected = roleDistribution === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          if (!isSelected) hapticSelection();
                          onSelectRoleDistribution?.(r.id as any);
                        }}
                        className={`min-h-[44px] py-1.5 px-1.5 rounded-neo-control text-center border transition-colors cursor-pointer touch-manipulation flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 ${
                          isSelected
                            ? 'bg-rose-950/80 border-rose-500 text-rose-200 font-bold shadow-[0_0_12px_rgba(225,29,72,0.3)]'
                            : 'bg-zinc-900/60 border-white/10 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <div className="text-[11px] font-display font-bold uppercase tracking-wide leading-tight break-words">{r.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="neo-dossier-folder neo-dossier-folder--law shrink-0 text-left">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 p-3 flex flex-col gap-1.5">
              <div className="text-[11px] font-display uppercase tracking-widest text-zinc-400 font-bold">
                РЕЖИМ ПАРТИИ
              </div>
              <div className="text-sm font-display font-black text-white">
                {MODES.find((m) => m.id === selectedMode)?.label || 'Маньяк против Сыщика'}
              </div>
              <div className="text-[11px] text-zinc-400 font-sans">
                Настройки режима и правила определяются хостом партии на телевизоре.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Нижняя панель действий */}
      <div className="w-full shrink-0 pt-2 relative z-10 max-w-md mx-auto">
        <div className="neo-clearance-tag neo-clearance-tag--law w-full">
          <div className="neo-clearance-spine" aria-hidden="true" />
          <div className="relative z-10 flex-1 px-3 py-2.5 text-center text-xs text-zinc-200 font-display font-bold uppercase tracking-wider flex items-center justify-center">
            <span role="status">{isTvReconnecting ? 'ТВ восстанавливает связь…' : 'Матч запускается с телевизора'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
