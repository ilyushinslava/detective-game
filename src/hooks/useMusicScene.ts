// src/hooks/useMusicScene.ts
import { useEffect } from "react";
import type { MusicScene } from "../config/musicConfig";
import type { TvPartyState } from "./useTvPartySession";
import { musicManager } from "../utils/musicManager";
import { menuAmbient } from "../utils/menuAmbient";

export interface ResolveMusicSceneParams {
  showSplash: boolean;
  isLobbyOpen: boolean;
  tvPartyState: TvPartyState;
  hasWinner: boolean;
  isControllerMode: boolean;
}

export function resolveMusicScene(params: ResolveMusicSceneParams): MusicScene {
  if (params.isControllerMode) {
    return "silent";
  }
  if (params.showSplash || params.hasWinner) {
    return "stinger";
  }
  const isInMatch =
    params.tvPartyState === "TV_BOARD" ||
    (params.tvPartyState === "NONE" && !params.isLobbyOpen);

  return isInMatch ? "match" : "menu";
}

/**
 * Синхронизирует текущую сцену приложения (`menu` / `match` / `stinger`) с `musicManager`.
 * На мобильном ТВ-контроллере (`clientType === 'CONTROLLER'`) автозапуск фоновой музыки подавляется.
 */
export function useMusicScene(params: ResolveMusicSceneParams): void {
  const { showSplash, isLobbyOpen, tvPartyState, hasWinner, isControllerMode } = params;

  useEffect(() => {
    musicManager.setAutoplaySuppressed(isControllerMode);
    menuAmbient.setSuppressed(isControllerMode);
  }, [isControllerMode]);

  useEffect(() => {
    const nextScene = resolveMusicScene({
      showSplash,
      isLobbyOpen,
      tvPartyState,
      hasWinner,
      isControllerMode,
    });
    musicManager.setScene(nextScene);

    if (nextScene === "menu" && !musicManager.hasTracksForScene("menu")) {
      menuAmbient.start();
    } else {
      menuAmbient.stop();
    }
  }, [showSplash, isLobbyOpen, tvPartyState, hasWinner, isControllerMode]);

  useEffect(() => {
    return () => {
      menuAmbient.stop();
    };
  }, []);
}
