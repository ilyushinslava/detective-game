export {
  EMPTY_INTERROGATION,
  CHARACTERS_DATA,
  isOppositeShift,
  getCharacterCoords,
  areAdjacent,
  getAdjacentCharacters,
  getPoliceReachableNeighborIds,
  isPoliceAccuseTargetInRange,
  resolveSpyActorSecretId,
  shiftBoard,
  canCleanup,
  canCleanupBoard,
  cleanupDeadCharacters,
  didAdvanceTurn,
  isRoleChangeTrigger,
  type NextPlayerInfo,
  resolveNextPlayerInfo,
} from "./gameLogic/boardCore";

export {
  createGameBoard,
  createInitialState,
  setInspectorRole,
} from "./gameLogic/setup";

export {
  killCharacter,
  exonerateFromHand,
  disguiseKiller,
  escapeManiac,
} from "./gameLogic/maniacRules";

export {
  robNeighbor,
  accuseCharacter,
  fastDisguise,
  swearInOfficer,
} from "./gameLogic/thiefRules";

export {
  getWinningSpy,
  getSpyFinalists,
  spyCatch,
  spyInterrogate,
} from "./gameLogic/secretServiceRules";
