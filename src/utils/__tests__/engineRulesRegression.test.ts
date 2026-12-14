import { describe, it, expect } from "vitest";
import {
  createInitialState,
  killCharacter,
  exonerateFromHand,
  accuseCharacter,
  escapeManiac,
  getAdjacentCharacters,
} from "../gameLogic";
import { gameReducer } from "../gameReducer";
import type { GameState } from "../../types/game";

function maniacState(): GameState {
  return createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
}

function withBoard(state: GameState, patch: (id: string) => object): GameState {
  return {
    ...state,
    board: state.board.map((row) => row.map((c) => ({ ...c, ...patch(c.id) }))),
  };
}

describe("Регрессии движка: колода и личность Оперативника", () => {
  it("убийство удаляет карту из evidenceDeck", () => {
    const s = maniacState();
    const target = getAdjacentCharacters(s.board, s.killerSecretId).find(
      (c) => c.id !== s.detectiveSecretId,
    )!;
    const deck = [target.id, ...s.evidenceDeck.filter((id) => id !== target.id)];
    const next = killCharacter({ ...s, evidenceDeck: deck }, target.id);
    expect(next.evidenceDeck).not.toContain(target.id);
  });

  it("при гибели личности Оперативника мёртвая/оправданная карта не подставляется", () => {
    const s = maniacState();
    const [dead, exon, good] = s.evidenceDeck.filter(
      (id) => id !== s.killerSecretId && id !== s.detectiveSecretId,
    );
    const base = withBoard(s, (id) =>
      id === dead ? { isAlive: false } : id === exon ? { isExonerated: true } : {},
    );
    const adj = getAdjacentCharacters(base.board, base.killerSecretId).find(
      (c) => c.id === base.detectiveSecretId,
    );
    // Помещаем Оперативника рядом с Маньяком, если он не там.
    const state: GameState = {
      ...base,
      detectiveHand: [dead, exon, good],
      evidenceDeck: [],
    };
    const killerAdj = getAdjacentCharacters(state.board, state.killerSecretId)[0];
    const forced = { ...state, detectiveSecretId: killerAdj.id };
    void adj;
    const next = killCharacter(forced, killerAdj.id);
    expect(next.detectiveSecretId).not.toBe(dead);
    expect(next.detectiveSecretId).not.toBe(exon);
    if (killerAdj.id !== good) expect(next.detectiveSecretId).toBe(good);
  });

  it("без валидных карт гибель личности Оперативника даёт победу Маньяку", () => {
    const s = maniacState();
    const killerAdj = getAdjacentCharacters(s.board, s.killerSecretId)[0];
    const exon = s.evidenceDeck.find(
      (id) => id !== s.killerSecretId && id !== killerAdj.id,
    )!;
    const base = withBoard(s, (id) => (id === exon ? { isExonerated: true } : {}));
    const next = killCharacter(
      { ...base, detectiveSecretId: killerAdj.id, detectiveHand: [exon], evidenceDeck: [] },
      killerAdj.id,
    );
    expect(next.winner).toBe("KILLER");
  });

  it("exonerateFromHand не берёт в руку мёртвую/оправданную карту и чистит колоду", () => {
    const s = maniacState();
    const pool = s.board
      .flat()
      .map((c) => c.id)
      .filter((id) => id !== s.killerSecretId && id !== s.detectiveSecretId);
    const [handCard, deadCard, exonCard, goodCard] = pool;
    const base = withBoard(s, (id) =>
      id === deadCard ? { isAlive: false } : id === exonCard ? { isExonerated: true } : {},
    );
    const next = exonerateFromHand(
      { ...base, detectiveHand: [handCard], evidenceDeck: [deadCard, exonCard, goodCard] },
      handCard,
    );
    expect(next.detectiveHand).toEqual([goodCard]);
    expect(next.evidenceDeck).not.toContain(handCard);
  });

  it("accuseCharacter снимает оправданного с evidenceDeck", () => {
    const s = maniacState();
    const target = getAdjacentCharacters(s.board, s.detectiveSecretId).find(
      (c) => c.id !== s.killerSecretId && c.id !== s.detectiveSecretId,
    );
    if (!target) return;
    const next = accuseCharacter(
      { ...s, evidenceDeck: [target.id, ...s.evidenceDeck.filter((i) => i !== target.id)] },
      target.id,
    );
    expect(next.evidenceDeck).not.toContain(target.id);
  });
});

