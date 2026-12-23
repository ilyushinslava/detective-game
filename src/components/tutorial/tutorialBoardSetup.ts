import { BOARD_GRID_SIZE, WIN_CONDITIONS } from "../../constants/gameRules";
import { ALL_CHARACTERS } from "../../constants/characters";
import { getCurrentLanguage } from "../../i18n/context";
import type { Language } from "../../i18n/types";
import type { Character, GameModeType, GameState, Role, SpyPlayer } from "../../types/game";
import type { TutorialModule, CanonicalTutorialModule } from "./tutorialTypes";

export { type TutorialModule, type CanonicalTutorialModule };

interface CellPlacement {
  id: string;
  row: number;
  col: number;
}

function buildDeterministicBoard(
  placements: CellPlacement[],
  exoneratedCoords: Array<[number, number]> = []
): Character[][] {
  const pool = ALL_CHARACTERS.slice(0, BOARD_GRID_SIZE ** 2).map((c) => ({
    ...c,
    isAlive: true,
    isExonerated: false,
    isRobbed: false,
  }));

  const byId = new Map(pool.map((c) => [c.id, c]));
  const reservedIds = new Set(placements.map((p) => p.id));
  const remaining = pool.filter((c) => !reservedIds.has(c.id));

  const grid: (Character | null)[][] = Array.from({ length: BOARD_GRID_SIZE }, () =>
    Array.from({ length: BOARD_GRID_SIZE }, () => null)
  );

  for (const p of placements) {
    const char = byId.get(p.id);
    if (char) {
      grid[p.row][p.col] = { ...char };
    }
  }

  let remIdx = 0;
  for (let r = 0; r < BOARD_GRID_SIZE; r++) {
    for (let c = 0; c < BOARD_GRID_SIZE; c++) {
      if (!grid[r][c]) {
        grid[r][c] = { ...remaining[remIdx++] };
      }
    }
  }

  const exoneratedSet = new Set(exoneratedCoords.map(([r, c]) => `${r},${c}`));
  return grid.map((row, r) =>
    row.map((cell, c) => ({
      ...cell!,
      isExonerated: cell!.isExonerated || exoneratedSet.has(`${r},${c}`),
    }))
  );
}

function makeBaseTutorialState(params: {
  mode: GameModeType;
  board: Character[][];
  currentTurn: Role;
  playerRole: Role;
  killerSecretId: string;
  detectiveSecretId: string;
  detectiveHand?: string[];
  killerHand?: string[];
  uniformedOfficers?: string[];
  victimList?: string[];
  evidenceDeck?: string[];
  spies?: SpyPlayer[];
  activeSpyIndex?: number;
  spyTargetTrophies?: number;
}): GameState {
  return {
    mode: params.mode,
    opponent: "AI",
    playerRole: params.playerRole,
    boardSize: BOARD_GRID_SIZE,
    board: params.board,
    currentTurn: params.currentTurn,
    killerSecretId: params.killerSecretId,
    detectiveSecretId: params.detectiveSecretId,
    detectiveHand: params.detectiveHand ?? [],
    evidenceDeck: params.evidenceDeck ?? [],
    victimList: params.victimList ?? [],
    killerHand: params.killerHand ?? [],
    uniformedOfficers: params.uniformedOfficers ?? [],
    inspectorChoices: [],
    killCount: 0,
    trophiesKiller: 0,
    trophiesDetective: 0,
    blockedShift: null,
    lastShift: null,
    showLastShiftTrail: true,
    lastRobbedId: null,
    winner: null,
    spies: params.spies,
    activeSpyIndex: params.activeSpyIndex,
    spyTargetTrophies: params.spyTargetTrophies,
    maxTurns: 16,
    lastInterrogation: null,
    lastSpyInterrogation: null,
    interrogationRadar: null,
    isHotseatCoverOpen: false,
    isPrivacyScreenActive: false,
    log: [],
  };
}

export const createSpecialSecretServiceState = (
  lang: Language = getCurrentLanguage()
): GameState => {
  // Агент «Зенит» (c1) на [2][2], свидетель Алиса Смирнова (c9) на [1][1],
  // вражеский резидент «Дамаск» Марк Воронов (c2) на [1][2] — все строго в радиусе 3×3.
  const board = buildDeterministicBoard([
    { id: "c1", row: 2, col: 2 },
    { id: "c9", row: 1, col: 1 },
    { id: "c2", row: 1, col: 2 },
  ]);

  const isEn = lang === "en";
  const spies: SpyPlayer[] = [
    { id: "p1", name: isEn ? "Zenith" : "Зенит", secretId: "c1", trophies: 0, isAI: false },
    { id: "p2", name: isEn ? "Damascus" : "Дамаск", secretId: "c2", trophies: 0, isAI: true },
  ];

  return makeBaseTutorialState({
    mode: "SECRET_SERVICE",
    board,
    currentTurn: "DETECTIVE",
    playerRole: "DETECTIVE",
    killerSecretId: "c2",
    detectiveSecretId: "c1",
    evidenceDeck: ["c18", "c19", "c20"],
    spies,
    activeSpyIndex: 0,
    spyTargetTrophies: WIN_CONDITIONS.SECRET_SERVICE.DEFAULT_TROPHIES_REQUIRED,
  });
};

