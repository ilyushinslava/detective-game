import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { CharacterCard } from "../components/CharacterCard";
import { MatchStatusBanner } from "../components/MatchStatusBanner";
import { ColShiftBar, RowShiftBar } from "../components/board/BoardShiftControls";
import { GameTopHeader } from "../components/game/GameTopHeader";
import { ActionButtonsBar } from "../components/ui/ActionButtonsBar";
import { Button } from "../components/ui/Button";
import { Icons } from "../components/ui/Icons";
import { ALL_CHARACTERS } from "../constants/characters";
import { useBoardVisuals } from "../hooks/useBoardVisuals";
import type { Role } from "../types/game";
import { createInitialState } from "../utils/gameLogic";
import "../index.css";

const ignore = () => {};
const match = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="neo-card min-w-0 rounded-neo-panel p-4 sm:p-5 space-y-4">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function TurnSample({ role }: { role: Role }) {
  const gameState = { ...match, currentTurn: role };
  const { pillClasses, dotClasses } = useBoardVisuals({
    gameState,
    selectedInspectorChoiceId: null,
    showKillerRole: false,
    showDetectiveRole: false,
    showSpyP1Role: false,
    showSpyP2Role: false,
    isAIThinking: false,
  });
  return (
    <div className="min-w-0 [&>header]:rounded-xl [&>header>div:first-child]:hidden [&>header>div:last-child]:hidden">
      <GameTopHeader
        gameState={gameState}
        isHumanTurn={role === "DETECTIVE"}
        currentRoleName={role === "DETECTIVE" ? "Оперативник" : "Маньяк"}
        pillClasses={pillClasses}
        dotClasses={dotClasses}
        secondsElapsed={0}
        formatTimer={() => "00:00"}
        unreadLogCount={0}
        setIsLogOpen={ignore}
        setUnreadLogCount={ignore}
        setIsMenuOpen={ignore}
        onReset={ignore}
      />
    </div>
  );
}

function BannerSamples() {
  return (
    <div className="grid gap-3">
      <TurnSample role="DETECTIVE" />
      <TurnSample role="KILLER" />
      <div className="relative min-h-14 transform-gpu">
        <MatchStatusBanner isTurnTimerPaused isDualDisconnectPaused={false} turnTimerRemainingMs={24000} />
      </div>
      <div className="relative min-h-16 transform-gpu">
        <MatchStatusBanner isTurnTimerPaused={false} isDualDisconnectPaused dualDisconnectGraceMs={60000} />
      </div>
      <div className="relative min-h-20 transform-gpu">
        <MatchStatusBanner
          isTurnTimerPaused={false}
          isDualDisconnectPaused={false}
          rejectMessage="Цель вне радиуса 3×3. Выберите персонажа рядом с вашей тайной личностью."
        />
      </div>
    </div>
  );
}

function ShiftSamples() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    const timeout = window.setTimeout(() => setActive(null), 250);
    return () => window.clearTimeout(timeout);
  }, [active]);

  return (
    <div className="space-y-3">
      <ColShiftBar
        direction="up"
        numCols={4}
        activeButtonId={active ?? "col-up-1"}
        blockedShift={{ type: "COL", index: 2 }}
        lastShift={{ type: "COL", index: 3, direction: "FORWARD" }}
        onArrowClick={setActive}
        onShiftCol={ignore}
      />
      <p className="text-xs text-zinc-300">Обычная · импульс нажатия · патруль · запрет обратного хода</p>
      <div className="flex h-12 items-stretch gap-3">
        <RowShiftBar
          direction="left"
          numRows={1}
          activeButtonId={active}
          lastShift={null}
          onArrowClick={setActive}
          onShiftRow={ignore}
        />
        <RowShiftBar
          direction="right"
          numRows={1}
          activeButtonId={active}
          lastShift={null}
          onArrowClick={setActive}
          onShiftRow={ignore}
        />
      </div>
    </div>
  );
}

function CardSamples() {
  const [selected, setSelected] = useState("c2");
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {ALL_CHARACTERS.slice(0, 3).map((person, index) => (
        <figure key={person.id} className="min-w-0">
          <div className="relative aspect-square">
            <CharacterCard
              mode={match.mode}
              character={{ ...person, isAlive: true, isExonerated: false }}
              isSelected={person.id === selected}
              isTargetVictim={index === 2}
              myRoleColor="blue"
              onClick={() => setSelected(person.id)}
            />
          </div>
          <figcaption className="mt-2 text-center text-xs text-zinc-300">
            {index === 2 ? "Цель" : person.id === selected ? "Выбрана" : "Обычная"}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function Reference() {
  const [section, setSection] = useState("Карточки");
  return (
    <main className="h-[100dvh] overflow-y-auto custom-scrollbar bg-background-main text-zinc-100 font-sans">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Эталон Neo-Noir</h1>
        <p className="mt-2 text-sm text-zinc-300">Компоненты игры «Под подозрением» для визуального согласования.</p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <Section title="Кнопки">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary">Продолжить</Button>
                <Button variant="secondary">Правила</Button>
                <Button variant="ghost">Отмена</Button>
                <Button variant="danger">Выйти</Button>
                <Button variant="secondary" className="w-12 px-0" aria-label="Настройки">
                  <Icons.Settings />
                </Button>
                <Button variant="primary" disabled>Недоступно</Button>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Разделы">
                {["Карточки", "Протокол"].map((name) => (
                  <Button key={name} variant={section === name ? "primary" : "secondary"}
                    aria-pressed={section === name} onClick={() => setSection(name)}>{name}</Button>
                ))}
              </div>
              <ActionButtonsBar actions={[
                { id: "ACCUSE", label: "Задержание", onClick: ignore },
                { id: "KILL_CHARACTER", label: "Ликвидация", onClick: ignore },
              ]} />
            </Section>
            <Section title="Карточки персонажей"><CardSamples /></Section>
          </div>
          <div className="min-w-0 space-y-4">
            <Section title="Ход, состояние матча и отказ"><BannerSamples /></Section>
            <Section title="Стрелки манёвра"><ShiftSamples /></Section>
            <Section title="Типографика и палитра">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
                <span className="font-display text-xl font-bold">Хроника расследования</span>
                <span className="text-sm text-zinc-300">Основной текст</span>
                <span className="font-mono text-sm">00:24 · #05</span>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="flex items-center gap-2"><span className="h-5 w-5 rounded border border-border-strong bg-background-main" /> Фон</span>
                <span className="flex items-center gap-2"><span className="h-5 w-5 rounded bg-blue-600" /> Сапфир</span>
                <span className="flex items-center gap-2"><span className="h-5 w-5 rounded bg-rose-600" /> Рубин</span>
                <span className="flex items-center gap-2"><span className="h-5 w-5 rounded bg-emerald-400" /> Связь</span>
                <span className="flex items-center gap-2"><span className="h-5 w-5 rounded bg-amber-400" /> Монеты</span>
              </div>
            </Section>
          </div>
        </div>
      </div>
    </main>
  );
}

const root = document.querySelector("#root");
if (root) createRoot(root).render(<Reference />);
