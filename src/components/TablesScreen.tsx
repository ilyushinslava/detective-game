import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Button } from './ui/Button';
import { ArchiveState } from './ui/ArchiveState';
import { TablesHeader, TablesEmptyState, RoomItemCard } from './tables';
import type { NetworkTab } from './tables/TablesHeader';
import { Icons } from './ui/Icons';
import { Toast } from './Toast';
import { triggerHaptic } from '../utils/haptics';
import type { RoomListStatus } from '../hooks/useLobbyNetwork';
import { useTranslation } from '../i18n/context';

const ControllerConnectView = lazy(() =>
  import('./controller/ControllerConnectView').then((m) => ({ default: m.ControllerConnectView }))
);

interface TablesScreenProps {
  profileId: string;
  roomFilter: string;
  setRoomFilter: (filter: string) => void;
  filteredRooms: any[];
  joinCode?: string;
  setJoinCode?: (code: string) => void;
  handleJoinRoom: (code: string, mode?: any, morseCode?: string) => void;
  setIsCreateRoomOpen: (open: boolean) => void;
  ROOM_FILTERS: Array<{ id: string; label: string }>;
  GAME_MODES: any[];
  soundManager?: any;
  onBack?: () => void;
  networkError?: string | null;
  clearNetworkError?: () => void;
  roomListStatus?: RoomListStatus;
  onRetryRooms?: () => void;
  useMockRooms?: boolean;
  toggleMockRooms?: () => void;
  initialOpenJoinByCode?: boolean;
  onConsumeOpenJoinByCode?: () => void;
}

export function NetworkAlert({ networkError, clearNetworkError }: Pick<TablesScreenProps, "networkError" | "clearNetworkError">) {
  const { t } = useTranslation();
  return (
    <div className="mx-4 sm:mx-6 mt-3 neo-clearance-tag neo-clearance-tag--threat text-rose-200 text-xs font-mono shrink-0">
      <span className="neo-clearance-spine" />
      <div className="flex-1 px-3 py-2 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
          <span className="min-w-0 break-words" role="alert">{networkError}</span>
        </div>
        {clearNetworkError && (
          <Button
            variant="ghost"
            onClick={clearNetworkError}
            className="!w-11 !h-11 !px-0 text-rose-400 shrink-0 ml-2"
            aria-label={t.tables.close}
          >
            ✕
          </Button>
        )}
      </div>
    </div>
  );
}

