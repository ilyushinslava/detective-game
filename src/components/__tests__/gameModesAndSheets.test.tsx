// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { GameScreen } from "../GameScreen";
import { GameSheets } from "../GameSheets";
import { DetectiveHand } from "../DetectiveHand";
import { ThiefHand } from "../ThiefHand";
import { BlindfoldCurtain } from "../ui/BlindfoldCurtain";
import { GameActionButtons } from "../game/GameActionDock";
import { createInitialState } from "../../utils/gameLogic";

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return {
    ...actual,
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  };
});

describe("Интеграционные тесты: Режимы игры, Досье и Боттом-шиты Neo-Noir", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const dummyChars = [
    { id: "c1", name: "Виктор Блэк", isAlive: true, isExonerated: false },
    { id: "c2", name: "Елена Вэнс", isAlive: true, isExonerated: false },
    { id: "c3", name: "Маркус Грей", isAlive: true, isExonerated: false },
    { id: "c4", name: "Анна Соколова", isAlive: true, isExonerated: false },
    { id: "c5", name: "Дмитрий Морозов", isAlive: true, isExonerated: false },
  ];

  describe("1. Досье Закона (MANIAC_VS_OPERATIVE)", () => {
    it("отображает карточки алиби на ходе Закона и НЕ показывает 'ЗАКРЫТО (ЧУЖОЙ ХОД)'", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      state.board = [dummyChars];
      state.detectiveHand = ["c1", "c2", "c3"];
      state.currentTurn = "DETECTIVE";

      const handleExonerate = vi.fn();
      const setIsHandSheetOpen = vi.fn();

      render(
        <GameSheets
          gameState={state}
          allChars={dummyChars}
          isHumanTurn={true}
          isDetectiveTurn={true}
          isKillerTurn={false}
          isHandSheetOpen={true}
          setIsHandSheetOpen={setIsHandSheetOpen}
          isLogOpen={false}
          setIsLogOpen={vi.fn()}
          handleExonerateFromHand={handleExonerate}
        />
      );

      // Заголовок шторки
      expect(screen.getAllByText(/Досье доказательств/i).length).toBeGreaterThan(0);

      // Статус закрытия должен отсутствовать
      expect(screen.queryByTestId("dossier-closed-badge")).toBeNull();
      expect(screen.queryByText(/Закрыто \(чужой ход\)/i)).toBeNull();

      // Все 3 карты подозреваемых должны отображаться с именами
      expect(screen.getByText("Виктор Блэк")).toBeDefined();
      expect(screen.getByText("Елена Вэнс")).toBeDefined();
      expect(screen.getByText("Маркус Грей")).toBeDefined();

      fireEvent.click(screen.getByTestId("dossier-card-c2"));
      expect(screen.getByTestId("hand-preview-bar").dataset.cardId).toBe("c2");
      fireEvent.click(screen.getByTestId("hand-preview-back"));
      const cardBtn = screen.getByTestId("dossier-card-c1");
      fireEvent.click(cardBtn);
      expect(screen.getByTestId("hand-preview-bar").dataset.cardId).toBe("c1");
      expect(handleExonerate).not.toHaveBeenCalled();
      expect(setIsHandSheetOpen).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId("hand-preview-confirm"));

      expect(handleExonerate).toHaveBeenCalledWith("c1");
      expect(setIsHandSheetOpen).toHaveBeenCalledWith(false);
    });

    it("показывает статус 'ЗАКРЫТО (ЧУЖОЙ ХОД)' и скрывает карты на ходе Маньяка", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      state.detectiveHand = ["c1", "c2"];
      state.currentTurn = "KILLER";

      render(
        <DetectiveHand
          handIds={["c1", "c2"]}
          allCharacters={dummyChars}
          isDetectiveTurn={false}
          onExonerateFromHand={vi.fn()}
        />
      );

      expect(screen.getByTestId("dossier-closed-badge")).toBeDefined();
      expect(screen.getByText(/Закрыто \(чужой ход\)/i)).toBeDefined();
      expect(screen.queryByTestId("dossier-card-c1")).toBeNull();
    });

    it("рендерит карточки-зацепки с корешком #XX, двойной рамкой и диагональной лентой АЛИБИ при активном алиби", () => {
      const charsWithAlibi = [
        { id: "c1", name: "Виктор Блэк", isAlive: true, isExonerated: false },
        { id: "c4", name: "Анна Соколова", isAlive: true, isExonerated: true },
      ];

      render(
        <DetectiveHand
          handIds={["c1", "c4"]}
          allCharacters={charsWithAlibi}
          isDetectiveTurn={true}
          onExonerateFromHand={vi.fn()}
        />
      );

      const card1 = screen.getByTestId("dossier-card-c1");
      const card4 = screen.getByTestId("dossier-card-c4");
      expect(card1.className).toContain("neo-clue-slip");
      expect(card1.textContent).toContain("#01");
      expect(card1.innerHTML).not.toContain("truncate");
      expect(screen.queryByTestId("dossier-alibi-stamp-c1")).toBeNull();

      const stamp4 = screen.getByTestId("dossier-alibi-stamp-c4");
      expect(stamp4.querySelector(".neo-stamp-band--alibi")).not.toBeNull();
      expect(stamp4.textContent).toContain("АЛИБИ");
      expect(card4.getAttribute("data-alibi-stamped")).toBe("true");
    });
  });

  describe("2. Маски вора (THIEF_HUNT)", () => {
    it("отображает маски вора на ходе Грабителя, позволяет сменить маску", () => {
      const state = createInitialState("THIEF_HUNT", "PVP", "KILLER");
      state.board = [dummyChars];
      state.killerHand = ["c2", "c3"];
      state.currentTurn = "KILLER";

      const handleFastDisguise = vi.fn();
      const setIsHandSheetOpen = vi.fn();

      render(
        <GameSheets
          gameState={state}
          allChars={dummyChars}
          isHumanTurn={true}
          isDetectiveTurn={false}
          isKillerTurn={true}
          isHandSheetOpen={true}
          setIsHandSheetOpen={setIsHandSheetOpen}
          isLogOpen={false}
          setIsLogOpen={vi.fn()}
          handleFastDisguise={handleFastDisguise}
        />
      );

      expect(screen.getAllByText(/Маски вора/i).length).toBeGreaterThan(0);
      expect(screen.queryByTestId("thief-closed-badge")).toBeNull();

      expect(screen.getByTestId("thief-mask-card-c2")).toBeDefined();
      expect(screen.getByTestId("thief-mask-card-c3")).toBeDefined();

      fireEvent.click(screen.getByTestId("thief-mask-card-c2"));
      expect(handleFastDisguise).not.toHaveBeenCalled();
      expect(setIsHandSheetOpen).not.toHaveBeenCalled();
      expect(screen.getByTestId("hand-preview-bar").dataset.cardId).toBe("c2");
      fireEvent.click(screen.getByTestId("hand-preview-confirm"));
      expect(handleFastDisguise).toHaveBeenCalledWith("c2");
      expect(setIsHandSheetOpen).toHaveBeenCalledWith(false);
    });

    it("показывает 'ЗАКРЫТО (ЧУЖОЙ ХОД)' для масок вора на ходе Полиции", () => {
      render(
        <ThiefHand
          handIds={["c2", "c3"]}
          isThiefTurn={false}
          onFastDisguise={vi.fn()}
        />
      );

      expect(screen.getByTestId("thief-closed-badge")).toBeDefined();
      expect(screen.queryByTestId("thief-mask-card-c2")).toBeNull();
    });
  });

  describe("3. Шторка тайны личности Pass & Play (BlindfoldCurtain)", () => {
    it("активируется при isOpen или isActive и снимается по тапу", () => {
      const onDismiss = vi.fn();

      const { rerender } = render(
        <BlindfoldCurtain
          isOpen={true}
          nextPlayerName="ОПЕРАТИВНИК"
          onDismiss={onDismiss}
        />
      );

      expect(screen.getByText("ОПЕРАТИВНИК")).toBeDefined();
      expect(screen.getByText(/Передайте экран/i)).toBeDefined();

      const confirmBtn = screen.getByText(/Принять ход/i);
      fireEvent.click(confirmBtn);
      expect(onDismiss).toHaveBeenCalled();

      // Также поддерживается проп isActive
      rerender(
        <BlindfoldCurtain
          isActive={true}
          nextPlayerName="МАНЬЯК"
          onDismiss={onDismiss}
        />
      );
      expect(screen.getByText("МАНЬЯК")).toBeDefined();
    });
  });

  describe("4. Доступность действий в 3 режимах в GameActionDock", () => {
    it("MANIAC_VS_OPERATIVE: отображает кнопку 'Досье' для Закона", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      state.detectiveHand = ["c1", "c2", "c3"];
      const setIsHandSheetOpen = vi.fn();

      render(
        <GameActionButtons
          gameState={state}
          targetActions={[
            { id: "accuse_basic", label: "Задержание", onClick: vi.fn(), className: "" }
          ]}
          isCleanupAvailable={false}
          isDetectiveView={true}
          selectedCharacter={null}
          setIsHandSheetOpen={setIsHandSheetOpen}
        />
      );

      const dossierBtn = screen.getByRole("button", { name: /Досье \(3\)/i });
      expect(dossierBtn).toBeDefined();

      fireEvent.click(dossierBtn);
      expect(setIsHandSheetOpen).toHaveBeenCalledWith(true);
    });

    it("THIEF_HUNT: отображает действия вора (Кража, Конспирация) без Досье", () => {
      const state = createInitialState("THIEF_HUNT", "PVP", "KILLER");
      render(
        <GameActionButtons
          gameState={state}
          targetActions={[
            { id: "rob_basic", label: "Кража", onClick: vi.fn(), className: "" },
            { id: "disguise_thief", label: "Конспирация", onClick: vi.fn(), className: "" },
          ]}
          isCleanupAvailable={false}
          isDetectiveView={false}
          selectedCharacter={null}
          setIsHandSheetOpen={vi.fn()}
        />
      );

      expect(screen.getByRole("button", { name: /Кража/i })).toBeDefined();
      expect(screen.getByRole("button", { name: /Конспирация/i })).toBeDefined();
      expect(screen.queryByRole("button", { name: /Досье/i })).toBeNull();
    });

    it("SECRET_SERVICE: отображает действия шпиона (Разоблачение, Опрос) и Зачистку", () => {
      const state = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE");
      render(
        <GameActionButtons
          gameState={state}
          targetActions={[
            { id: "capture_spy", label: "Разоблачение", onClick: vi.fn(), className: "" },
            { id: "interrogate_spy", label: "Опрос свидетелей", onClick: vi.fn(), className: "" },
          ]}
          cleanupAction={{ onClick: vi.fn() }}
          isCleanupAvailable={true}
          isDetectiveView={true}
          selectedCharacter={null}
          setIsHandSheetOpen={vi.fn()}
        />
      );

      expect(screen.getByRole("button", { name: /Разоблачение/i })).toBeDefined();
      expect(screen.getByRole("button", { name: /Опрос свидетелей/i })).toBeDefined();
      expect(screen.getByRole("button", { name: /Зачистка/i })).toBeDefined();
    });
  });

  describe("5. Читаемость журнала событий (GameSheets + ChronicleEntryRow)", () => {
    it("выделяет номер раунда/хода, тип события (опрос, алиби, устранение, сдвиг) и имя персонажа", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      state.log = [
        "Раунд 2: Ликвидация: персонаж Виктор Блэк устранен.",
        "Проверка алиби: с подозреваемого Елена Вэнс сняты обвинения.",
        "Опрос свидетелей: Маньяк находится рядом.",
        "Сдвиг ряда 3 вправо.",
      ];

      render(
        <GameSheets
          gameState={state}
          allChars={dummyChars}
          isHumanTurn={true}
          isDetectiveTurn={true}
          isKillerTurn={false}
          isHandSheetOpen={false}
          setIsHandSheetOpen={vi.fn()}
          isLogOpen={true}
          setIsLogOpen={vi.fn()}
        />
      );

      expect(screen.getByText("Раунд 2")).toBeDefined();
      expect(screen.getByText("УСТРАНЕНИЕ")).toBeDefined();
      expect(screen.getByText("АЛИБИ")).toBeDefined();
      expect(screen.getByText("ОПРОС")).toBeDefined();
      expect(screen.getByText("СДВИГ")).toBeDefined();

      const strongNames = Array.from(document.querySelectorAll("strong")).map((el) => el.textContent);
      expect(strongNames).toContain("Виктор Блэк");
      expect(strongNames).toContain("Елена Вэнс");
    });
  });

  describe("6. Сквозной сценарий через реальный GameScreen (шторка → предпросмотр → 2-й тап на карте поля)", () => {
    it("Досье (MANIAC_VS_OPERATIVE): открытие шторки → 1-й тап предпросмотр → 2-й тап по карте на поле → ровно 1 вызов handleExonerateFromHand", () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
      const targetChar = state.board[1][2];
      const otherChar = state.board[0][1];
      state.currentTurn = "DETECTIVE";
      state.detectiveHand = [targetChar.id, otherChar.id];

      const handleExonerateFromHand = vi.fn();

      function DossierGameScreenHarness() {
        const [isHandSheetOpen, setIsHandSheetOpen] = React.useState(false);
        const [selectedId, setSelectedId] = React.useState<string | null>(null);
        const logRef = React.useRef<HTMLDivElement>(null);

        return (
          <GameScreen
            gameState={state}
            isHumanTurn={true}
            currentRoleName="Оперативник"
            actionPanelRoleName="Оперативник"
            pillClasses=""
            dotClasses=""
            secondsElapsed={15}
            formatTimer={() => "00:15"}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            killerAdjacentIds={[]}
            detectiveAdjacentIds={[]}
            activeAgentAdjacentIds={[]}
            showKillerRole={false}
            setShowKillerRole={vi.fn()}
            showDetectiveRole={false}
            setShowDetectiveRole={vi.fn()}
            showSpyP1Role={false}
            setShowSpyP1Role={vi.fn()}
            showSpyP2Role={false}
            setShowSpyP2Role={vi.fn()}
            role1Name="Маньяк"
            role2Name="Оперативник"
            killerNameText="••••••••"
            detectiveNameText="••••••••"
            canPeekKiller={false}
            canPeekDetective={true}
            isPVP={true}
            myRoleColor="blue"
            myCharacterId={state.detectiveSecretId}
            effectiveRadarTargetId={null}
            effectiveRadarCellIds={[]}
            effectiveRadarColorClass={null}
            errorCardId={null}
            targetActions={[]}
            isCleanupAvailable={false}
            isDetectiveView={true}
            isDetectiveTurn={true}
            isKillerTurn={false}
            isHandSheetOpen={isHandSheetOpen}
            setIsHandSheetOpen={setIsHandSheetOpen}
            isLogOpen={false}
            setIsLogOpen={vi.fn()}
            unreadLogCount={0}
            setUnreadLogCount={vi.fn()}
            logContainerRef={logRef}
            handleReset={vi.fn()}
            handleShift={vi.fn()}
            handleExonerateFromHand={handleExonerateFromHand}
            setIsMenuOpen={vi.fn()}
          />
        );
      }

      const { container } = render(<DossierGameScreenHarness />);

      // 1. Открываем шторку Досье через кнопку GameScreen
      const dossierBtn = screen.getAllByRole("button", { name: /Досье \(2\)/i })[0];
      fireEvent.click(dossierBtn);
      expect(screen.getByTestId(`dossier-card-${targetChar.id}`)).toBeDefined();

      // 2. 1-й тап по карте в шторке переводит в режим предпросмотра без диспатча
      fireEvent.click(screen.getByTestId(`dossier-card-${targetChar.id}`));
      expect(screen.getByTestId("hand-preview-bar").dataset.cardId).toBe(targetChar.id);
      expect(handleExonerateFromHand).not.toHaveBeenCalled();

      // 3. 2-й тап по подсвеченной карте на реальном поле подтверждает действие ровно 1 раз
      const targetCell = container.querySelector<HTMLElement>('[data-board-cell="1,2"]')!;
      expect(targetCell.getAttribute("data-unreachable-cell")).toBeNull();
      fireEvent.click(within(targetCell).getByText(targetChar.name));

      expect(handleExonerateFromHand).toHaveBeenCalledTimes(1);
      expect(handleExonerateFromHand).toHaveBeenCalledWith(targetChar.id);
      expect(screen.queryByTestId("hand-preview-bar")).toBeNull();
      expect(screen.queryByTestId(`dossier-card-${targetChar.id}`)).toBeNull();
    });

    it("Маски вора (THIEF_HUNT): открытие шторки → 1-й тап предпросмотр → 2-й тап по карте на поле → ровно 1 вызов handleFastDisguise", () => {
      const state = createInitialState("THIEF_HUNT", "PVP", "KILLER");
      const targetChar = state.board[2][1];
      const otherChar = state.board[0][3];
      state.currentTurn = "KILLER";
      state.killerHand = [targetChar.id, otherChar.id];

      const handleFastDisguise = vi.fn();

      function MasksGameScreenHarness() {
        const [isHandSheetOpen, setIsHandSheetOpen] = React.useState(false);
        const [selectedId, setSelectedId] = React.useState<string | null>(null);
        const logRef = React.useRef<HTMLDivElement>(null);

        return (
          <GameScreen
            gameState={state}
            isHumanTurn={true}
            currentRoleName="Грабитель"
            actionPanelRoleName="Грабитель"
            pillClasses=""
            dotClasses=""
            secondsElapsed={15}
            formatTimer={() => "00:15"}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            killerAdjacentIds={[]}
            detectiveAdjacentIds={[]}
            activeAgentAdjacentIds={[]}
            showKillerRole={false}
            setShowKillerRole={vi.fn()}
            showDetectiveRole={false}
            setShowDetectiveRole={vi.fn()}
            showSpyP1Role={false}
            setShowSpyP1Role={vi.fn()}
            showSpyP2Role={false}
            setShowSpyP2Role={vi.fn()}
            role1Name="Грабитель"
            role2Name="Полиция"
            killerNameText="••••••••"
            detectiveNameText="••••••••"
            canPeekKiller={true}
            canPeekDetective={false}
            isPVP={true}
            myRoleColor="red"
            myCharacterId={state.killerSecretId}
            effectiveRadarTargetId={null}
            effectiveRadarCellIds={[]}
            effectiveRadarColorClass={null}
            errorCardId={null}
            targetActions={[
              {
                id: "disguise_thief",
                label: "Конспирация",
                onClick: () => setIsHandSheetOpen(true),
                className: "",
              },
            ]}
            isCleanupAvailable={false}
            isDetectiveView={false}
            isDetectiveTurn={false}
            isKillerTurn={true}
            isHandSheetOpen={isHandSheetOpen}
            setIsHandSheetOpen={setIsHandSheetOpen}
            isLogOpen={false}
            setIsLogOpen={vi.fn()}
            unreadLogCount={0}
            setUnreadLogCount={vi.fn()}
            logContainerRef={logRef}
            handleReset={vi.fn()}
            handleShift={vi.fn()}
            handleFastDisguise={handleFastDisguise}
            setIsMenuOpen={vi.fn()}
          />
        );
      }

      const { container } = render(<MasksGameScreenHarness />);

      // 1. Открываем шторку Масок через кнопку «Конспирация» в GameScreen
      const disguiseBtn = screen.getAllByRole("button", { name: /Конспирация/i })[0];
      fireEvent.click(disguiseBtn);
      expect(screen.getByTestId(`thief-mask-card-${targetChar.id}`)).toBeDefined();

      // 2. 1-й тап по маске переводит в режим предпросмотра без диспатча
      fireEvent.click(screen.getByTestId(`thief-mask-card-${targetChar.id}`));
      expect(screen.getByTestId("hand-preview-bar").dataset.cardId).toBe(targetChar.id);
      expect(handleFastDisguise).not.toHaveBeenCalled();

      // 3. 2-й тап по подсвеченной карте на реальном поле подтверждает смену маски ровно 1 раз
      const targetCell = container.querySelector<HTMLElement>('[data-board-cell="2,1"]')!;
      expect(targetCell.getAttribute("data-unreachable-cell")).toBeNull();
      fireEvent.click(within(targetCell).getByText(targetChar.name));

      expect(handleFastDisguise).toHaveBeenCalledTimes(1);
      expect(handleFastDisguise).toHaveBeenCalledWith(targetChar.id);
      expect(screen.queryByTestId("hand-preview-bar")).toBeNull();
      expect(screen.queryByTestId(`thief-mask-card-${targetChar.id}`)).toBeNull();
    });
  });
});
