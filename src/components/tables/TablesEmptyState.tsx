import { gatewayErrorMessage } from "../../utils/partyPeer";
import React from "react";
import { Button } from "../ui/Button";
import { ArchiveState } from "../ui/ArchiveState";
import type { RoomListStatus } from "../../hooks/useLobbyNetwork";
import { useTranslation } from "../../i18n/context";

interface TablesEmptyStateProps {
  lobbyTab: "PUBLIC" | "PRIVATE";
  onCreateRoom: () => void;
  hasActiveFilter?: boolean;
  onResetFilter?: () => void;
  onToggleMockRooms?: () => void;
  useMockRooms?: boolean;
  showCreateButton?: boolean;
  status?: RoomListStatus;
  onRetry?: () => void;
}

export const TablesEmptyState: React.FC<TablesEmptyStateProps> = ({
  lobbyTab,
  onCreateRoom,
  hasActiveFilter = false,
  onResetFilter,
  onToggleMockRooms,
  useMockRooms: _useMockRooms,
  showCreateButton = false,
  status = "ready",
  onRetry,
}) => {
  const { t } = useTranslation();
  const em = t.tables.empty;
  const variant = status === "loading" ? "loading" : status === "error" ? "error" : "empty";
  const tone = status === "error" ? "threat" : "law";

  const title =
    status === "loading"
      ? em.loadingTitle
      : status === "error"
        ? em.errorTitle
        : lobbyTab === "PUBLIC"
          ? em.noPublicTitle
          : em.noPrivateTitle;

  const description =
    status === "loading"
      ? em.loadingDesc
      : status === "error"
        ? gatewayErrorMessage()
        : lobbyTab === "PUBLIC"
          ? em.noPublicDesc
          : em.noPrivateDesc;

  const action = (
    <>
      {status === "error" && onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {em.retryLoad}
        </Button>
      )}
      {status === "ready" && hasActiveFilter && onResetFilter && (
        <Button
          variant="secondary"
          onClick={onResetFilter}
          className="px-5 min-h-[44px] min-w-[44px] text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer transition-[transform,background-color,border-color] active:scale-95"
        >
          {em.resetFilter}
        </Button>
      )}
      {status === "ready" && showCreateButton && (
        <Button
          variant="primary"
          onClick={onCreateRoom}
          className="px-6 min-h-[44px] min-w-[44px] text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer transition-[transform,background-color,border-color] active:scale-95"
        >
          {em.createFirst}
        </Button>
      )}
      {import.meta.env.DEV && onToggleMockRooms && (
        <button
          type="button"
          onClick={onToggleMockRooms}
          className="min-h-[44px] min-w-[44px] px-3 text-[11px] font-sans text-zinc-400 hover:text-blue-400 underline underline-offset-4 cursor-pointer transition"
        >
          {em.devFillMock}
        </button>
      )}
    </>
  );

  const hasAction =
    (status === "error" && Boolean(onRetry)) ||
    (status === "ready" && Boolean(hasActiveFilter && onResetFilter)) ||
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