export const TablesScreen: React.FC<TablesScreenProps> = ({
  profileId,
  roomFilter,
  setRoomFilter,
  filteredRooms,
  joinCode: _joinCode,
  setJoinCode: _setJoinCode,
  handleJoinRoom,
  setIsCreateRoomOpen,
  ROOM_FILTERS,
  GAME_MODES,
  soundManager,
  onBack,
  networkError,
  clearNetworkError,
  roomListStatus = "ready",
  onRetryRooms,
  useMockRooms,
  toggleMockRooms,
  initialOpenJoinByCode = false,
  onConsumeOpenJoinByCode,
}) => {
  const { t } = useTranslation();
  const tb = t.tables;
  const [networkTab, setNetworkTab] = useState<NetworkTab>('TABLES');
  const [lobbyTab, setLobbyTab] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [selectedPrivateRoom, setSelectedPrivateRoom] = useState<any | null>(null);
  const morseSession = React.useRef(0);
  const [morseId, setMorseId] = useState<number | null>(null);
  React.useLayoutEffect(() => () => { morseSession.current++; }, []);
  const closeMorse = () => {
    morseSession.current++;
    setMorseId(null);
    setSelectedPrivateRoom(null);
  };

  useEffect(() => {
    if (!initialOpenJoinByCode) return;
    setNetworkTab('TABLES');
    setSelectedPrivateRoom(null);
    setMorseId(++morseSession.current);
    onConsumeOpenJoinByCode?.();
  }, [initialOpenJoinByCode, onConsumeOpenJoinByCode]);
  const [joiningRoomCode, setJoiningRoomCode] = useState<string | null>(null);
  const [joiningRoomMode, setJoiningRoomMode] = useState<any>(undefined);
  const [joinTimeoutTarget, setJoinTimeoutTarget] = useState<{ code: string; mode?: any } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const handleCopyId = async (idToCopy: string) => {
    if (!idToCopy) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(idToCopy);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = idToCopy;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      if (soundManager?.play) soundManager.play("click");
      triggerHaptic("success");
      setIsCopied(true);
      setToastMessage(t.profile.idCopied);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error("Ошибка при копировании ID:", err);
    }
  };

  // Сброс спиннера при получении сетевой ошибки
  useEffect(() => {
    if (networkError) {
      setJoiningRoomCode(null);
      setJoinTimeoutTarget(null);
    }
  }, [networkError]);

  // Таймаут ожидания входа в комнату (12 с)
  useEffect(() => {
    if (!joiningRoomCode) return;
    const code = joiningRoomCode;
    const mode = joiningRoomMode;
    const timer = window.setTimeout(() => {
      setJoiningRoomCode(null);
      setJoinTimeoutTarget({ code, mode });
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [joiningRoomCode, joiningRoomMode]);

  const handleJoinRoomSafe = (code: string, mode?: any) => {
    if (joiningRoomCode) return;
    setJoinTimeoutTarget(null);
    setJoiningRoomCode(code);
    setJoiningRoomMode(mode);
    clearNetworkError?.();
    handleJoinRoom(code, mode);
  };

  // Разделение списка комнат на "Открытые игры" и "Приватные игры"
  const openRooms = filteredRooms.filter((r) => !r.isPrivate);
  const privateRooms = filteredRooms.filter((r) => Boolean(r.isPrivate));
  const currentRooms = lobbyTab === 'PUBLIC' ? openRooms : privateRooms;

  // Умная сортировка: сначала доступные (WAITING), затем идущие матчи (IN_GAME), затем полные (FULL)
  const sortedRooms = [...currentRooms].sort((a, b) => {
    const getStatusWeight = (r: any) => {
      const isFull = (r.playersCount || 0) >= (r.maxPlayers || 2);
      const isInGame = r.status === "PLAYING" || r.status === "IN_GAME";
      if (!isFull && !isInGame) return 1; // WAITING: наивысший приоритет
      if (isInGame) return 2;
      return 3; // FULL: в конец
    };
    return getStatusWeight(a) - getStatusWeight(b);
  });

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-background-panel/60 via-background-main to-background-main overflow-hidden relative w-full max-w-full">
      {/* Фоновые мягкие сферы для сетевого хаба */}
      <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-600/12 hidden sm:block blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 -right-24 w-80 h-80 rounded-full bg-rose-600/[0.07] hidden sm:block blur-3xl pointer-events-none" />

      <TablesHeader
        onBack={onBack}
        networkTab={networkTab}
        onNetworkTabChange={setNetworkTab}
        lobbyTab={lobbyTab}
        onTabChange={setLobbyTab}
        openRoomsCount={openRooms.length}
        privateRoomsCount={privateRooms.length}
        roomFilter={roomFilter}
        onFilterChange={setRoomFilter}
        roomFilters={ROOM_FILTERS}
        soundManager={soundManager}
        useMockRooms={useMockRooms}
        onToggleMockRooms={toggleMockRooms}
      />

      {/* Оповещение об ошибке подключения */}
      {networkError && (
        <NetworkAlert networkError={networkError} clearNetworkError={clearNetworkError} />
      )}

      {!networkError && joinTimeoutTarget && (
        <div
          data-testid="join-timeout-alert"
          className="mx-4 sm:mx-6 mt-3 neo-clearance-tag neo-clearance-tag--threat text-rose-200 text-xs font-mono shrink-0"
        >
          <span className="neo-clearance-spine" />
          <div className="flex-1 px-3 py-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <span className="min-w-0 break-words" role="alert">
                {tb.joinTimeout}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                onClick={() => handleJoinRoomSafe(joinTimeoutTarget.code, joinTimeoutTarget.mode)}
                className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-wider"
              >
                {tb.retry}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setJoinTimeoutTarget(null)}
                className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-wider text-rose-300"
              >
                {tb.cancel}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Контент: либо список столов (TABLES — Вариант B: лента + боковая панель), либо раздел «Друзья» (FRIENDS) */}
      {networkTab === "TABLES" ? (
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[1fr_320px] xl:grid-cols-[1fr_352px]">
          {/* Основная плоская лента столов на тонких разделителях divide-y */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-6 py-2 [@media(max-height:450px)]:py-1 custom-scrollbar lg:border-r lg:border-white/[0.08]">
            {roomListStatus !== "ready" || sortedRooms.length === 0 ? (
              <TablesEmptyState
                lobbyTab={lobbyTab}
                status={roomListStatus}
                onRetry={onRetryRooms}
                onCreateRoom={() => setIsCreateRoomOpen(true)}
                hasActiveFilter={roomFilter !== "ALL"}
                onResetFilter={() => setRoomFilter("ALL")}
                onToggleMockRooms={toggleMockRooms}
                useMockRooms={useMockRooms}
              />
            ) : (
              <div className="w-full max-w-4xl mx-auto flex flex-col divide-y divide-white/[0.08] pb-4">
                {sortedRooms.map((room) => (
                  <RoomItemCard
                    key={room.privateJoinId ?? room.roomCode}
                    room={room}
                    gameModes={GAME_MODES}
                    isJoining={joiningRoomCode === room.roomCode}
                    onSelectPrivateRoom={(r) => {
                      setSelectedPrivateRoom(r);
                      setMorseId(++morseSession.current);
                    }}
                    onJoinRoom={(code, mode) => handleJoinRoomSafe(code, mode)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Боковая панель действий на ПК (lg+) / нижняя панель на мобилке (< lg) с единственным рубиновым CTA */}
          <aside className="w-full shrink-0 bg-background-main/95 lg:bg-background-surface/70 border-t lg:border-t-0 border-white/[0.08] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-6 flex flex-col lg:justify-between gap-6 z-20">
            <div className="hidden lg:flex flex-col gap-3">
              <div className="flex items-center gap-2 text-zinc-100">
                <Icons.Key aria-hidden="true" className="w-4 h-4 text-blue-400 shrink-0" />
                <h2 className="font-display text-base font-bold uppercase tracking-wider">
                  {t.gameplay.joinPrivateRoom}
                </h2>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {tb.waitingModal.morseHint}
              </p>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => {
                  setSelectedPrivateRoom(null);
                  setMorseId(++morseSession.current);
                }}
                className="min-h-[44px] text-xs font-bold uppercase tracking-wider rounded-neo-control cursor-pointer"
              >
                {t.gameplay.useMorseCode}
              </Button>
            </div>

            <div className="hidden lg:block h-px bg-white/[0.08]" />

            <div className="w-full max-w-md mx-auto lg:max-w-none flex flex-col gap-3">
              <div className="hidden lg:flex flex-col gap-1">
                <h2 className="font-display text-base font-bold uppercase tracking-wider text-white">
                  {tb.createModal.title}
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {tb.empty.noPrivateDesc}
                </p>
              </div>
              <Button
                variant="primary-danger"
                fullWidth
                onClick={() => setIsCreateRoomOpen(true)}
                className="py-3.5 text-xs font-black uppercase tracking-widest rounded-neo-control touch-manipulation active:scale-95 duration-75 cursor-pointer shadow-[0_10px_28px_rgba(225,29,72,0.3)]"
              >
                {tb.createMatch}
              </Button>
            </div>
          </aside>
        </div>
      ) : (
        /* Вкладка «Друзья»: плоский список секций на разделителях без вложенных коробок */
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] custom-scrollbar flex flex-col items-center">
          <div className="w-full max-w-lg divide-y divide-white/[0.08] min-w-0">
            {/* Секция 1: Ваш ID агента */}
            <div className="pb-6 flex flex-col gap-3 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Icons.Key aria-hidden="true" className="w-4 h-4 text-blue-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                    {tb.yourAgentId}
                  </h2>
                  <p className="text-xs font-sans text-zinc-400 leading-snug break-words">
                    {tb.permanentProfileId}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                <div
                  className="flex-1 min-w-0 font-mono text-[11px] sm:text-xs font-bold text-zinc-200 select-all whitespace-nowrap overflow-x-auto custom-scrollbar py-2 px-3 rounded-neo-control border border-white/10 bg-background-surface"
                  title={profileId}
                >
                  {profileId || "—"}
                </div>

                <Button
                  variant="secondary"
                  disabled={!profileId}
                  onClick={() => handleCopyId(profileId)}
                  className="min-h-[44px] px-3.5 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 shrink-0 rounded-neo-control touch-manipulation cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color]"
                  title={tb.copyIdTitle}
                >
                  {isCopied ? (
                    <>
                      <Icons.Check className="w-3.5 h-3.5 text-blue-400" />
                      <span className="text-blue-300">{tb.copied}</span>
                    </>
                  ) : (
                    <>
                      <Icons.Copy className="w-3.5 h-3.5 text-blue-400" />
                      <span>{tb.copy}</span>
                    </>
                  )}
                </Button>
              </div>

              <p className="text-xs font-sans text-zinc-400 leading-relaxed whitespace-normal break-words">
                {tb.idHint}
              </p>
            </div>

            {/* Секция 2: Честный статус списка друзей и приглашений */}
            <div className="pt-6 flex flex-col items-start gap-2 min-w-0">
              <div className="flex items-center gap-2">
                <Icons.Users aria-hidden="true" className="w-4 h-4 text-blue-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  {tb.friendsTitle}
                </h3>
              </div>

              <p className="text-xs font-sans text-zinc-400 leading-relaxed whitespace-normal break-words">
                {tb.friendsNotice}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Всплывающее уведомление о копировании */}
      <Toast
        message={toastMessage}
        type="info"
        onClose={() => setToastMessage(null)}
        duration={1500}
      />

      {/* Оверлей ввода 7-значного кода Морзе (пароль к выбранной приватной комнате) */}
      {morseId !== null && (
        <div className="fixed inset-0 z-50 bg-background-main flex flex-col">
          <Suspense fallback={
            <div className="flex-1 flex items-center justify-center px-4">
              <ArchiveState
                variant="loading"
                title={tb.loadingConnectTitle}
                description={tb.loadingConnectDesc}
              />
            </div>
          }>
            <ControllerConnectView
              key={morseId}
              initialTab="MORSE"
              targetRoomCode={selectedPrivateRoom?.roomCode}
              targetPrivateJoinId={selectedPrivateRoom?.privateJoinId}
              targetHostName={selectedPrivateRoom?.hostName}
              onConnect={(roomCode, morseCode) => {
                if (morseSession.current !== morseId) return;
                const roomMode = selectedPrivateRoom?.mode;
                closeMorse();
                handleJoinRoom(roomCode, roomMode, morseCode);
              }}
              onBackToMenu={() => {
                if (morseSession.current === morseId) closeMorse();
              }}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
};
