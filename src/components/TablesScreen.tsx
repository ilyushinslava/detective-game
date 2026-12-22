import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Button } from './ui/Button';
import { ArchiveState } from './ui/ArchiveState';
import { TablesHeader, TablesEmptyState, RoomItemCard } from './tables';
import type { NetworkTab } from './tables/TablesHeader';
import { Icons } from './ui/Icons';
import { Toast } from './Toast';
import { triggerHaptic } from '../utils/haptics';
import type { RoomListStatus } from '../hooks/useLobbyNetwork';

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
}

export function NetworkAlert({ networkError, clearNetworkError }: Pick<TablesScreenProps, "networkError" | "clearNetworkError">) {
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
            aria-label="Закрыть"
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
}) => {
  const [networkTab, setNetworkTab] = useState<NetworkTab>('TABLES');
  const [lobbyTab, setLobbyTab] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [selectedPrivateRoom, setSelectedPrivateRoom] = useState<any | null>(null);
  const [isMorseOpen, setIsMorseOpen] = useState(false);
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
      setToastMessage("ID скопирован в буфер обмена");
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
                Превышено время ожидания подключения к комнате. Попробуйте снова или отмените.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                onClick={() => handleJoinRoomSafe(joinTimeoutTarget.code, joinTimeoutTarget.mode)}
                className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-wider"
              >
                Повторить
              </Button>
              <Button
                variant="ghost"
                onClick={() => setJoinTimeoutTarget(null)}
                className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-wider text-rose-300"
              >
                Отмена
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Контент: либо список столов (TABLES), либо раздел «Друзья» (FRIENDS) */}
      {networkTab === "TABLES" ? (
        <>
          {/* Rooms List / Empty State */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 custom-scrollbar">
            {roomListStatus !== "ready" || sortedRooms.length === 0 ? (
              <TablesEmptyState
                lobbyTab={lobbyTab}
                status={roomListStatus}
                onRetry={onRetryRooms}
                onCreateRoom={() => setIsCreateRoomOpen(true)}
                onToggleMockRooms={toggleMockRooms}
                useMockRooms={useMockRooms}
              />
            ) : (
              <div className="w-full max-w-4xl mx-auto flex flex-col sm:grid sm:grid-cols-2 gap-3 pb-4">
                {sortedRooms.map((room) => (
                  <RoomItemCard
                    key={room.privateJoinId ?? room.roomCode}
                    room={room}
                    gameModes={GAME_MODES}
                    isJoining={joiningRoomCode === room.roomCode}
                    onSelectPrivateRoom={(r) => {
                      setSelectedPrivateRoom(r);
                      setIsMorseOpen(true);
                    }}
                    onJoinRoom={(code, mode) => handleJoinRoomSafe(code, mode)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Нижняя панель действий (только для столов) */}
          <div className="w-full shrink-0 bg-background-main/95 border-t border-border-subtle p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex justify-center z-20">
            <div className="w-full max-w-md">
              <Button
                variant="primary"
                fullWidth
                onClick={() => setIsCreateRoomOpen(true)}
                className="py-3.5 text-xs font-black uppercase tracking-widest rounded-xl touch-manipulation active:scale-95 duration-75 cursor-pointer"
              >
                + Создать партию
              </Button>
            </div>
          </div>
        </>
      ) : (
        /* Вкладка «Друзья»: карточка «Ваш ID» + честный статус списка друзей */
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3.5 sm:px-6 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] custom-scrollbar flex flex-col items-center">
          <div className="w-full max-w-lg space-y-3.5 min-w-0">
            {/* Карточка 1: Ваш ID агента */}
            <div className="neo-dossier-folder neo-dossier-folder--law relative overflow-hidden w-full min-w-0">
              <span className="neo-dossier-folder-spine" />
              <div className="flex-1 min-w-0 w-full p-4 sm:p-5 flex flex-col gap-3 relative">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 rounded-full hidden sm:block blur-2xl pointer-events-none" />

                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                    <Icons.Key className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                      Ваш ID агента
                    </h2>
                    <p className="text-xs font-sans text-zinc-400 leading-snug break-words">
                      Постоянный идентификатор вашего профиля
                    </p>
                  </div>
                </div>

                {/* Поле с ID и кнопка копирования */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-black/40 border border-white/10 rounded-xl p-2 sm:p-2.5 min-w-0">
                  <div
                    className="flex-1 min-w-0 font-mono text-[11px] sm:text-xs font-bold text-zinc-200 select-all whitespace-nowrap overflow-x-auto custom-scrollbar px-2 py-1"
                    title={profileId}
                  >
                    {profileId || "—"}
                  </div>

                  <Button
                    variant="secondary"
                    disabled={!profileId}
                    onClick={() => handleCopyId(profileId)}
                    className="min-h-[44px] px-3.5 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 shrink-0 rounded-lg touch-manipulation cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color]"
                    title="Скопировать ID"
                  >
                    {isCopied ? (
                      <>
                        <Icons.Check className="w-3.5 h-3.5 text-blue-400" />
                        <span className="text-blue-300">Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Icons.Copy className="w-3.5 h-3.5 text-blue-400" />
                        <span>Скопировать</span>
                      </>
                    )}
                  </Button>
                </div>

                <p className="text-xs font-sans text-zinc-400 leading-relaxed whitespace-normal break-words neo-dossier-perforation pt-3">
                  Этот же ID отображается в вашем профиле. Сохраните его, если нужно перенести или подтвердить аккаунт.
                </p>
              </div>
            </div>

            {/* Карточка 2: Честный статус списка друзей и приглашений */}
            <div className="neo-dossier-folder neo-dossier-folder--law flex-col p-4 sm:p-5 items-center text-center relative overflow-hidden w-full min-w-0">
              <div className="relative w-11 h-11 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-400 mb-2.5 shadow-inner shrink-0">
                <Icons.Users className="w-5 h-5 text-blue-400/80" />
              </div>

              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white mb-1.5">
                Список друзей и приглашения
              </h3>

              <p className="text-xs font-sans text-zinc-400 leading-relaxed max-w-sm whitespace-normal break-words">
                Прямые приглашения по ID пока недоступны. Чтобы сыграть с другом, создайте приватную комнату во вкладке «Столы» и передайте ему код комнаты.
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
      {isMorseOpen && (
        <div className="fixed inset-0 z-50 bg-background-main flex flex-col">
          <Suspense fallback={
            <div className="flex-1 flex items-center justify-center px-4">
              <ArchiveState
                variant="loading"
                title="Загрузка подключения…"
                description="Подготавливаем экран ввода кода"
              />
            </div>
          }>
            <ControllerConnectView
              initialTab="MORSE"
              targetRoomCode={selectedPrivateRoom?.roomCode}
              targetPrivateJoinId={selectedPrivateRoom?.privateJoinId}
              targetHostName={selectedPrivateRoom?.hostName}
              onConnect={(roomCode, morseCode) => {
                setIsMorseOpen(false);
                const roomMode = selectedPrivateRoom?.mode;
                setSelectedPrivateRoom(null);
                handleJoinRoom(roomCode, roomMode, morseCode);
              }}
              onBackToMenu={() => {
                setIsMorseOpen(false);
                setSelectedPrivateRoom(null);
              }}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
};