describe("Регрессии движка: изоляция режимов и самообвинение", () => {
  it("самообвинение отклоняется", () => {
    const s = maniacState();
    expect(accuseCharacter(s, s.detectiveSecretId)).toBe(s);
  });

  it("редьюсер в SECRET_SERVICE игнорирует ACCUSE/DISGUISE/EXONERATE/ARREST/ESCAPE_MANIAC", () => {
    const s = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE");
    const target = s.killerSecretId;
    for (const type of ["ACCUSE", "ARREST", "DISGUISE", "EXONERATE", "ESCAPE_MANIAC", "ROB_NEIGHBOR"]) {
      const next = gameReducer(s, { type, payload: { targetId: target } } as any);
      expect(next.winner, type).toBeFalsy();
      expect(next, type).toBe(s);
    }
  });
});

describe("Регрессии движка: Маньяк и Конспирация", () => {
  it("3 убийства, одна не по очереди, не дают победы Маньяку", () => {
    let s = maniacState();
    const neighbors = getAdjacentCharacters(s.board, s.killerSecretId)
      .filter((c) => c.id !== s.detectiveSecretId)
      .slice(0, 3);
    if (neighbors.length < 3) return;
    // Убиваем цели в порядке, обратном списку смертников: победа по пустому списку невозможна без 4 killCount.
    s = { ...s, victimList: neighbors.map((c) => c.id), killCount: 0 };
    for (const n of [...neighbors].reverse()) {
      s = killCharacter({ ...s, currentTurn: "KILLER" }, n.id);
    }
    expect(s.killCount).toBeLessThan(4);
    expect(s.winner).toBeNull();
  });

  it("Конспирация берёт новой жертвой только живую неоправданную цель вне victimList", () => {
    const s = maniacState();
    const pool = s.evidenceDeck.filter(
      (id) => id !== s.killerSecretId && id !== s.detectiveSecretId,
    );
    const [mask, deadId, exonId, listedId, goodId] = pool;
    const base = withBoard(s, (id) =>
      id === deadId ? { isAlive: false } : id === exonId ? { isExonerated: true } : {},
    );
    const next = escapeManiac({
      ...base,
      evidenceDeck: [mask, deadId, exonId, listedId, goodId],
      victimList: [listedId],
    });
    expect(next.killerSecretId).toBe(mask);
    expect(next.victimList).toEqual([listedId, goodId]);
  });
});

describe("Регрессии движка: сброс lastShift (Anti-Undo)", () => {
  const shift = { type: "ROW" as const, index: 1, direction: "FORWARD" as const };

  it("SHIFT_BOARD устанавливает lastShift, следующий не-сдвиг сбрасывает", () => {
    const s = maniacState();
    const shifted = gameReducer(s, {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 1, direction: "FORWARD" },
    } as any);
    expect(shifted.lastShift).toEqual(shift);
    const ended = gameReducer(shifted, { type: "END_TURN" } as any);
    expect(ended.lastShift).toBeNull();
    const timedOut = gameReducer(shifted, { type: "TURN_TIMEOUT" } as any);
    expect(timedOut.lastShift).toBeNull();
  });

  it("не-сдвиговое игровое действие (KILL_CHARACTER) сбрасывает lastShift", () => {
    const s = { ...maniacState(), lastShift: shift };
    const target = getAdjacentCharacters(s.board, s.killerSecretId).find(
      (c) => c.id !== s.detectiveSecretId,
    )!;
    const next = gameReducer(s, { type: "KILL_CHARACTER", payload: { targetId: target.id } } as any);
    expect(next.lastShift).toBeNull();
  });
});
