import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';

import type { GameModeType } from '../../types/game';
import { GAME_TITLE, GAME_MODES_META } from '../../constants/gameMeta';
import { Button } from '../ui/Button';
import { soundManager } from '../../utils/audio';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { safeLocalStorage } from '../../utils/storage';
import { getTvControllerJoinUrl } from '../../utils/tvControllerJoinUrl';
import { useWakeLock } from '../../hooks/useWakeLock';

export interface TvLobbyViewProps {
  roomCode: string;
  morseCode?: string;
  players?: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }>;
  connectedPlayers?: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }>;
  readyClients?: Set<string>;
  selectedMode?: GameModeType;
  roleDistribution?: "RANDOM" | "HOST_KILLER" | "HOST_DETECTIVE";
  roomStatus?: string;
  onStartGame?: (mode: GameModeType, isPassAndPlay: boolean) => void;
  onExit?: () => void;
  hideExit?: boolean;
}

const MODE_THEMES: Record<
  GameModeType,
  {
    normal: string;
    selected: string;
    badge: string;
  }
> = {
  MANIAC_VS_OPERATIVE: {
    normal:
      'bg-gradient-to-br from-rose-950/30 via-zinc-950/60 to-black/70 border-rose-500/25 border-t-2 border-t-rose-500/70 hover:border-rose-500/50 text-white/80',
    selected:
      'bg-gradient-to-br from-rose-950/70 via-rose-900/35 to-black/80 border-rose-400/80 border-t-2 border-t-rose-400 shadow-[0_0_30px_rgba(225,29,72,0.35)] text-white ring-1 ring-rose-400/40',
    badge: 'bg-rose-950/80 border border-rose-500/50 text-rose-200',
  },
  THIEF_HUNT: {
    normal:
      'bg-gradient-to-br from-amber-950/30 via-zinc-950/60 to-black/70 border-amber-500/25 border-t-2 border-t-amber-500/70 hover:border-amber-500/50 text-white/80',
    selected:
      'bg-gradient-to-br from-amber-950/70 via-amber-900/35 to-black/80 border-amber-400/80 border-t-2 border-t-amber-400 shadow-[0_0_30px_rgba(245,158,11,0.35)] text-white ring-1 ring-amber-400/40',
    badge: 'bg-amber-950/80 border border-amber-500/50 text-amber-200',
  },
  SECRET_SERVICE: {
    normal:
      'bg-gradient-to-br from-blue-950/30 via-zinc-950/60 to-black/70 border-blue-500/25 border-t-2 border-t-blue-500/70 hover:border-blue-500/50 text-white/80',
    selected:
      'bg-gradient-to-br from-blue-950/70 via-blue-900/35 to-black/80 border-blue-400/80 border-t-2 border-t-blue-400 shadow-[0_0_30px_rgba(37,99,235,0.35)] text-white ring-1 ring-blue-400/40',
    badge: 'bg-blue-950/80 border border-blue-500/50 text-blue-200',
  },
  LINE_UP: {
    normal:
      'bg-gradient-to-br from-blue-950/30 via-zinc-950/60 to-black/70 border-blue-500/25 border-t-2 border-t-blue-500/70 hover:border-blue-500/50 text-white/80',
    selected:
      'bg-gradient-to-br from-blue-950/70 via-blue-900/35 to-black/80 border-blue-400/80 border-t-2 border-t-blue-400 shadow-[0_0_30px_rgba(37,99,235,0.35)] text-white ring-1 ring-blue-400/40',
    badge: 'bg-blue-950/80 border border-blue-500/50 text-blue-200',
  },
};

const remoteFocus = 'focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--neo-control-focus)]';

