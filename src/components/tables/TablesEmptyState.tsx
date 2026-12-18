import { gatewayErrorMessage } from "../../utils/partyPeer";
import React from "react";
import { Button } from "../ui/Button";
import { ArchiveState } from "../ui/ArchiveState";
import type { RoomListStatus } from "../../hooks/useLobbyNetwork";

interface TablesEmptyStateProps {
  lobbyTab: "PUBLIC" | "PRIVATE";
  onCreateRoom: () => void;
  onToggleMockRooms?: () => void;
  useMockRooms?: boolean;
  showCreateButton?: boolean;
  status?: RoomListStatus;
  onRetry?: () => void;
}

export const TablesEmptyState: React.FC<TablesEmptyStateProps> = ({
  lobbyTab,
  onCreateRoom,
  onToggleMockRooms,
  useMockRooms: _useMockRooms,
  showCreateButton = false,
  status = "ready",
  onRetry,
}) => {
  const variant = status === "loading" ? "loading" : status === "error" ? "error" : "empty";
  const tone = status === "error" ? "threat" : "law";

  const title =
    status === "loading"
      ? "Загрузка списка столов…"
      : status === "error"
        ? "Не удалось загрузить список столов"
        : lobbyTab === "PUBLIC"
          ? "Нет активных столов"
          : "Нет приватных столов";

  const description =
    status === "loading"
      ? "Обновляем список открытых и приватных комнат."
      : status === "error"
        ? gatewayErrorMessage()
        : lobbyTab === "PUBLIC"
          ? "В списке пока нет открытых партий. Создайте стол, чтобы пригласить игроков."
          : "В списке пока нет приватных партий. Создайте стол с кодом доступа.";

  const action = (
    <>
      {status === "error" && onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Повторить загрузку
        </Button>
      )}
      {status === "ready" && showCreateButton && (
        <Button
          variant="primary"
          onClick={onCreateRoom}
          className="px-6 min-h-[44px] min-w-[44px] text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer transition-[transform,background-color,border-color] active:scale-95"
        >
          + Создать первый стол
        </Button>
      )}
      {import.meta.env.DEV && onToggleMockRooms && (
        <button
          type="button"
          onClick={onToggleMockRooms}
          className="min-h-[44px] min-w-[44px] px-3 text-[11px] font-sans text-zinc-400 hover:text-blue-400 underline underline-offset-4 cursor-pointer transition"
        >
          [DEV] Заполнить тестовыми столами (12 шт)
        </button>
      )}
    </>
  );

  const hasAction =
    (status === "error" && Boolean(onRetry)) ||
    (status === "ready" && showCreateButton) ||
    Boolean(import.meta.env.DEV && onToggleMockRooms);

  return (
    <ArchiveState
      variant={variant}
      tone={tone}
      title={title}
      description={description}
      hideIconOnShortViewport={status === "error"}
      action={hasAction ? action : undefined}
      className="my-auto"
    />
  );
};
