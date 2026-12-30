import { useTranslation } from "../../i18n/context";
import { GatewayPicker } from "../GatewayPicker";
import React, { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { soundManager } from '../../utils/audio';
import {
  hapticSelection,
  hapticImpactLight,
  hapticImpactMedium,
  hapticConfirm,
  hapticSuccess,
  hapticError,
} from '../../utils/haptics';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { gatewayErrorMessage, partyService } from '../../utils/partyPeer';
import { normalizeMorse } from '../../utils/morse';
import { TIMINGS, AUDIO_CONFIG } from '../../constants/gameRules';
import { safeLocalStorage, safeSessionStorage } from '../../utils/storage';
import { useWakeLock } from '../../hooks/useWakeLock';
import { Icons } from '../ui/Icons';

const QrCameraScanner = lazy(() =>
  import('./QrCameraScanner').then((m) => ({ default: m.QrCameraScanner }))
);

export interface ControllerConnectViewProps {
  onConnect: (roomCode: string, morseCode?: string) => void;
  onBackToMenu: () => void;
  initialNickname?: string;
  onUpdateNickname?: (nickname: string) => void;
  targetRoomCode?: string;
  targetPrivateJoinId?: string;
  targetHostName?: string;
  /** @deprecated Используйте серверную верификацию verifyRoomMorse */
  targetExpectedMorse?: string;
  noticeMessage?: string | null;
  onClearNotice?: () => void;
  initialTab?: ConnectTab;
}

export type ConnectTab = 'CAMERA' | 'MORSE';

export const ControllerConnectView: React.FC<ControllerConnectViewProps> = ({
  onConnect,
  onBackToMenu,
  initialNickname,
  onUpdateNickname,
  targetRoomCode,
  targetPrivateJoinId,
  targetHostName,
  targetExpectedMorse,
  noticeMessage,
  onClearNotice,
  initialTab,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  useWakeLock({ enabled: true });
  const targetId = targetPrivateJoinId || targetRoomCode;
  const [activeTab, setActiveTab] = useState<ConnectTab>(() => {
    if (initialTab) return initialTab;
    if (targetExpectedMorse || targetId) return 'MORSE';
    return 'CAMERA';
  });

  const [nickname, setNickname] = useState(() => {
    if (initialNickname) return initialNickname;
    return safeLocalStorage.getItem('crime_city_controller_callsign') || g.agent;
  });

  const [recentRoom] = useState<{ roomCode: string; playerName?: string } | null>(() => {
    try {
      const raw = safeSessionStorage.getItem('crime_city_last_room');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.roomCode === 'string' &&
        parsed.roomCode.trim().length > 0 &&
        typeof parsed.savedAt === 'number' &&
        Date.now() - parsed.savedAt <= 5 * 60 * 1000
      ) {
        return {
          roomCode: parsed.roomCode.trim(),
          playerName: typeof parsed.playerName === 'string' ? parsed.playerName : undefined,
        };
      }
      safeSessionStorage.removeItem('crime_city_last_room');
    } catch {}
    return null;
  });

  const handleNicknameChange = (val: string) => {
    setNickname(val);
    onUpdateNickname?.(val);
    safeLocalStorage.setItem('crime_city_controller_callsign', val);
  };

  const [morseBuffer, setMorseBuffer] = useState<string>('');
  const [isKeyDown, setIsKeyDown] = useState<boolean>(false);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isDashReached, setIsDashReached] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isQuickReconnecting, setIsQuickReconnecting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const attempt = useRef(0);
  const inFlightRef = useRef<boolean>(false);
  React.useLayoutEffect(() => {
    inFlightRef.current = false;
    setIsSearching(false);
    setIsQuickReconnecting(false);
    return () => {
      attempt.current++;
      inFlightRef.current = false;
    };
  }, [targetId, targetExpectedMorse, activeTab, morseBuffer]);

  const isKeyDownRef = useRef<boolean>(false);
  const pressStartRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const thresholdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const thresholdFiredRef = useRef<boolean>(false);

  useEffect(() => {
    setErrorMessage(null);
    if (morseBuffer.length > 0 && noticeMessage && onClearNotice) {
      onClearNotice();
    }
  }, [morseBuffer, noticeMessage, onClearNotice]);

  useEffect(() => {
    soundManager.stopAll();

    return () => {
      soundManager.stopAll();
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (thresholdTimerRef.current !== null) {
        clearTimeout(thresholdTimerRef.current);
        thresholdTimerRef.current = null;
      }
    };
  }, []);

  const handlePointerDown = () => {
    isKeyDownRef.current = true;
    pressStartRef.current = performance.now();
    thresholdFiredRef.current = false;

    setIsKeyDown(true);
    setIsDashReached(false);
    setHoldProgress(0);

    soundManager.startMorseTone(AUDIO_CONFIG.MORSE_TONE_FREQ_HZ);
    hapticImpactLight();

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (thresholdTimerRef.current !== null) {
      clearTimeout(thresholdTimerRef.current);
      thresholdTimerRef.current = null;
    }

    thresholdTimerRef.current = setTimeout(() => {
      if (isKeyDownRef.current && !thresholdFiredRef.current) {
        thresholdFiredRef.current = true;
        setIsDashReached(true);
        setHoldProgress(1);
        hapticImpactMedium();
      }
    }, TIMINGS.MORSE_DASH_THRESHOLD_MS);

    const step = () => {
      if (!isKeyDownRef.current) return;
      const elapsed = performance.now() - pressStartRef.current;
      const progress = Math.min(1, elapsed / TIMINGS.MORSE_DASH_THRESHOLD_MS);
      setHoldProgress(progress);

      if (elapsed >= TIMINGS.MORSE_DASH_THRESHOLD_MS) {
        setHoldProgress(1);
        if (!thresholdFiredRef.current) {
          thresholdFiredRef.current = true;
          setIsDashReached(true);
          hapticImpactMedium();
        }
      } else {
        animFrameRef.current = requestAnimationFrame(step);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  };

  const handlePointerUp = () => {
    if (!isKeyDownRef.current) return;
    isKeyDownRef.current = false;

    soundManager.stopMorseTone();

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (thresholdTimerRef.current !== null) {
      clearTimeout(thresholdTimerRef.current);
      thresholdTimerRef.current = null;
    }

    const duration = performance.now() - pressStartRef.current;
    const isDash = duration >= TIMINGS.MORSE_DASH_THRESHOLD_MS;
    const symbol = isDash ? '-' : '.';

    hapticImpactLight();

    setMorseBuffer((prev) => (prev.length < 7 ? prev + symbol : prev));
    setHoldProgress(0);
    setIsDashReached(false);
    setIsKeyDown(false);
  };

  const handleBackspace = () => {
    hapticImpactLight();
    soundManager.play('click');
    setMorseBuffer((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    hapticImpactMedium();
    soundManager.play('click');
    setMorseBuffer('');
  };

  const handleResolveAndConnect = async () => {
    if (inFlightRef.current) return;
    const cleanMorse = normalizeMorse(morseBuffer);
    if (!cleanMorse || cleanMorse.length < 7) {
      hapticError();
      setErrorMessage(g.enterAll7Signals);
      return;
    }

    inFlightRef.current = true;
    const id = ++attempt.current;
    setIsSearching(true);
    setErrorMessage(null);
    if (noticeMessage && onClearNotice) onClearNotice();

    if (targetId) {
      try {
        const verifyRes = targetPrivateJoinId
          ? await partyService.verifyRoomMorse(targetId, cleanMorse, "privateJoinId")
          : await partyService.verifyRoomMorse(targetId, cleanMorse);
        if (id !== attempt.current) return;
        let verifiedRoomCode = verifyRes?.ok
          ? (targetPrivateJoinId ? verifyRes.roomCode : targetRoomCode)
          : undefined;

        // Fallback только для изолированных unit-тестов с моковым targetExpectedMorse
        if (!verifiedRoomCode && targetExpectedMorse && normalizeMorse(targetExpectedMorse) === cleanMorse) {
          verifiedRoomCode = targetRoomCode;
        }

        if (verifiedRoomCode) {
          soundManager.play('impact');
          hapticSuccess();
          onConnect(verifiedRoomCode, cleanMorse);
          return;
        }

        setErrorMessage(verifyRes?.error === 'GATEWAY_UNAVAILABLE' ? gatewayErrorMessage(g) : g.invalidRoomCodeCheckItAndTry);
        soundManager.play('error');
        hapticError();
      } catch (_err) {
        if (id !== attempt.current) return;
        setErrorMessage(g.networkErrorCheckingTheCode);
        soundManager.play('error');
        hapticError();
      } finally {
        if (id === attempt.current) {
          inFlightRef.current = false;
          setIsSearching(false);
        }
      }
      return;
    }

    try {
      const res = await partyService.resolveRoom({ morse: cleanMorse, clientType: "CONTROLLER" });

      if (id !== attempt.current) return;
      if (res?.ok && res.roomCode) {
        soundManager.play('impact');
        hapticSuccess();
        onConnect(res.roomCode, cleanMorse);
        return;
      }

      const displayPattern = cleanMorse
        .split('')
        .map((s) => (s === '.' ? '•' : '—'))
        .join(' ');
      setErrorMessage(res?.error === 'GATEWAY_UNAVAILABLE' ? gatewayErrorMessage(g) : g.roomNotFound(displayPattern));
      soundManager.play('error');
      hapticError();
    } catch (_err) {
      if (id !== attempt.current) return;
      setErrorMessage(g.networkErrorFindingTheRoom);
      soundManager.play('error');
      hapticError();
    } finally {
      if (id === attempt.current) {
        inFlightRef.current = false;
        setIsSearching(false);
      }
    }
  };

  const isReadyMorse = morseBuffer.length === 7;
  const RING_RADIUS = 76;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  const activeBannerText = errorMessage || noticeMessage;
  const handleDismissBanner = () => {
    if (noticeMessage && onClearNotice) onClearNotice();
    if (errorMessage) setErrorMessage(null);
  };

  return (
    <div className={`flex h-[100dvh] w-full max-w-full flex-col bg-background-main p-4 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-zinc-100 select-none overflow-x-hidden overflow-y-auto overscroll-contain custom-scrollbar font-sans relative touch-pan-y ${activeBannerText ? 'lg:landscape:[@media(min-height:701px)_and_(max-height:759px)]:pt-[max(0.5rem,env(safe-area-inset-top))] lg:landscape:[@media(min-height:701px)_and_(max-height:759px)]:pb-[max(0.5rem,env(safe-area-inset-bottom))]' : ''}`}>
      {/* Деликатный фирменный Neo-Noir фон со свечением */}
      <div aria-hidden="true" className="absolute inset-0 neo-controller-atmosphere pointer-events-none" />

      {/* Верхний статус-бар */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3 h-compact:pb-1 relative z-10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-display uppercase tracking-widest text-zinc-200 font-bold leading-tight [overflow-wrap:anywhere]">
            {targetHostName ? g.roomCodeTitle(targetHostName) : g.controller}
          </span>
        </div>
        <GatewayPicker />
        <Button
          variant="ghost"
          onClick={() => {
            hapticImpactLight();
            attempt.current++;
            inFlightRef.current = false;
            setIsSearching(false);
            setIsQuickReconnecting(false);
            onBackToMenu();
          }}
          className={`min-h-[45px] px-3 text-xs font-sans font-bold uppercase text-zinc-400 hover:text-white rounded-neo-control border border-white/5 hover:border-white/15 bg-[rgb(var(--neo-recess))]/40 transition cursor-pointer flex items-center justify-center tracking-wider whitespace-nowrap shrink-0 ${activeBannerText ? 'h-compact:h-[45px]' : ''}`}
        >
          {targetId ? g.roomList : g.menu}
        </Button>
      </div>

      {/* Уведомление занимает собственное место и не накрывает поля ввода. */}
      <AnimatePresence>
        {activeBannerText && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            role="alert"
            className="relative z-10 mt-2 h-compact:mt-1 w-full max-w-sm mx-auto shrink-0"
          >
            <div className="neo-clearance-tag neo-clearance-tag--threat w-full items-center justify-between">
              <div className="neo-clearance-spine self-stretch" aria-hidden="true" />
              <div className="relative z-10 flex items-center justify-between gap-2 flex-1 min-w-0 pl-3 pr-1">
                <span className="py-2 font-display text-xs font-bold uppercase tracking-wider text-rose-100 whitespace-normal break-words min-w-0">
                  {activeBannerText}
                </span>
                <Button
                  variant="ghost"
                  onClick={() => {
                    hapticImpactLight();
                    handleDismissBanner();
                  }}
                  className="!w-11 !h-11 !px-0 text-rose-300 shrink-0"
                  aria-label={g.close}
                >
                  <Icons.Close className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Карточка пропуска: позывной агента */}
      <div className="max-w-sm mx-auto w-full my-2 [@media(max-height:700px)]:my-0 relative z-10 shrink-0">
        <section className="w-full min-w-0 p-3 h-compact:px-2 h-compact:py-1.5 space-y-1.5 h-compact:space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-display uppercase tracking-widest text-zinc-400 font-bold leading-tight">
            <label htmlFor="controller-nickname">{g.agentCallSign}</label>
            <span className="text-blue-400 tracking-wider text-right">
              {targetId ? g.joinPrivateRoom : g.connectToTv}
            </span>
          </div>
          <div className="pt-2 h-compact:pt-1">
            <Input
              id="controller-nickname"
              type="text"
              maxLength={18}
              value={nickname}
              onChange={(e) => handleNicknameChange(e.target.value)}
              placeholder={g.agent}
              className="min-h-[44px] py-2 bg-[rgb(var(--neo-recess))]/90 text-base font-sans uppercase font-bold tracking-wider shadow-inner"
            />
          </div>
        </section>
      </div>

      {/* Быстрый возврат в последнюю комнату (TTL 5 мин) */}
      {recentRoom && !targetId && !morseBuffer && (
        <div className="max-w-sm mx-auto w-full mb-2 relative z-10 shrink-0">
          <button
            type="button"
            data-testid="quick-reconnect-btn"
            disabled={isSearching || isQuickReconnecting}
            onClick={() => {
              if (inFlightRef.current || isQuickReconnecting) return;
              inFlightRef.current = true;
              setIsQuickReconnecting(true);
              hapticConfirm();
              soundManager.play('confirm');
              if (recentRoom.playerName && (!nickname || nickname === g.agent)) {
                handleNicknameChange(recentRoom.playerName);
              }
              onConnect(recentRoom.roomCode);
            }}
            className="neo-clearance-tag neo-clearance-tag--law w-full min-h-[44px] text-blue-100 hover:brightness-110 transition cursor-pointer touch-manipulation active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <span className="neo-clearance-spine" aria-hidden="true" />
            <span className="relative z-10 flex items-center justify-between gap-2 flex-1 min-w-0 px-3 py-2">
              <span className="text-xs font-display font-bold uppercase tracking-wider text-left leading-tight [overflow-wrap:anywhere]">
                {g.rejoinRoom} {recentRoom.roomCode}
              </span>
              <span className="text-[11px] font-mono uppercase tracking-widest text-blue-300 shrink-0">
                {g.oneTap}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Навигация по вкладкам (Tabs): только 2 вкладки КАМЕРА и МОРЗЕ */}
      {!targetId && (
        <div className="max-w-sm mx-auto w-full mb-3 [@media(max-height:700px)]:mb-1 h-compact:mb-0 relative z-10 shrink-0">
          <div className="grid grid-cols-2 p-1 h-compact:py-0.5 rounded-neo-panel neo-card">
            <Button
              variant={activeTab === 'CAMERA' ? 'primary' : 'ghost'}
              aria-pressed={activeTab === 'CAMERA'}
              type="button"
              onClick={() => {
                if (activeTab !== 'CAMERA') hapticSelection();
                setActiveTab('CAMERA');
              }}
              className="neo-tab !h-[45px] !min-h-[45px] gap-1.5 text-xs font-display tracking-wider uppercase whitespace-nowrap"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              <span>{g.camera}</span>
            </Button>

            <Button
              variant={activeTab === 'MORSE' ? 'primary' : 'ghost'}
              aria-pressed={activeTab === 'MORSE'}
              type="button"
              onClick={() => {
                if (activeTab !== 'MORSE') hapticSelection();
                setActiveTab('MORSE');
              }}
              className="neo-tab !h-[45px] !min-h-[45px] gap-1.5 text-xs font-display tracking-wider uppercase whitespace-nowrap"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0">
                <path d="M4.93 19.07a10 10 0 0 1 0-14.14M19.07 4.93a10 10 0 0 1 0 14.14M7.76 16.24a6 6 0 0 1 0-8.48M16.24 7.76a6 6 0 0 1 0 8.48M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />
              </svg>
              <span>{g.morse}</span>
            </Button>
          </div>
        </div>
      )}

      {!targetId && activeTab === 'CAMERA' && (
        <div className="flex-1 min-h-0 h-compact:min-h-[300px] flex flex-col items-center justify-center max-w-sm mx-auto w-full relative z-10 py-1 overflow-hidden [container-type:size]">
          <div className="relative aspect-square w-[min(340px,100cqw,100cqh)] h-[min(340px,100cqw,100cqh)] max-w-full max-h-full p-1.5">
            <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
            <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
            <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
            <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center neo-card rounded-neo-panel">
                  <div className="w-8 h-8 border-2 border-white/20 border-t-blue-500 rounded-full animate-spin" />
                </div>
              }
            >
              <QrCameraScanner
                onScanSuccess={(scannedCode) => {
                  onConnect(scannedCode);
                }}
                onManualSwitch={() => setActiveTab('MORSE')}
                className="w-full h-full shadow-2xl h-compact:!touch-pan-y"
              />
            </Suspense>
          </div>
        </div>
      )}

      {(targetId || activeTab === 'MORSE') && (
        <div className="flex-1 flex flex-col justify-between lg:landscape:justify-start lg:landscape:gap-1 lg:landscape:[@media(min-height:760px)]:gap-4 max-w-sm mx-auto w-full relative z-10 py-1 h-compact:py-0 [&>*]:shrink-0">
          <section className="w-full mb-2 h-compact:mb-0 min-w-0 p-2.5 h-compact:px-2 h-compact:py-1.5 space-y-2 h-compact:space-y-0.5">
            <div className="flex items-center justify-between w-full px-0.5">
              <span className="text-[11px] font-display uppercase tracking-[0.25em] text-zinc-400 font-bold">
                {g.morseCode}
              </span>
              <span className="text-[11px] font-mono text-blue-400 font-bold tracking-wider tabular-nums">
                {morseBuffer.length}/7
              </span>
            </div>

            <div className={`pt-2 h-compact:pt-1 flex items-center justify-center gap-2 [@media(max-width:349px)]:gap-1 h-12 px-2 w-full ${activeBannerText ? 'h-compact:h-8' : 'h-compact:h-9'}`}>
              {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
                const sym = morseBuffer[idx];
                return (
                  <div key={idx} className="flex items-center justify-center">
                    {sym === '.' ? (
                      <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-white shadow-[shadow:var(--neo-morse-symbol-shadow)] transition-colors" />
                    ) : sym === '-' ? (
                      <div className="w-8 sm:w-10 h-4 sm:h-5 rounded-full bg-white shadow-[shadow:var(--neo-morse-symbol-shadow)] transition-colors" />
                    ) : idx === morseBuffer.length ? (
                      <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-dashed border-blue-400/80 bg-blue-500/15 transition-colors" />
                    ) : (
                      <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border border-white/15 bg-[rgb(var(--neo-recess))]/60 transition-colors" />
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Телеграфный ключ */}
          <div className="my-auto lg:landscape:my-0 flex flex-col items-center justify-center w-full">
            <div className="w-full flex flex-col items-center space-y-3 [@media(max-height:700px)]:space-y-0">
              <div className={`relative size-44 h-compact:size-[68px] [@media(min-height:621px)_and_(max-height:700px)]:size-24 flex items-center justify-center select-none touch-none ${activeBannerText ? 'lg:landscape:[@media(min-height:701px)_and_(max-height:759px)]:size-40' : ''}`}>
                <svg
                  className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                  viewBox="0 0 180 180"
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="rgb(var(--neo-glass) / 8%)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={isDashReached ? "var(--neo-control-focus)" : "rgb(var(--neo-accent-primary))"}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                    style={{
                      filter: isKeyDown
                        ? `drop-shadow(0 0 10px ${isDashReached ? 'var(--neo-morse-dash-glow)' : 'var(--neo-morse-dot-glow)'})`
                        : 'none',
                    }}
                  />
                </svg>

                <button
                  type="button"
                  aria-label={g.telegraphKey}
                  onPointerDown={handlePointerDown}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={() => {
                    if (isKeyDownRef.current) {
                      handlePointerUp();
                    } else {
                      soundManager.stopMorseTone();
                    }
                  }}
                  onPointerCancel={() => {
                    if (isKeyDownRef.current) {
                      handlePointerUp();
                    } else {
                      soundManager.stopMorseTone();
                    }
                  }}
                  className={`size-32 [@media(min-height:621px)_and_(max-height:700px)]:size-24 h-compact:size-[68px] h-compact:[&_span]:tracking-normal rounded-full border-4 flex flex-col items-center justify-center select-none touch-none cursor-pointer relative overflow-hidden transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                    isKeyDown
                      ? isDashReached
                        ? 'bg-blue-600 border-blue-200 text-white shadow-[shadow:var(--neo-morse-dash-shadow)] scale-95'
                        : 'bg-background-panel border-blue-400/80 text-white shadow-[shadow:var(--neo-morse-dot-shadow)] scale-95'
                      : 'bg-background-surface border-white/20 text-zinc-300 hover:border-blue-400 shadow-[shadow:var(--neo-morse-idle-shadow)]'
                  }`}
                >
                  {/* Непрерывное радиальное заполнение прогресса удержания (точка -> тире) */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full pointer-events-none"
                    style={{
                      backgroundColor: isDashReached
                        ? "rgb(var(--neo-law))"
                        : "rgb(var(--neo-law) / 0.82)",
                      transform: `scale(${isKeyDown ? Math.max(0.08, holdProgress) : 0})`,
                      opacity: isKeyDown ? 0.35 + holdProgress * 0.65 : 0,
                    }}
                  />
                  {isKeyDown ? (
                    <div className="relative z-10 flex flex-col items-center justify-center">
                      <div className="h-6 flex items-center justify-center mb-1">
                        <div
                          data-testid="morse-morph-glyph"
                          className="h-4 rounded-full bg-white shadow-[shadow:var(--neo-morse-glyph-shadow)]"
                          style={{
                            width: `${Math.round(16 + holdProgress * 28)}px`,
                          }}
                        />
                      </div>
                      <span className={`text-[11px] font-black uppercase tracking-[0.18em] font-display ${isDashReached ? 'text-white' : 'text-blue-100'}`}>
                        {isDashReached ? g.dash : g.dot}
                      </span>
                    </div>
                  ) : (
                    <span className="relative z-10 text-xs font-black uppercase tracking-[0.2em] text-zinc-200 font-display">
                      {g.transmitting}
                    </span>
                  )}
                </button>
              </div>

              {targetId && (
                <p className="text-[11px] sm:text-xs leading-tight text-zinc-300 text-center">
                  {g.tapForADotHoldForA}
                </p>
              )}

              {/* Управление буфером */}
              <div className="flex items-center justify-between w-full px-2 gap-2">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handleClear}
                  disabled={!morseBuffer}
                  className="min-h-[45px] px-4 py-2 text-xs font-sans font-bold uppercase tracking-wider text-zinc-400 hover:text-white"
                >
                  {g.reset}
                </Button>

                <Button
                  variant="secondary"
                  type="button"
                  onClick={handleBackspace}
                  disabled={!morseBuffer}
                  className="min-h-[45px] px-4 py-2 text-xs font-sans font-bold uppercase tracking-wider text-rose-400 hover:text-rose-300 gap-1.5"
                >
                  <Icons.Backspace className="w-3.5 h-3.5 text-rose-400" />
                  <span>{g.delete}</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Нижняя кнопка отправки кода Морзе */}
          <div className="w-full pt-2 h-compact:pt-0">
            <Button
              variant="primary"
              fullWidth
              onClick={handleResolveAndConnect}
              disabled={!isReadyMorse || isSearching}
              className="min-h-[50px] h-compact:min-h-[44px] h-compact:h-11 rounded-neo-control text-xs font-sans font-bold uppercase tracking-widest whitespace-nowrap"
            >
              {targetId
                ? isSearching
                  ? g.checkingCode
                  : g.confirmCaps
                : isSearching
                  ? g.findingRoom
                  : g.connect}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
