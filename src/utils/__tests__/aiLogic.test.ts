import { describe, it, expect } from 'vitest';
import { getThiefCandidates } from '../aiLogic/thief';
import { getSecretServiceEnemyCandidates } from '../aiLogic/secretService';
import { createInitialState, accuseCharacter } from '../gameLogic';
import { DUEL_CHARACTERS } from '../../constants/duelCharacters';
import { DUEL_QUESTIONS } from '../../constants/duelQuestions';
import {
  getKillerAIMove,
  getDetectiveAIMove,
  getThiefAIMove,
  getPoliceAIMove,
  calculateNextAIMove,
} from '../aiLogic';

describe('Интеллект игрового бота (aiLogic)', () => {
  it("полиция не повторяет ложную проверку и пропускает оправданных", () => {
    const state = createInitialState("THIEF_HUNT", "AI", "KILLER");
    const [police, innocent, thief, cleared] = state.board.flat();
    const checked = accuseCharacter({ ...state, detectiveSecretId: police.id, killerSecretId: thief.id,
      uniformedOfficers: [] }, innocent.id);
    const candidates = getThiefCandidates({ ...checked, board: checked.board.map(row =>
      row.map(c => c.id === cleared.id ? { ...c, isExonerated: true } : c)) });
    expect(candidates.has(innocent.id)).toBe(false);
    expect(candidates.has(cleared.id)).toBe(false);
    expect(candidates.has(thief.id)).toBe(true);
  });

  it("после разоблачения агент учитывает только новые промахи", () => {
    const state = createInitialState("SECRET_SERVICE", "AI");
    const [self, old, recent] = state.board.flat();
    const miss = (name: string) => "Промах: Агент объявил подозрение на " + name + ".";
    state.log = [miss(old.name), "Разоблачение! Агент принял новую тайную личность.", miss(recent.name)];
    const candidates = getSecretServiceEnemyCandidates(state, state.spies![0].id, self.id);
    expect(candidates.has(old.id)).toBe(true);
    expect(candidates.has(recent.id)).toBe(false);
  });

  const duelHistoryFor = (id: string) => {
    const character = DUEL_CHARACTERS.find((c) => c.id === id)!;
    return DUEL_QUESTIONS.map((question) => ({
      id: question.id,
      questionId: question.id,
      questionText: question.text,
      askerRole: 'DETECTIVE' as const,
      answer: question.check(character.attributes),
      timestamp: 0,
    }));
  };

  it('в дуэли не обвиняет себя и передаёт ход, когда вопросы исчерпаны', () => {
    const state = createInitialState('LINE_UP', 'AI', 'KILLER');
    state.currentTurn = 'DETECTIVE';
    state.duelHistory = duelHistoryFor(state.detectiveSecretId);
    state.accusedTargets = {
      DETECTIVE: DUEL_CHARACTERS.filter((c) => c.id !== state.detectiveSecretId).map((c) => c.id),
      KILLER: [],
    };
    state.maxAccusations = DUEL_CHARACTERS.length;
    const next = calculateNextAIMove(state);
    expect(next.currentTurn).toBe('KILLER');
    expect(next.accusedTargets).toEqual(state.accusedTargets);
    expect(next.duelHistory).toEqual(state.duelHistory);
    expect(next.winner).toBeNull();
  });

  it('использует общий протокол обвинения и соблюдает лимит попыток', () => {
    const state = createInitialState('LINE_UP', 'AI', 'KILLER');
    state.currentTurn = 'DETECTIVE';
    state.duelHistory = duelHistoryFor(state.killerSecretId);
    state.accusedTargets = {
      DETECTIVE: DUEL_CHARACTERS.filter((c) => c.id !== state.killerSecretId).map((c) => c.id),
      KILLER: [],
    };
    state.maxAccusations = state.accusedTargets.DETECTIVE.length;
    expect(calculateNextAIMove(state).currentTurn).toBe('KILLER');
    const next = calculateNextAIMove({ ...state, maxAccusations: state.maxAccusations + 1 });
    expect(next.winReason).toBe('ACCUSATION');
    expect(next.duelAccusations?.at(-1)).toMatchObject({ targetId: state.killerSecretId, isHit: true });
  });

  it('арестовывает по диагонали от патрульного при пустой колоде', () => {
    const state = createInitialState('THIEF_HUNT', 'AI', 'KILLER');
    state.currentTurn = 'DETECTIVE';
    state.detectiveSecretId = state.board[4][4].id;
    state.uniformedOfficers = [state.board[0][0].id];
    state.killerSecretId = state.board[1][1].id;
    state.evidenceDeck = [];
    state.trophiesKiller = 7;
    state.board = state.board.map((row) => row.map((c) => ({
      ...c, isExonerated: c.id !== state.killerSecretId,
    })));
    expect(calculateNextAIMove(state).winner).toBe('DETECTIVE');
  });

  it('при угрозе диагонального ареста выбирает доступную маску вне зоны патруля', () => {
    const state = createInitialState('THIEF_HUNT', 'AI', 'DETECTIVE');
    state.currentTurn = 'KILLER';
    state.detectiveSecretId = state.board[4][4].id;
    state.uniformedOfficers = [state.board[0][0].id];
    state.killerSecretId = state.board[1][1].id;
    const safeMask = state.board[0][4].id;
    state.killerHand = [state.board[0][1].id, safeMask];
    state.evidenceDeck = [state.board[2][2].id];
    state.board = state.board.map((row) => row.map((c) => ({ ...c, isRobbed: true })));
    const next = calculateNextAIMove(state);
    expect(next.killerSecretId).toBe(safeMask);
    expect(next.evidenceDeck).toEqual([]);
    expect(next.currentTurn).toBe('DETECTIVE');
  });

  it('при пустой колоде и отсутствии целей или сдвигов передаёт ход', () => {
    const state = createInitialState('THIEF_HUNT', 'AI', 'KILLER');
    state.currentTurn = 'DETECTIVE';
    state.board = [];
    state.evidenceDeck = [];
    const next = calculateNextAIMove(state);
    expect(next.currentTurn).toBe('KILLER');
    expect(next.winner).toBeNull();
  });

  it('Бот-убийца обязан сменить ход на Сыщика после своего действия', () => {
    const state = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    state.currentTurn = 'KILLER';

    const nextState = getKillerAIMove(state);

    expect(nextState.currentTurn).toBe('DETECTIVE');
    expect(nextState.log.length).toBeGreaterThan(state.log.length);
  });

  it('Бот-маньяк не атакует цели вне списка смертников', () => {
    const state = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
    state.currentTurn = 'KILLER';

    const nextState = getKillerAIMove(state);

    expect(nextState.currentTurn).toBe('DETECTIVE');
    if (nextState.killCount > state.killCount) {
      const dead = nextState.board.flat().filter(c => !c.isAlive);
      const lastKilled = dead[dead.length - 1];
      const wasValidTarget = state.victimList.includes(lastKilled.id) || lastKilled.id === state.detectiveSecretId;
      expect(wasValidTarget).toBe(true);
    }
  });

  it('Бот-детектив с пустой рукой алиби делает сдвиг или обвинение без падений', () => {
    const state = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'KILLER');
    state.currentTurn = 'DETECTIVE';
    state.detectiveHand = [];

    const nextState = getDetectiveAIMove(state);

    expect(nextState.currentTurn).toBe('KILLER');
  });

  it('Бот-вор и бот-полиция передают ход корректно', () => {
    const state = createInitialState('THIEF_HUNT', 'AI', 'DETECTIVE');
    const thiefMove = getThiefAIMove(state);
    expect(thiefMove.currentTurn).toBe('DETECTIVE');

    const policeMove = getPoliceAIMove(thiefMove);
    expect(policeMove.currentTurn).toBe('KILLER');
  });

  describe('Единая точка входа calculateNextAIMove', () => {
    it('1. Корректно совершает ход в MANIAC_VS_OPERATIVE (Маньяк)', () => {
      const state = createInitialState('MANIAC_VS_OPERATIVE', 'AI', 'DETECTIVE');
      state.currentTurn = 'KILLER';

      const next = calculateNextAIMove(state);
      expect(next.currentTurn).toBe('DETECTIVE');
      expect(next.log.length).toBeGreaterThan(state.log.length);
    });

    it('2. Корректно совершает ход в THIEF_HUNT (Грабитель)', () => {
      const state = createInitialState('THIEF_HUNT', 'AI', 'DETECTIVE');
      state.currentTurn = 'KILLER';

      const next = calculateNextAIMove(state);
      expect(next.currentTurn).toBe('DETECTIVE');
      expect(next.log.length).toBeGreaterThan(state.log.length);
    });

    it('3. Корректно совершает ход в SECRET_SERVICE (Шпион-бот)', () => {
      const state = createInitialState('SECRET_SERVICE', 'AI', 'KILLER');
      state.activeSpyIndex = 1; // Бот
      if (state.spies?.[1]) {
        state.spies[1].isAI = true;
      }

      const next = calculateNextAIMove(state);
      expect(next.activeSpyIndex).not.toBe(1);
      expect(next.log.length).toBeGreaterThan(state.log.length);
    });

    it('4. Корректно совершает ход в LINE_UP (Следователь / Подозреваемый)', () => {
      const state = createInitialState('LINE_UP', 'AI', 'KILLER');
      // В LINE_UP первым ходит Следователь (DETECTIVE)
      state.currentTurn = 'DETECTIVE';

      const next = calculateNextAIMove(state);
      expect(next.currentTurn).toBe('KILLER');
      expect(next.log.length).toBeGreaterThan(state.log.length);
    });
  });
});

it.each(["LINE_UP", "SECRET_SERVICE"] as const)("ИИ завершает ход %s ровно один раз", mode => {
  // Only the two assigned spies may occupy cards. A random third spy can take the reserve.
  const state = createInitialState(mode, "AI", "DETECTIVE", 2);
  if (mode === "SECRET_SERVICE") {
    state.activeSpyIndex = 1;
    const [target, actor] = state.board.flat();
    state.spies![0].secretId = target.id;
    state.spies![1].secretId = actor.id;
    for (const card of state.board.flat()) card.isAlive = [target, actor].includes(card);
    // Резерв вне досягаемости бота.
    state.board[2][2].isAlive = true;
    state.evidenceDeck = [state.board[2][2].id];
  }
  state.turnCount = 7;
  state.lastShift = { type: "ROW", index: 0, direction: "FORWARD" };
  const next = calculateNextAIMove(state);
  expect(next.turnCount).toBe(8);
  expect(next.lastShift).toBeNull();
  if (mode === "SECRET_SERVICE") expect(next.spies![0].secretId).toBe(state.evidenceDeck[0]);
});