export const createTutorialGameState = (module: TutorialModule): GameState => {
  if (module === "BASICS" || module === "MENU") {
    // ДЕЛО №01: Оперативник c1 на [1][1], цель Елена Соколова c3 на [4][4].
    // Шаг 1: col-down-4 -> c3 переносится с [4][4] на [0][4] (циклический перенос).
    // Шаг 2: row-right-0 -> c3 переносится с [0][4] на [0][0] (в радиус 3×3 от c1 [1][1]).
    const board = buildDeterministicBoard([
      { id: "c1", row: 1, col: 1 },
      { id: "c3", row: 4, col: 4 },
      { id: "c25", row: 3, col: 3 },
    ]);

    return makeBaseTutorialState({
      mode: "MANIAC_VS_OPERATIVE",
      board,
      currentTurn: "DETECTIVE",
      playerRole: "DETECTIVE",
      killerSecretId: "c3",
      detectiveSecretId: "c1",
      detectiveHand: ["c13", "c14", "c15"],
      victimList: ["c18", "c19", "c20", "c21"],
      evidenceDeck: ["c22", "c23"],
    });
  }

  if (module === "DEDUCTION") {
    // ДЕЛО №02: Оперативник c1 на [2][2].
    // В радиусе 3×3 без АЛИБИ остаются: Мария Климова c13 [1][2], Максим Лебедев c8 [1][3] и Маньяк София Романова c7 [1][1].
    // В руке улик Оперативника: ["c13", "c8", "c14"].
    const board = buildDeterministicBoard(
      [
        { id: "c1", row: 2, col: 2 },
        { id: "c7", row: 1, col: 1 },
        { id: "c13", row: 1, col: 2 },
        { id: "c8", row: 1, col: 3 },
        { id: "c14", row: 4, col: 4 },
      ],
      [
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3],
        [2, 1],
        [2, 3],
        [3, 1],
        [3, 2],
        [3, 3],
      ]
    );

    return makeBaseTutorialState({
      mode: "MANIAC_VS_OPERATIVE",
      board,
      currentTurn: "DETECTIVE",
      playerRole: "DETECTIVE",
      killerSecretId: "c7",
      detectiveSecretId: "c1",
      detectiveHand: ["c13", "c8", "c14"],
      victimList: ["c18", "c19", "c20", "c21"],
      evidenceDeck: ["c22", "c23"],
    });
  }

  if (module === "MANIAC") {
    // ДЕЛО №03: Маньяк Артур Блэк c4 на [2][1], жертва Елена Соколова c3 на [0][2].
    // После сдвига col-down-2 Елена оказывается на [1][2] (в 3×3 от c4 [2][1]).
    // В колоде резерва для escapeManiac: ["c7", "c18", "c19"] -> новая личность c7 (София Романова на [1][1]).
    const board = buildDeterministicBoard([
      { id: "c4", row: 2, col: 1 },
      { id: "c3", row: 0, col: 2 },
      { id: "c7", row: 1, col: 1 },
      { id: "c1", row: 4, col: 3 },
      { id: "c18", row: 3, col: 2 },
    ]);

    return makeBaseTutorialState({
      mode: "MANIAC_VS_OPERATIVE",
      board,
      currentTurn: "KILLER",
      playerRole: "KILLER",
      killerSecretId: "c4",
      detectiveSecretId: "c1",
      detectiveHand: ["c13", "c14", "c15"],
      victimList: ["c3", "c14", "c15", "c16"],
      evidenceDeck: ["c7", "c18", "c19"],
    });
  }

  // SPECIAL_MODES — Акт I: «Оцепление» (THIEF_HUNT)
  // Грабитель c4 на [2][2], соседка с монетой Анна Мороз c5 на [2][3],
  // маска в руке Грабителя София Романова c7 на [1][2],
  // Шеф полиции c1 на [4][0], стартовый патрульный Борис Песцов c16 на [4][1] (сосед Шефа),
  // будущий патрульный из колоды Максим Лебедев c8 на [1][3] (сосед Софии c7 [1][2]).
  const board = buildDeterministicBoard([
    { id: "c4", row: 2, col: 2 },
    { id: "c5", row: 2, col: 3 },
    { id: "c7", row: 1, col: 2 },
    { id: "c8", row: 1, col: 3 },
    { id: "c9", row: 3, col: 2 },
    { id: "c1", row: 4, col: 0 },
    { id: "c16", row: 4, col: 1 },
  ]);

  return makeBaseTutorialState({
    mode: "THIEF_HUNT",
    board,
    currentTurn: "KILLER",
    playerRole: "KILLER",
    killerSecretId: "c4",
    detectiveSecretId: "c1",
    killerHand: ["c7", "c9"],
    uniformedOfficers: ["c16"],
    // Смена маски расходует c20, патруль получает c8 рядом с новой личностью.
    evidenceDeck: ["c20", "c8", "c21"],
  });
};

export const getInitialBoard = (module: TutorialModule): Character[][] =>
  createTutorialGameState(module).board;
