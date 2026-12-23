import { useTranslation } from "../../i18n/context";
import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';

import type { GameModeType } from '../../types/game';
import { GAME_MODES, GAME_TITLE, GAME_MODES_META } from '../../constants/gameMeta';
import { WIN_CONDITIONS } from '../../constants/gameRules';
import { Button } from '../ui/Button';
import { soundManager } from '../../utils/audio';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { safeLocalStorage } from '../../utils/storage';
import { getTvControllerJoinUrl } from '../../utils/tvControllerJoinUrl';
import { useWakeLock } from '../../hooks/useWakeLock';
import { getCharacterPortraitPath } from '../../constants/characterImages';

export interface TvLobbyViewProps {
  roomCode: string;
  morseCode?: string;
  players?: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }>;
  connectedPlayers?: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }>;
  readyClients?: Set<string>;
  selectedMode?: GameModeType;
  onSelectMode?: (mode: GameModeType) => void;
  roleDistribution?: "RANDOM" | "HOST_KILLER" | "HOST_DETECTIVE";
  roomStatus?: string;
  onStartGame?: (mode: GameModeType, isPassAndPlay: boolean) => void;
  onExit?: () => void;
  hideExit?: boolean;
}

const MODE_BANNER_IMAGE: Record<GameModeType, string> = {
  MANIAC_VS_OPERATIVE: '/assets/modes/maniac-banner.webp',
  THIEF_HUNT: '/assets/modes/thief-banner.webp',
  SECRET_SERVICE: '/assets/modes/secret-service-banner.webp',
  LINE_UP: '/assets/modes/lineup-banner.webp',
};