export const TvLobbyView: React.FC<TvLobbyViewProps> = ({
  roomCode,
  morseCode,
  players = {},
  connectedPlayers,
  readyClients,
  selectedMode: propSelectedMode,
  roleDistribution: _roleDistribution,
  roomStatus,
  onStartGame,
  onExit,
  hideExit = false,
}) => {
  const lobbyRef = useRef<HTMLDivElement>(null);
  useSpatialNavigation({ containerRef: lobbyRef, initialFocusSelector: '[data-tv-format-default]' });
  useWakeLock({ enabled: true });

  useEffect(() => {
    const { hostname, search } = window.location;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') return;
    const lanHost = new URLSearchParams(search).get('lanHost')?.trim();
    if (lanHost) safeLocalStorage.setItem('dev_tv_lan_host', lanHost);
  }, []);

  const joinUrl = getTvControllerJoinUrl(roomCode);

  const [selectedMode, setSelectedMode] = useState<GameModeType>();
  const [isPassAndPlay, setIsPassAndPlay] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeMode = selectedMode ?? propSelectedMode ?? 'MANIAC_VS_OPERATIVE';

  // Мгновенная визуализация кода комнаты в виде Морзе (точки и тире)
  const displayMorse = morseCode?.trim() ?? '';
  const hasMorseCode = /^[.-]{7}$/.test(displayMorse);

  const GAME_MODES: Array<{ id: GameModeType; label: string; badge: string; desc: string }> = [
    { id: 'MANIAC_VS_OPERATIVE', label: GAME_MODES_META.MANIAC_VS_OPERATIVE.title.ru, badge: '4 ЦЕЛИ', desc: 'По следу маньяка' },
    { id: 'THIEF_HUNT', label: GAME_MODES_META.THIEF_HUNT.title.ru, badge: '8 КРАЖ', desc: 'Охота за вором' },
    { id: 'SECRET_SERVICE', label: GAME_MODES_META.SECRET_SERVICE.title.ru, badge: 'ШПИОНЫ', desc: 'Дуэль за кейсы' },
  ];

  const playerEntries = Object.entries(connectedPlayers ?? players)
    .filter(([, player]) => !player.isDisconnected);
  const minimumPlayers = isPassAndPlay ? 1 : 2;
  const allReady = playerEntries.every(([id]) => readyClients?.has(id));
  const waitingReason = playerEntries.length < minimumPlayers
    ? 'ОЖИДАНИЕ ПОДКЛЮЧЕНИЯ ИГРОКОВ'
    : !isPassAndPlay && !allReady
      ? 'ОЖИДАНИЕ ГОТОВНОСТИ ИГРОКОВ'
      : !isPassAndPlay && roomStatus !== 'READY_TO_START'
        ? 'ОЖИДАНИЕ РАЗРЕШЕНИЯ СЕРВЕРА'
        : null;
  const canStart = !waitingReason && Boolean(onStartGame);

  useEffect(() => {
    setIsStarting(false);
    if (startTimeoutRef.current) {
      clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
  }, [roomStatus]);

  useEffect(() => {
    return () => {
      if (startTimeoutRef.current) {
        clearTimeout(startTimeoutRef.current);
      }
    };
  }, []);

  const handleStartGame = () => {
    if (!canStart || isStarting) return;
    setIsStarting(true);
    soundManager.play('confirm');
    try {
      onStartGame?.(activeMode, isPassAndPlay);
    } catch (err) {
      setIsStarting(false);
      throw err;
    }
    if (startTimeoutRef.current) clearTimeout(startTimeoutRef.current);
    startTimeoutRef.current = setTimeout(() => {
      setIsStarting(false);
      startTimeoutRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    soundManager.startTvAmbient();
    return () => {
      soundManager.stopTvAmbient();
    };
  }, []);

  const prevPlayerCountRef = useRef(playerEntries.length);
  useEffect(() => {
    if (playerEntries.length > prevPlayerCountRef.current && playerEntries.length >= 2) {
      soundManager.play('confirm');
    }
    prevPlayerCountRef.current = playerEntries.length;
  }, [playerEntries.length]);

  return (
    <div ref={lobbyRef} className="flex h-screen w-screen flex-col justify-between bg-background-main text-white select-none p-4 sm:p-5 lg:p-6 overflow-hidden font-sans relative box-border">
      {/* Глубокий кинематографичный градиент: от темно-бордового к глубокому угольному */}
      <div aria-hidden="true" className="absolute inset-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />

      {/* Верхний лаконичный статус-бар */}
      <div className="flex items-center justify-between border-b border-border-subtle pb-3 relative z-10 shrink-0">
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] animate-pulse shrink-0" />
          <h1 className="text-xl lg:text-2xl font-display font-black uppercase tracking-wider text-white">
            {GAME_TITLE.ru}
          </h1>
        </div>
        {!hideExit && onExit ? (
          <Button
            variant="secondary"
            tabIndex={0}
            onClick={onExit}
            className={`px-4 py-1.5 h-9 rounded-xl text-xs font-display font-bold uppercase tracking-[0.2em] bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-white/80 hover:text-white transition-all duration-300 cursor-pointer ${remoteFocus}`}
          >
            В МЕНЮ
          </Button>
        ) : (
          <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-[0.25em] text-white/70 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/10 backdrop-blur-md">
            <span>ЛОББИ ПАРТИИ</span>
          </div>
        )}
      </div>

      {/* Скрытый контейнер с ссылкой для accessibility и тестов (на экране сырой текст полностью скрыт) */}
      <div className="sr-only" aria-hidden="true">
        {joinUrl}
      </div>

      {/* Основной контент: строго 2 изолированные колонки с эффектом плотного матового стекла */}
      <div className="grid grid-cols-2 gap-6 lg:gap-8 my-auto flex-1 min-h-0 items-stretch w-full max-w-7xl tv-lobby-wide:max-w-[100rem] mx-auto relative z-10 py-2">
        
        {/* ЛЕВАЯ КОЛОНКА: Терминал доступа (Чистый QR + Морзе, сбалансированная верстка без пустот) */}
        <div className="neo-card flex flex-col items-center justify-center gap-4 2xl:gap-8 p-4 2xl:p-6 rounded-neo-panel-large border-t-2 border-t-rose-500/60 shadow-neo-tv-panel text-center h-full min-h-0">
          <div className="w-full flex flex-col items-center">
            <div className="text-rose-200/80 tracking-[0.35em] font-display font-bold text-xs tv-lobby-wide:text-base uppercase mb-3">
              ПОДКЛЮЧЕНИЕ СО СМАРТФОНА
            </div>

            {/* Чистый увеличенный QR-код на премиальной белой подложке со свечением */}
            <div className="p-3.5 lg:p-4 rounded-2xl bg-white shadow-[0_0_35px_rgba(255,255,255,0.25)] mb-3 transition-transform duration-300 hover:scale-102">
              <QRCodeSVG value={joinUrl} size={270} level="M" />
            </div>

            <div className="text-sm font-sans text-white/75 max-w-sm mx-auto leading-normal tv-lobby-wide:text-base">
              Наведите камеру смартфона для быстрого входа
            </div>
          </div>

          {/* Блок Морзе: крупные контрастные символы для уверенного считывания с 3 метров */}
          <div className="w-full pt-4 border-t border-white/10 flex flex-col items-center shrink-0">
            <div className="text-sm font-display font-black uppercase tracking-[0.3em] text-rose-300 mb-2 tv-lobby-wide:text-lg">
              КОД МОРЗЕ
            </div>

            {/* Крупные визуальные пилюли точек и тире со свечением */}
            <div className="flex items-center justify-center gap-2 lg:gap-3.5 py-2 w-full min-h-11" role={hasMorseCode ? 'img' : 'status'} aria-label={hasMorseCode ? displayMorse : undefined}>
              {hasMorseCode ? displayMorse.split('').map((sym, idx) => (
                <div
                  key={idx}
                  className={`flex items-center justify-center min-w-0 border border-white/40 ${
                    sym === '.'
                      ? 'w-7 h-7 rounded-full bg-white shadow-[0_0_18px_rgba(244,63,94,0.95)]'
                      : 'w-16 h-7 rounded-full bg-white shadow-[0_0_18px_rgba(244,63,94,0.95)]'
                  }`}
                />
              )) : <span className="text-sm text-white/75">Ожидание кода от сервера</span>}
            </div>

            <div className="text-sm lg:text-base font-sans text-white/75 mt-2 font-medium">
              Сигналы на пульте: <span className="text-rose-300 font-sans font-bold">Клик = Точка (•)</span>, <span className="text-rose-300 font-sans font-bold">Удержание = Тире (—)</span>
            </div>
          </div>
        </div>

        {/* ПРАВАЯ КОЛОНКА: Панель настроек, Игроки и Кнопка Старта */}
        <div className="flex flex-col justify-between gap-3 lg:gap-4 h-full min-h-0">
          
          {/* Секция 1: Выбор режима и формата с цветовым кодированием */}
          <div className="neo-card p-4 lg:p-5 rounded-neo-panel-large border-t-2 border-t-rose-500/60 shadow-neo-tv-panel space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-display font-bold uppercase tracking-wider text-white/70">
                РЕЖИМ СЕССИИ
              </span>
              <div className="flex gap-2 bg-black/40 p-1 rounded-2xl border border-white/10 text-sm xl:text-base font-display font-bold uppercase shadow-inner">
                <button
                  type="button"
                  tabIndex={0}
                  data-tv-format-default
                  aria-pressed={!isPassAndPlay}
                  onClick={() => setIsPassAndPlay(false)}
                  className={`px-3.5 py-1 rounded-xl transition-all duration-300 cursor-pointer ${
                    !isPassAndPlay
                      ? 'bg-rose-950/70 text-rose-100 border border-rose-500/50 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
                      : 'text-white/40 hover:text-white/70'
                  } ${remoteFocus}`}
                >
                  2+ ТЕЛЕФОНА
                </button>
                <button
                  type="button"
                  tabIndex={0}
                  aria-pressed={isPassAndPlay}
                  onClick={() => setIsPassAndPlay(true)}
                  className={`px-3.5 py-1 rounded-xl transition-all duration-300 cursor-pointer ${
                    isPassAndPlay
                      ? 'bg-rose-950/70 text-rose-100 border border-rose-500/50 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
                      : 'text-white/40 hover:text-white/70'
                  } ${remoteFocus}`}
                >
                  PASS & PLAY
                </button>
              </div>
            </div>

            {/* Карточки 3 игровых режимов с сочным цветовым кодированием и объемным фокусом */}
            <div className="grid grid-cols-3 gap-2 lg:gap-2.5">
              {GAME_MODES.map((m) => {
                const isSelected = activeMode === m.id;
                const theme = MODE_THEMES[m.id];
                return (
                  <button
                    key={m.id}
                    aria-pressed={isSelected}
                    type="button"
                    tabIndex={0}
                    onClick={() => {
                      soundManager.play('click');
                      setSelectedMode(m.id);
                    }}
                    className={`p-2.5 lg:p-3 rounded-2xl border text-left transition-all duration-300 cursor-pointer grid min-w-0 grid-rows-[2.5em_auto_auto] justify-items-start gap-1.5 text-sm tv-lobby-wide:text-base backdrop-blur-md ${
                      isSelected ? theme.selected : theme.normal
                    } ${remoteFocus}`}
                  >
                    <span className="w-full font-display font-black uppercase text-white tracking-wide leading-tight drop-shadow-sm">
                      {m.label}
                    </span>
                    <span className={`text-sm xl:text-base font-display font-bold px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap shrink-0 ${theme.badge}`}>
                      {m.badge}
                    </span>
                    <span className="text-sm xl:text-base font-sans text-white/70 leading-snug">
                      {m.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Секция 2: Зона «ИГРОКИ» — компактная сетка без скроллбара */}
          <div className="neo-card p-4 lg:p-5 rounded-neo-panel-large border-t-2 border-t-blue-500/50 shadow-neo-tv-panel flex-1 flex flex-col justify-between min-h-0">
            <div className="flex items-center justify-between mb-2 shrink-0">
              <span className="text-lg tv-lobby-wide:text-2xl font-display font-bold uppercase tracking-widest text-zinc-200">
                ИГРОКИ В СЕТИ ({playerEntries.length})
              </span>
              <span className="text-sm xl:text-base font-sans text-white/50 font-medium">
                {isPassAndPlay ? 'Минимум 1 контроллер' : 'Минимум 2 контроллера'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 flex-1 min-h-0 content-center auto-rows-[minmax(0,7rem)] 2xl:auto-rows-[minmax(0,10rem)] tv-lobby-wide:auto-rows-[minmax(0,11rem)]">
              {playerEntries.length === 0 ? (
                <div className="col-span-2 p-5 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] flex flex-col items-center justify-center text-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-400 animate-pulse shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
                  <span className="text-sm font-display font-bold uppercase tracking-wider text-white/70">
                    Подключитесь по QR-коду
                  </span>
                </div>
              ) : (
                playerEntries.map(([id, player]) => {
                  const isReady = readyClients?.has(id);
                  return (
                    <div
                      key={id}
                      className="flex min-w-0 items-center justify-between gap-3 rounded-neo-panel-large border border-blue-500/30 bg-[image:var(--neo-card-tv-fill)] px-4 py-3 tv-lobby-wide:px-6 shadow-neo-tv-panel"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-display text-2xl font-bold text-white 2xl:text-3xl" title={player.nickname}>
                          {player.nickname}
                        </div>
                        <div className="flex items-center gap-2 font-sans text-sm font-medium text-zinc-200 2xl:text-base tv-lobby-wide:text-lg">
                          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${isReady ? 'bg-accent-success' : 'bg-accent-warning'}`} />
                          {isReady ? 'Готов' : 'Не готов'}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Секция 3: Изолированная нижняя панель действий (мощная доминирующая кнопка старта) */}
          <div className="flex items-center gap-3 pt-1 shrink-0 w-full">
            <Button
              variant={canStart && !isStarting ? "primary-danger" : "secondary"}
              data-tv-start-btn="true"
              tabIndex={0}
              onClick={handleStartGame}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleStartGame();
                }
              }}
              disabled={!canStart || isStarting}
              className={`w-full h-14 rounded-2xl font-display font-black uppercase tracking-wider text-base lg:text-lg tv-lobby-wide:text-xl transition-all duration-300 ${
                canStart && !isStarting
                  ? 'bg-gradient-to-r from-rose-700 via-rose-700 to-rose-800 hover:from-rose-600 hover:via-rose-600 hover:to-rose-700 border border-rose-400/40 text-white shadow-[0_10px_35px_rgba(225,29,72,0.45),inset_0_1px_2px_rgba(255,255,255,0.4)] cursor-pointer'
                  : 'bg-white/[0.03] border border-border-subtle text-white/70 cursor-not-allowed'
              } ${remoteFocus} active:scale-95`}
            >
              <div className="flex items-center justify-center gap-3">
                <span className="drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]">
                  {isStarting ? 'ЗАПУСК...' : canStart ? 'НАЧАТЬ МАТЧ' : waitingReason}
                </span>
                {canStart && !isStarting && (
                  <kbd className="rounded-neo-control border border-border-strong bg-background-main/80 px-2 py-0.5 font-tv-key text-xs font-semibold text-white/90 shadow-inner">
                    ENTER
                  </kbd>
                )}
              </div>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
