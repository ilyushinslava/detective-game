import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { App as CapApp } from '@capacitor/app';
import { TURN_GRACE_PERIOD_SECONDS } from '../../constants/gameRules';
import {
  addDisconnectedPlayer,
  getPrimaryDisconnectedPlayer,
  removeReconnectedPlayer,
  syncDisconnectedPlayersFromRoomStatus,
  type TvDisconnectedPlayer,
  type TvDisconnectedPlayersMap,
} from '../../utils/tvDisconnectState';
import { partyService } from '../../utils/partyPeer';
import type { TvRematchRoleAction } from './TvVictoryScreen';

export type TvFocusedControl = 'NONE' | 'CONTINUE' | 'RESTART' | 'EXIT';

interface UseTvBoardControlsParams {
  boardRef: React.RefObject<HTMLDivElement>;
  disconnectedPlayer?: { nickname?: string; clientId?: string; graceTimeoutSec: number } | null;
  isFinished: boolean;
  hideExit: boolean;
  onRestart?: (roleAction?: TvRematchRoleAction) => void;
  onExit?: () => void;
  clearSuspenseClimax: () => void;
}

export function useTvBoardControls({
  boardRef,
  disconnectedPlayer,
  isFinished,
  hideExit,
  onRestart,
  onExit,
  clearSuspenseClimax,
}: UseTvBoardControlsParams) {
  const [focusedControl, setFocusedControl] = useState<TvFocusedControl>('NONE');
  const isPauseOpen = focusedControl !== 'NONE';

  const [internalDisconnectedPlayers, setInternalDisconnectedPlayers] = useState<TvDisconnectedPlayersMap>({});
  const internalDisconnected: TvDisconnectedPlayer | null = useMemo(
    () => getPrimaryDisconnectedPlayer(internalDisconnectedPlayers),
    [internalDisconnectedPlayers]
  );
  const activeDisconnected = disconnectedPlayer ?? internalDisconnected;
  const isDisconnected = Boolean(activeDisconnected);
  const [tvGraceLeft, setTvGraceLeft] = useState(TURN_GRACE_PERIOD_SECONDS);

  // Слушатель событий дисконнекта игроков
  useEffect(() => {
    const handleDisc = (info: { nickname?: string; clientId?: string; graceTimeoutSec: number }) => {
      setInternalDisconnectedPlayers((prev) => addDisconnectedPlayer(prev, info));
      setTvGraceLeft(info.graceTimeoutSec || TURN_GRACE_PERIOD_SECONDS);
    };
    const handleRec = (info?: { clientId?: string; nickname?: string }) => {
      setInternalDisconnectedPlayers((prev) => removeReconnectedPlayer(prev, info));
    };
    const handleRoomStatus = (data: { players?: Record<string, { nickname?: string; isDisconnected?: boolean }> }) => {
      if (data?.players) {
        setInternalDisconnectedPlayers((prev) => syncDisconnectedPlayersFromRoomStatus(prev, data.players));
      }
    };

    const unsubDisc = partyService.subscribe("playerDisconnected", handleDisc);
    const unsubRec = partyService.subscribe("playerReconnected", handleRec);
    const unsubStatus = partyService.subscribe("roomStatus", handleRoomStatus);

    return () => {
      unsubDisc();
      unsubRec();
      unsubStatus();
    };
  }, []);

  // Таймер грейс-периода связи
  useEffect(() => {
    if (!activeDisconnected) return;
    const interval = setInterval(() => {
      setTvGraceLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeDisconnected]);

  // Перехват аппаратной кнопки Назад на Android TV через Capacitor App API
  useEffect(() => {
    if (isFinished) return;
    let listenerHandle: any = null;
    let isMounted = true;
    const togglePause = () => {
      if (isDisconnected) return;
      setFocusedControl((current) => current === 'NONE' ? 'CONTINUE' : 'NONE');
    };

    try {
      CapApp.addListener('backButton', togglePause).then((handle) => {
        if (isMounted) {
          listenerHandle = handle;
        } else {
          handle?.remove?.();
        }
      }).catch(() => {
        // Окружение без Capacitor App плагина (браузер / тесты)
      });
    } catch {
      // Защитный fallback
    }

    const handleDomBackButton = (e: Event) => {
      e.preventDefault();
      togglePause();
    };
    document.addEventListener('backbutton', handleDomBackButton);

    return () => {
      isMounted = false;
      document.removeEventListener('backbutton', handleDomBackButton);
      try {
        listenerHandle?.remove?.();
      } catch {
        // Защитный fallback
      }
    };
  }, [isFinished, isDisconnected]);

  // Обработчик клавиатуры и ТВ-пульта: изоляция паузы и навигации
  useEffect(() => {
    if (isFinished) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // Escape / Back (ESCAPE = 27, KEYCODE_BACK = 4, Backspace, BrowserBack)
      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.keyCode === 27 ||
        e.keyCode === 4 ||
        e.keyCode === 8
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (isDisconnected) return;
        setFocusedControl((current) => current === 'NONE' ? 'CONTINUE' : 'NONE');
        return;
      }

      if (!isPauseOpen && !isDisconnected) return;

      const controls: TvFocusedControl[] = ['CONTINUE'];
      if (onRestart) controls.push('RESTART');
      if (onExit && !hideExit) controls.push('EXIT');

      if (e.key === 'Tab') {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        const direction = e.shiftKey ? -1 : 1;
        setFocusedControl(controls[(currentIndex + direction + controls.length) % controls.length]);
        return;
      }

      // Модалка паузы ОТКРЫТА: управляем фокусом контролов с пульта
      // D-Pad Left: фокус на Реванш (НАЧАТЬ ЗАНОВО)
      if (e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21) {
        e.preventDefault();
        if (onRestart) setFocusedControl('RESTART');
        return;
      }

      // D-Pad Right: фокус на Выход
      if (e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22) {
        e.preventDefault();
        if (onExit && !hideExit) setFocusedControl('EXIT');
        return;
      }

      // D-Pad Up: последовательно вверх (CONTINUE ↔ RESTART ↔ EXIT)
      if (e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19) {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        setFocusedControl(controls[(currentIndex - 1 + controls.length) % controls.length]);
        return;
      }

      // D-Pad Down: последовательно вниз (CONTINUE ↔ RESTART ↔ EXIT)
      if (e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20) {
        e.preventDefault();
        const index = controls.indexOf(focusedControl);
        const currentIndex = index === -1 ? 0 : index;
        setFocusedControl(controls[(currentIndex + 1) % controls.length]);
        return;
      }

      // Enter / Select (DPAD_CENTER = 23, ENTER = 66, Space = 32, Enter = 13) -> выполнение действия
      if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32 || e.keyCode === 23 || e.keyCode === 66) {
        e.preventDefault();
        if (focusedControl === 'RESTART' && onRestart) {
          clearSuspenseClimax();
          setFocusedControl('NONE');
          onRestart();
        } else if (focusedControl === 'EXIT' && onExit) {
          clearSuspenseClimax();
          setFocusedControl('NONE');
          onExit();
        } else if (focusedControl === 'CONTINUE') {
          setFocusedControl('NONE');
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedControl, isPauseOpen, isDisconnected, onRestart, onExit, hideExit, isFinished, clearSuspenseClimax]);

  useEffect(() => {
    if (isDisconnected) {
      setFocusedControl((prev) => (prev === 'NONE' ? 'CONTINUE' : prev));
    } else {
      setFocusedControl((prev) => (prev !== 'NONE' ? 'NONE' : prev));
    }
  }, [isDisconnected]);

  const prevFocusedControlRef = useRef(focusedControl);
  useEffect(() => {
    if (prevFocusedControlRef.current !== 'NONE' && focusedControl === 'NONE' && !isFinished && !isDisconnected) {
      boardRef.current?.querySelector<HTMLElement>('[data-tv-pause-btn="true"]')?.focus({ preventScroll: true });
    }
    prevFocusedControlRef.current = focusedControl;
  }, [focusedControl, isFinished, isDisconnected, boardRef]);

  useEffect(() => {
    if (isFinished) setFocusedControl('NONE');
  }, [isFinished]);

  return {
    focusedControl,
    setFocusedControl,
    isPauseOpen,
    activeDisconnected,
    isDisconnected,
    tvGraceLeft,
  };
}