const getModeBannerSrc = (mode: GameModeType): string => {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}${MODE_BANNER_IMAGE[mode]}`;
};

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
      'border-white/15 border-t-2 border-t-rose-500/65 hover:border-rose-400/55 text-white/85 shadow-neo-card',
    selected:
      'border-rose-400/85 border-t-2 border-t-rose-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_34px_rgba(0,0,0,0.85),0_0_28px_rgba(225,29,72,0.42)] text-white ring-1 ring-rose-400/45',
    badge: 'bg-rose-950/90 border border-rose-400/55 text-rose-100 shadow-sm',
  },
  THIEF_HUNT: {
    normal:
      'border-white/15 border-t-2 border-t-amber-500/65 hover:border-amber-400/55 text-white/85 shadow-neo-card',
    selected:
      'border-amber-400/85 border-t-2 border-t-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_34px_rgba(0,0,0,0.85),0_0_28px_rgba(245,158,11,0.4)] text-white ring-1 ring-amber-400/45',
    badge: 'bg-amber-950/90 border border-amber-400/55 text-amber-100 shadow-sm',
  },
  SECRET_SERVICE: {
    normal:
      'border-white/15 border-t-2 border-t-blue-500/65 hover:border-blue-400/55 text-white/85 shadow-neo-card',
    selected:
      'border-blue-400/85 border-t-2 border-t-blue-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_34px_rgba(0,0,0,0.85),0_0_28px_rgba(37,99,235,0.42)] text-white ring-1 ring-blue-400/45',
    badge: 'bg-blue-950/90 border border-blue-400/55 text-blue-100 shadow-sm',
  },
  LINE_UP: {
    normal:
      'border-white/15 border-t-2 border-t-blue-500/65 hover:border-blue-400/55 text-white/85 shadow-neo-card',
    selected:
      'border-blue-400/85 border-t-2 border-t-blue-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_34px_rgba(0,0,0,0.85),0_0_28px_rgba(37,99,235,0.42)] text-white ring-1 ring-blue-400/45',
    badge: 'bg-blue-950/90 border border-blue-400/55 text-blue-100 shadow-sm',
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
  onSelectMode,
  roleDistribution: _roleDistribution,
  roomStatus,
  onStartGame,
  onExit,
  hideExit = false,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const lobbyRef = useRef<HTMLDivElement>(null);
  useSpatialNavigation({ containerRef: lobbyRef, initialFocusSelector: '[data-tv-format-default]' });
  useWakeLock({ enabled: true });

  const [detectedLanHost, setDetectedLanHost] = useState<string | null>(null);

  useEffect(() => {
    const { hostname, search } = window.location;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') return;
    const lanHost = new URLSearchParams(search).get('lanHost')?.trim();
    if (lanHost) {
      safeLocalStorage.setItem('dev_tv_lan_host', lanHost);
      return;
    }

    let cancelled = false;
    if (typeof fetch === 'function') {
      fetch('/health', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { lanHosts?: unknown } | null) => {
          if (cancelled || !data || !Array.isArray(data.lanHosts)) return;
          const primaryLanHost = typeof data.lanHosts[0] === 'string' ? data.lanHosts[0].trim() : '';
          if (primaryLanHost && !/[\\/?#@]/.test(primaryLanHost)) {
            safeLocalStorage.setItem('dev_tv_lan_host', primaryLanHost);
            setDetectedLanHost(primaryLanHost);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const joinUrl = getTvControllerJoinUrl(roomCode, detectedLanHost);

  const [selectedMode, setSelectedMode] = useState<GameModeType>();
  const [isPassAndPlay, setIsPassAndPlay] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeMode = selectedMode ?? propSelectedMode ?? 'MANIAC_VS_OPERATIVE';

  // Мгновенная визуализация кода комнаты в виде Морзе (точки и тире)
  const displayMorse = morseCode?.trim() ?? '';
  const hasMorseCode = /^[.-]{7}$/.test(displayMorse);

  const GAME_MODES_LIST: Array<{ id: GameModeType; label: string; badge: string; desc: string }> = [
    {
      id: GAME_MODES.MANIAC_VS_OPERATIVE,
      label: GAME_MODES_META.MANIAC_VS_OPERATIVE.title[lang],
      badge: g.targetCount(WIN_CONDITIONS.MANIAC_VS_OPERATIVE.VICTIMS_REQUIRED),
      desc: g.onTheManiacSTrail,
    },
    {
      id: GAME_MODES.THIEF_HUNT,
      label: GAME_MODES_META.THIEF_HUNT.title[lang],
      badge: g.theftCount(WIN_CONDITIONS.THIEF_HUNT.TROPHIES_REQUIRED),
      desc: g.thiefHunt,
    },
    {
      id: GAME_MODES.SECRET_SERVICE,
      label: GAME_MODES_META.SECRET_SERVICE.title[lang],
      badge: g.spies,
      desc: g.briefcaseDuel,
    },
  ];

  const playerEntries = Object.entries(connectedPlayers ?? players)
    .filter(([, player]) => !player.isDisconnected);
  const readyCount = playerEntries.filter(([id]) => readyClients?.has(id)).length;
  const minimumPlayers = isPassAndPlay ? 1 : 2;
  const allReady = playerEntries.length > 0 && playerEntries.every(([id]) => readyClients?.has(id));
  const cleanRoomCode = roomCode.trim();
  const waitingReason = playerEntries.length < minimumPlayers
    ? g.waitingForPlayersToJoin
    : !isPassAndPlay && !allReady
      ? g.waitingForPlayersToGetReady
      : !isPassAndPlay && roomStatus !== 'READY_TO_START'
        ? g.waitingForServerApproval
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
    <div ref={lobbyRef} className="tv-root flex h-[100dvh] w-full flex-col justify-between bg-background-main text-white select-none px-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:p-5 lg:p-6 overflow-hidden font-sans relative box-border">
      {/* Глубокий кинематографичный градиент: от темно-бордового к глубокому угольному */}
      <div aria-hidden="true" className="absolute inset-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />

      {/* Верхний лаконичный статус-бар */}
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2 sm:pb-3 relative z-10 shrink-0">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] shrink-0" />
          <h1 className="text-lg sm:text-xl lg:text-2xl font-display font-black uppercase tracking-wider leading-tight text-white">
            {GAME_TITLE[lang]}
          </h1>
        </div>
        {!hideExit && onExit ? (
          <Button
            variant="secondary"
            tabIndex={0}
            onClick={onExit}
            className={`neo-btn neo-btn-secondary shrink-0 px-3 sm:px-4 py-1.5 min-h-[44px] rounded-neo-control text-xs lg:text-sm font-display font-bold uppercase tracking-[0.2em] text-white/90 hover:text-white cursor-pointer ${remoteFocus}`}
          >
            {g.menu}
          </Button>
        ) : (
          <div className="neo-panel flex items-center gap-2 text-xs font-display font-bold uppercase tracking-[0.25em] text-white/80 px-3.5 py-1.5 rounded-neo-control">
            <span>{g.matchLobby}</span>
          </div>
        )}
      </div>

      {/* Скрытый контейнер с ссылкой для accessibility и тестов (на экране сырой текст полностью скрыт) */}
      <div className="sr-only" aria-hidden="true">
        {joinUrl}
      </div>

      <div className="flex flex-col md:grid md:grid-cols-2 gap-2 md:gap-6 lg:gap-8 my-auto flex-1 min-h-0 items-stretch w-full max-w-7xl tv-lobby-wide:max-w-[100rem] mx-auto relative z-10 py-2">
        
        {/* ЛЕВАЯ КОЛОНКА: QR + Код комнаты + Морзе в стиле Тактильного досье */}
        <div className="neo-dossier-folder neo-dossier-folder--threat md:flex-col justify-between p-0 text-center shrink-0 md:h-full min-h-0">
          <div className="relative z-10 w-full min-w-0 flex-1 flex flex-col items-center justify-center p-2 md:p-3 lg:p-3.5 xl:p-5 2xl:p-6">
            <div className="text-rose-200/90 tracking-wide md:tracking-[0.28em] font-display font-bold text-xs md:text-sm lg:text-sm xl:text-base tv-lobby-wide:text-lg uppercase mb-1.5 md:mb-2 xl:mb-3">
              {g.joinByPhone}
            </div>

            {/* QR-код в рамке видоискателя — крупный и контрастный для 2–3 м с дивана */}
            <div
              className="relative p-1.5 md:p-2 lg:p-2.5 xl:p-3.5 rounded-neo-panel bg-background-main border border-white/20 mb-1.5 md:mb-2 xl:mb-3 shadow-[0_12px_36px_rgba(0,0,0,0.85)] transition-transform duration-300 hover:scale-102"
              style={{ ['--neo-vf-color' as string]: 'var(--neo-viewfinder-threat)' }}
            >
              <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
              <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
              <div className="p-2.5 md:p-3 xl:p-4 rounded-neo-control bg-white shadow-[0_0_32px_rgba(255,255,255,0.22)]">
                <QRCodeSVG
                  value={joinUrl}
                  size={320}
                  level="M"
                  marginSize={3}
                  bgColor="#FFFFFF"
                  fgColor="#000000"
                  className="size-24 md:size-44 lg:size-[min(212px,29dvh)] xl:size-[min(264px,34dvh)] 2xl:size-[min(320px,38dvh)]"
                />
              </div>
            </div>

            <div className="text-[11px] md:text-xs lg:text-sm xl:text-base font-sans text-zinc-200 max-w-md mx-auto leading-tight tv-lobby-wide:text-lg">
              {g.scanWithYourPhoneCameraToJoin}
            </div>
          </div>

          {/* Блок кода комнаты и Морзе за пунктирной перфорацией */}
          <div className="neo-dossier-perforation relative z-10 w-1/2 md:w-full min-w-0 bg-background-main/80 p-2 md:p-3 lg:px-4 lg:py-3 xl:px-5 xl:py-4 2xl:px-6 2xl:py-5 flex flex-col justify-center items-center gap-1.5 xl:gap-2.5 shrink-0">
            {cleanRoomCode && (
              <div className="w-full max-w-md rounded-neo-control border border-white/15 bg-background-surface/90 px-3 py-1.5 xl:px-4 xl:py-2 flex flex-wrap items-center justify-between gap-2 shadow-inner">
                <span className="text-[11px] md:text-xs xl:text-sm font-display font-bold uppercase tracking-[0.2em] text-zinc-300">
                  {g.roomCode}
                </span>
                <span
                  data-testid="tv-lobby-room-code"
                  className="font-mono text-sm md:text-lg lg:text-xl xl:text-2xl 2xl:text-3xl font-black uppercase tracking-[0.18em] text-white whitespace-normal [overflow-wrap:anywhere] drop-shadow-[0_0_14px_rgba(255,255,255,0.25)]"
                >
                  {cleanRoomCode}
                </span>
              </div>
            )}

            <div className="flex flex-col items-center w-full">
              <div className="text-xs md:text-sm xl:text-base font-display font-black uppercase tracking-[0.28em] text-rose-300 mb-1 xl:mb-1.5 tv-lobby-wide:text-lg">
                {g.morseCode}
              </div>

              {/* Крупные визуальные пилюли точек и тире со свечением */}
              <div className="flex items-center justify-center gap-1.5 md:gap-2.5 lg:gap-3 py-0.5 md:py-1 xl:py-1.5 w-full md:min-h-8 xl:min-h-10" role={hasMorseCode ? 'img' : 'status'} aria-label={hasMorseCode ? displayMorse : undefined}>
                {hasMorseCode ? displayMorse.split('').map((sym, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-center min-w-0 border border-white/50 ${
                      sym === '.'
                        ? 'size-2.5 md:size-5 lg:size-6 xl:size-7 2xl:size-8 rounded-full bg-white shadow-[0_0_18px_rgba(244,63,94,0.95)]'
                        : 'w-5 h-2.5 md:w-12 md:h-5 lg:w-14 lg:h-6 xl:w-16 xl:h-7 2xl:w-20 2xl:h-8 rounded-full bg-white shadow-[0_0_18px_rgba(244,63,94,0.95)]'
                    }`}
                  />
                )) : <span className="text-sm lg:text-base text-white/75">{g.waitingForServerCode}</span>}
              </div>

              <div className="text-[11px] md:text-xs xl:text-sm 2xl:text-base font-sans text-zinc-200 mt-1 xl:mt-1.5 font-medium leading-snug">
                {g.remoteSignals} <span className="text-rose-300 font-sans font-bold">{g.tapDot}</span>, <span className="text-rose-300 font-sans font-bold">{g.holdDash}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ПРАВАЯ КОЛОНКА: Панель настроек, Игроки и Кнопка Старта */}
        <div className="flex flex-1 min-w-0 flex-col justify-between gap-2 md:gap-3 lg:gap-4 md:h-full min-h-0">
          
          {/* Секция 1: Выбор режима и формата с реальными баннерами и рельефом Neo-Noir */}
          <div className="neo-panel p-2.5 md:p-4 lg:p-5 rounded-neo-panel-large border-t-2 border-t-rose-500/60 shadow-neo-tv-panel space-y-2 md:space-y-3 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-display font-bold uppercase tracking-wider text-zinc-200">
                {g.sessionMode}
              </span>
              <div className="flex min-w-0 gap-1.5 bg-background-main/80 p-1 rounded-neo-panel border border-white/10 text-xs md:text-sm xl:text-base font-display font-bold uppercase shadow-inner">
                <button
                  type="button"
                  tabIndex={0}
                  data-tv-format-default
                  aria-pressed={!isPassAndPlay}
                  onClick={() => setIsPassAndPlay(false)}
                  className={`min-h-[44px] px-2.5 md:px-3.5 py-1 rounded-neo-control transition-colors duration-200 cursor-pointer ${
                    !isPassAndPlay
                      ? 'neo-btn-danger text-rose-50 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
                      : 'text-zinc-300 hover:text-white'
                  } ${remoteFocus}`}
                >
                  {g.twoPhones}
                </button>
                <button
                  type="button"
                  tabIndex={0}
                  aria-pressed={isPassAndPlay}
                  onClick={() => setIsPassAndPlay(true)}
                  className={`min-h-[44px] px-2.5 md:px-3.5 py-1 rounded-neo-control transition-colors duration-200 cursor-pointer ${
                    isPassAndPlay
                      ? 'neo-btn-danger text-rose-50 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
                      : 'text-zinc-300 hover:text-white'
                  } ${remoteFocus}`}
                >
                  PASS & PLAY
                </button>
              </div>
            </div>

            {/* Карточки 3 игровых режимов с реальными баннерами из public/assets/modes/ и 10-foot оверлеем */}
            <div className="grid grid-cols-3 gap-1.5 md:gap-2.5 lg:gap-3">
              {GAME_MODES_LIST.map((m) => {
                const isSelected = activeMode === m.id;
                const theme = MODE_THEMES[m.id];
                const bannerSrc = getModeBannerSrc(m.id);
                return (
                  <button
                    key={m.id}
                    aria-pressed={isSelected}
                    type="button"
                    tabIndex={0}
                    onClick={() => {
                      soundManager.play('click');
                      setSelectedMode(m.id);
                      onSelectMode?.(m.id);
                    }}
                    className={`group relative overflow-hidden p-1.5 md:p-3 lg:p-3.5 rounded-neo-panel bg-background-card border text-left transition-[transform,border-color,box-shadow] duration-300 cursor-pointer grid min-w-0 grid-rows-[minmax(2.5em,auto)_auto_auto] justify-items-start gap-1 md:gap-1.5 text-xs md:text-sm tv-lobby-wide:text-base ${
                      isSelected ? theme.selected : theme.normal
                    } ${remoteFocus}`}
                  >
                    <img
                      src={bannerSrc}
                      alt=""
                      aria-hidden="true"
                      decoding="async"
                      className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-transform duration-500 ${
                        isSelected ? 'opacity-80 scale-105' : 'opacity-55 group-hover:opacity-70 group-hover:scale-105'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 pointer-events-none ${
                        isSelected
                          ? 'bg-gradient-to-t from-background-main/95 via-background-main/70 to-background-main/35'
                          : 'bg-gradient-to-t from-background-main/95 via-background-main/82 to-background-main/55'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-px bg-white/30 pointer-events-none"
                    />
                    <span className="relative z-10 w-full font-display font-black uppercase text-white md:tracking-wide leading-tight [overflow-wrap:anywhere] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                      {m.label}
                    </span>
                    <span className={`relative z-10 max-w-full text-[11px] md:text-xs xl:text-sm font-display font-bold px-1.5 md:px-2.5 py-0.5 rounded-neo-control uppercase md:tracking-wider whitespace-normal leading-tight [overflow-wrap:anywhere] ${theme.badge}`}>
                      {m.badge}
                    </span>
                    <span className="relative z-10 text-[11px] md:text-sm xl:text-base font-sans text-zinc-100/90 font-medium leading-snug drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      {m.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Секция 2: Зона «ИГРОКИ» — компактная сетка без скроллбара */}
          <div className="neo-panel p-2.5 md:p-4 lg:p-5 rounded-neo-panel-large border-t-2 border-t-blue-500/50 shadow-neo-tv-panel flex-1 flex flex-col justify-between min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-sm md:text-lg tv-lobby-wide:text-2xl font-display font-bold uppercase tracking-widest text-zinc-100">
                  {g.onlinePlayers}{playerEntries.length})
                </span>
                {playerEntries.length > 0 && !isPassAndPlay && (
                  <span
                    data-testid="tv-lobby-ready-counter"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs lg:text-sm font-mono font-bold uppercase tracking-wider ${
                      allReady && playerEntries.length >= minimumPlayers
                        ? 'bg-blue-950/80 border-blue-400/60 text-blue-200 shadow-[0_0_12px_rgba(37,99,235,0.3)]'
                        : 'bg-background-main/80 border-white/15 text-zinc-200'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full ${
                        allReady && playerEntries.length >= minimumPlayers
                          ? 'bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.9)]'
                          : 'bg-zinc-500'
                      }`}
                    />
                    {g.readyCaps} {readyCount}/{playerEntries.length}
                  </span>
                )}
              </div>
              <span className="text-xs md:text-sm xl:text-base font-sans text-zinc-300 font-medium">
                {isPassAndPlay ? g.atLeast1Controller : g.atLeast2Controllers}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 md:gap-3 flex-1 min-h-0 content-center md:auto-rows-[minmax(0,7rem)] 2xl:auto-rows-[minmax(0,10rem)] tv-lobby-wide:auto-rows-[minmax(0,11rem)]">
              {playerEntries.length === 0 ? (
                <div className="col-span-2 p-5 rounded-neo-panel border border-dashed border-white/15 bg-white/[0.02] flex flex-col items-center justify-center text-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
                  <span className="text-sm lg:text-base font-display font-bold uppercase tracking-wider text-white/80">
                    {g.scanTheQrCodeToJoin}
                  </span>
                </div>
              ) : (
                playerEntries.map(([id, player], idx) => {
                  const isReady = Boolean(readyClients?.has(id));
                  const portraitSrc = getCharacterPortraitPath(`c${(idx % 9) + 1}`);
                  return (
                    <div
                      key={id}
                      data-player-ready={isReady ? 'true' : 'false'}
                      className={`neo-dossier-folder neo-enter-dossier ${isReady ? 'neo-dossier-folder--law ring-1 ring-blue-500/35' : ''} min-w-0 overflow-hidden`}
                    >
                      <div className="neo-dossier-stub w-5 md:w-9 px-1">
                        {player.isHost ? (
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="w-4 h-4 text-blue-300"
                          >
                            <path d="M2 18h20l-2-10-5 4-3-6-3 6-5-4-2 10z" />
                          </svg>
                        ) : (
                          <span className="font-mono text-xs font-bold text-zinc-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        )}
                      </div>
                      <div className="relative z-10 flex min-w-0 flex-1 items-center gap-1.5 md:gap-3 px-1.5 md:px-3 py-1.5 md:py-2.5 tv-lobby-wide:px-4">
                        <div className={`w-7 h-9 md:w-12 md:h-14 rounded-neo-badge overflow-hidden border bg-background-main shrink-0 ${
                          isReady ? 'border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.28)]' : 'border-white/20 opacity-85'
                        }`}>
                          <img
                            src={portraitSrc}
                            alt=""
                            aria-hidden="true"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col items-start gap-1.5 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-2.5">
                          <div className="min-w-0 w-full 2xl:flex-1 overflow-hidden">
                            <div className="whitespace-normal break-words [overflow-wrap:anywhere] line-clamp-2 leading-tight font-display text-sm md:text-base lg:text-lg xl:text-xl font-bold text-white 2xl:text-2xl" title={player.nickname}>
                              {player.nickname}
                            </div>
                          </div>
                          {isReady ? (
                            <span className="neo-dossier-stamp shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[11px] lg:text-xs 2xl:text-sm">
                              <span aria-hidden="true" className="size-2 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.95)]" />
                              {g.readyLabel}
                            </span>
                          ) : (
                            <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-2 py-0.5 lg:px-2.5 lg:py-1 rounded-neo-badge border border-white/15 bg-background-main/85 font-display text-[11px] lg:text-xs 2xl:text-sm font-bold uppercase tracking-wider text-zinc-200">
                              <span aria-hidden="true" className="size-2 rounded-full border border-zinc-400 bg-zinc-800" />
                              {g.notReadyLabel}
                            </span>
                          )}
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
              className={`neo-btn w-full min-h-11 md:h-14 rounded-neo-panel font-display font-black uppercase tracking-wider text-sm md:text-base lg:text-lg tv-lobby-wide:text-xl ${
                canStart && !isStarting
                  ? 'neo-btn-danger text-white shadow-[0_10px_35px_rgba(225,29,72,0.45),inset_0_1px_0_rgba(255,255,255,0.4)] cursor-pointer'
                  : 'bg-white/[0.03] border border-border-subtle text-white/70 cursor-not-allowed'
              } ${remoteFocus}`}
            >
              <div className="flex items-center justify-center gap-3">
                <span className="whitespace-normal leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]">
                  {isStarting ? g.starting : canStart ? g.startMatchCaps : waitingReason}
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
