import { useTranslation } from "../../i18n/context";
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';

import type { GameModeType } from '../../types/game';
import { GAME_MODES, GAME_TITLE, GAME_MODES_META } from '../../constants/gameMeta';
import { WIN_CONDITIONS } from '../../constants/gameRules';
import { Icons } from '../ui/Icons';
import { ALL_CHARACTERS } from '../../constants/characters';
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

const DEFAULT_VISIBLE_SLOTS = 4;
const MAX_VISIBLE_SLOTS = 9;
const EMPTY_PLAYERS: Record<string, { nickname: string; isHost?: boolean; isDisconnected?: boolean }> = {};

export const TvLobbyView: React.FC<TvLobbyViewProps> = React.memo(({
  roomCode,
  morseCode,
  players = EMPTY_PLAYERS,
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

  const joinUrl = useMemo(
    () => getTvControllerJoinUrl(roomCode, detectedLanHost),
    [roomCode, detectedLanHost],
  );

  const [selectedMode, setSelectedMode] = useState<GameModeType>();
  const [isPassAndPlay, setIsPassAndPlay] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeMode = selectedMode ?? propSelectedMode ?? GAME_MODES.MANIAC_VS_OPERATIVE;

  // Мгновенная визуализация кода комнаты в виде Морзе (точки и тире)
  const displayMorse = morseCode?.trim() ?? '';
  const hasMorseCode = /^[.-]{7}$/.test(displayMorse);

  const GAME_MODES_LIST = useMemo<Array<{ id: GameModeType; label: string; badge: string; desc: string }>>(() => [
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
  ], [lang, g]);

  const activePlayersMap = connectedPlayers ?? players;
  const playerEntries = useMemo(
    () => Object.entries(activePlayersMap).filter(([, player]) => !player.isDisconnected),
    [activePlayersMap],
  );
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

  const handleStartGame = useCallback(() => {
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
  }, [canStart, isStarting, onStartGame, activeMode, isPassAndPlay]);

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
    <div ref={lobbyRef} className="tv-root tv-cinema tv-cinema-lobby">
      <header className="flex items-center justify-between">
        {!hideExit && onExit ? (
          <button type="button" onClick={onExit}>
            <Icons.ArrowLeft className="size-[1.3em]" />
            {g.menu}
          </button>
        ) : <span>{GAME_TITLE[lang]}</span>}
        <h1>{g.matchLobby}</h1>
      </header>

      <div className="tv-cinema-columns">
        <section>
          <h2>{g.sessionMode}</h2>
          <div className="tv-formats">
            <button type="button" data-tv-format-default aria-pressed={!isPassAndPlay}
              onClick={() => setIsPassAndPlay(false)}>
              {g.twoPhones}
            </button>
            <button type="button" aria-pressed={isPassAndPlay} onClick={() => setIsPassAndPlay(true)}>
              {g.passAndPlay}
            </button>
          </div>
          <h2>{g.gameModeHostSelects}</h2>
          {GAME_MODES_LIST.map(m => (
            <button key={m.id} type="button" className="tv-mode" aria-pressed={activeMode === m.id}
              onClick={() => {
                soundManager.play('click');
                setSelectedMode(m.id);
                onSelectMode?.(m.id);
              }}>
              <img src={getModeBannerSrc(m.id)} alt="" loading="lazy" decoding="async" className="object-cover object-top" />
              <span className="relative">
                <strong>{m.label}</strong>
                <span className="block text-white/80">{m.desc} · {m.badge}</span>
              </span>
              {activeMode === m.id && <Icons.Check className="relative size-[1.3em] shrink-0" />}
            </button>
          ))}
        </section>

        <section className="tv-join">
          <h2>{g.joinByPhone}</h2>
          <span className="sr-only">{joinUrl}</span>
          <QRCodeSVG value={joinUrl} size={320} level="L" marginSize={4}
            title={g.scanWithYourPhoneCameraToJoin} />
          {cleanRoomCode && (
            <div className="flex items-center justify-center space-x-[.75em]">
              <span>{g.roomCode}</span>
              <strong className="tv-room-code" data-testid="tv-lobby-room-code">{cleanRoomCode}</strong>
            </div>
          )}
          <div>{g.morseCode}</div>
          {hasMorseCode ? (
            <div className="tv-signals" role="img" aria-label={displayMorse}>
              {displayMorse.split('').map((sym, idx) => (
                <span key={idx} className={sym === '.' ? 'w-[.8em]' : 'w-[1.85em]'} />
              ))}
            </div>
          ) : <span role="status">{g.waitingForServerCode}</span>}
          <p className="text-balance">
            {g.remoteSignals}<br />
            <span className="inline-block">{g.tapDot}</span>{' '}
            <span className="inline-block">{g.holdDash}</span>
          </p>
        </section>

        <section className="min-w-0">
          <div className="flex items-center justify-between">
            <h2>{g.onlinePlayers(playerEntries.length)}</h2>
            <span data-testid="tv-lobby-ready-counter">{g.readyCaps} {readyCount}/{playerEntries.length}</span>
          </div>
          <p>{isPassAndPlay ? g.atLeast1Controller : g.atLeast2Controllers}</p>
          <div
            className="tv-slots"
            data-compact-grid={playerEntries.length > DEFAULT_VISIBLE_SLOTS ? 'true' : undefined}
          >
            {playerEntries.map(([id, player], idx) => {
              const isReady = Boolean(readyClients?.has(id));
              const portrait = ALL_CHARACTERS[idx % ALL_CHARACTERS.length];
              return (
                <div key={id} data-player-ready={isReady}>
                  <img src={getCharacterPortraitPath(portrait.id)} alt="" loading="lazy" decoding="async" className="object-cover object-top" />
                  {player.isHost && <Icons.Crown className="size-[1em] shrink-0 text-white" />}
                  <strong className="min-w-0 [overflow-wrap:anywhere]">{player.nickname}</strong>
                  <span className="ml-auto flex shrink-0 items-center space-x-[.35em]">
                    {isReady ? <Icons.Check className="size-[1.2em] rounded-full bg-blue-600 text-white" />
                      : <Icons.Clock className="size-[1.2em]" />}
                    <span>{isReady ? g.readyLabel : g.notReadyLabel}</span>
                  </span>
                </div>
              );
            })}
            {Array.from(
              {
                length: Math.max(
                  0,
                  (playerEntries.length > DEFAULT_VISIBLE_SLOTS ? MAX_VISIBLE_SLOTS : DEFAULT_VISIBLE_SLOTS) -
                    playerEntries.length
                ),
              },
              (_, i) => (
                <div key={i} className="text-white/60">
                  <span className="font-mono">{String(playerEntries.length + i + 1).padStart(2, '0')}</span>
                  {i === 0 && !playerEntries.length ? g.scanTheQrCodeToJoin : g.waiting}
                </div>
              )
            )}
          </div>
        </section>
      </div>

      <footer className="flex items-center justify-center">
        <button type="button" className="tv-cinema-action" data-tv-start-btn="true"
          onClick={handleStartGame}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleStartGame();
            }
          }}
          disabled={!canStart || isStarting}>
          {canStart && !isStarting && <Icons.Fingerprint className="size-[1.4em]" />}
          {isStarting ? g.starting : canStart ? g.startMatchCaps : waitingReason}
        </button>
      </footer>
    </div>
  );
});
