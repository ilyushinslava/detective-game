// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { CharacterCard, areCharacterCardPropsEqual } from "../CharacterCard";
import { TvCell } from "../tv/TvCell";
import { characterHasCoin } from "../../constants/gameMeta";
import type { Character } from "../../types/game";

const mockCharacter: Character = {
  id: "c01",
  name: "Виктор Громов",
  gender: "M",
  occupation: "Инженер",
  isAlive: true,
  isExonerated: false,
  isRobbed: false,
};

describe("CharacterCard: Визуальные слои границы и элементов метаданных", () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    [{ isAlive: false }, "УБИТ", "ЖЕРТВА"],
    [{ isArrested: true }, "АРЕСТОВАН", "АРЕСТОВАН"],
    [{ isAlive: false, isArrested: true }, "АРЕСТОВАН", "АРЕСТОВАН"],
    [{ isAlive: false, unmaskedSpyIndex: 0 }, "РАСКРЫТ", "РАСКРЫТ"],
  ] as const)("на поле и ТВ итоговый статус %o вытесняет временные метки", (flags, local, tv) => {
    const char = { ...mockCharacter, ...flags, isExonerated: true, isRobbed: true, hasCoin: true };
    const props = { mode: "MANIAC_VS_OPERATIVE" as const, isTargetVictim: true, isUniformedOfficer: true };
    const { container, rerender } = render(<CharacterCard {...props} character={char}
      isSelected={false} onClick={vi.fn()} interrogationRole="target" isRadarCenter isMyCharacter />);
    expect(container.textContent).toContain(local);
    expect(container.textContent).not.toMatch(/Опрошен|Рядом|АЛИБИ|ВЫ/);
    expect(container.querySelector('[title="Ограблен"]')).toBeNull();
    rerender(<TvCell {...props} char={char} index={0} row={0} col={0} boardSize={5}
      isLineActive={false} inRadarArea inRadarCenter shiftTrail={null} />);
    expect(container.textContent).toContain(tv);
    expect(container.textContent).not.toContain("АЛИБИ");
  });

  it("ограбление исключает монету даже при устаревшем hasCoin", () => {
    expect(characterHasCoin({ ...mockCharacter, hasCoin: true, isRobbed: true }, "THIEF_HUNT")).toBe(false);
  });

  it("1. Если isSelected=true и neighborHighlightColor='border-rose-500', в className присутствуют И border-rose-500, И ring-white", () => {
    const { container } = render(
      <CharacterCard
        mode="SKHVATKA"
        character={mockCharacter}
        isSelected={true}
        neighborHighlightColor="border-rose-500"
        onClick={vi.fn()}
      />
    );

    const cardRoot = container.firstElementChild as HTMLElement;
    expect(cardRoot).toBeDefined();
    expect(cardRoot.className).toContain("border-rose-500");
    expect(cardRoot.className).toContain("ring-white");
    expect(cardRoot.className).not.toContain("border-white");
  });

  it("2. Если isSelected=true, но соседа нет (neighborHighlightColor=null), карточка содержит border-white", () => {
    const { container } = render(
      <CharacterCard
        mode="SKHVATKA"
        character={mockCharacter}
        isSelected={true}
        neighborHighlightColor={null}
        onClick={vi.fn()}
      />
    );

    const cardRoot = container.firstElementChild as HTMLElement;
    expect(cardRoot).toBeDefined();
    expect(cardRoot.className).toContain("border-white");
    expect(cardRoot.className).toContain("ring-white");
  });

  it("3. Номер карточки #id и бейдж 'ВЫ' не пропадают при наличии иконок статуса", () => {
    const robbedChar: Character = {
      ...mockCharacter,
      isRobbed: true,
    };

    const { getByText, getByTitle } = render(
      <CharacterCard
        mode="SKHVATKA"
        character={robbedChar}
        isSelected={false}
        isMyCharacter={true}
        isTargetVictim={true}
        isUniformedOfficer={true}
        isRadarCenter={true}
        isPVP={false}
        myRoleColor="blue"
        onClick={vi.fn()}
      />
    );

    expect(getByText("#01")).toBeDefined();
    expect(getByText("ВЫ")).toBeDefined();
    expect(getByTitle("Ограблен")).toBeDefined();
  });

  it("4. При isError=true карточка окрашивается в нео-нуарный красный бордер и ring-rose-500", () => {
    const { container } = render(
      <CharacterCard
        mode="SKHVATKA"
        character={mockCharacter}
        isSelected={false}
        isError={true}
        onClick={vi.fn()}
      />
    );

    const cardRoot = container.firstElementChild as HTMLElement;
    expect(cardRoot.className).toContain("border-rose-500");
    expect(cardRoot.className).toContain("ring-rose-500/70");
  });

  it("5. areCharacterCardPropsEqual возвращает false при изменении флага isError", () => {
    const baseProps = {
      mode: "SKHVATKA" as const,
      character: mockCharacter,
      isSelected: false,
      onClick: vi.fn(),
      isError: false,
    };

    expect(areCharacterCardPropsEqual(baseProps, { ...baseProps, isError: true })).toBe(false);
    expect(areCharacterCardPropsEqual(baseProps, { ...baseProps, isError: false })).toBe(true);
  });

  it("6. Гибрид А + Б: при isDead рендерится облегающая лента УБИТ, портрет сохранён в затемнённом виде, метка ПОДОЗРЕВАЕМЫЙ отсутствует", () => {
    const deadChar: Character = {
      ...mockCharacter,
      isAlive: false,
    };

    const { getByTestId, queryByText } = render(
      <CharacterCard
        mode="MANIAC_VS_OPERATIVE"
        character={deadChar}
        isSelected={false}
        onClick={vi.fn()}
      />
    );

    const band = getByTestId("stamp-band");
    expect(band.textContent).toBe("УБИТ");
    expect(band.getAttribute("data-stamp-variant")).toBe("dead");
    expect(band.className).toContain("neo-stamp-band--dead");
    expect(band.className).toContain("w-[118%]");
    expect(band.className).toContain("-rotate-6");

    const portrait = getByTestId("character-portrait");
    expect(portrait).toBeDefined();
    expect(portrait.className).toContain("grayscale");
    expect(portrait.className).toContain("brightness-50");

    expect(queryByText(/ПОДОЗР/i)).toBeNull();
  });

  it("7. Гибрид А + Б: официальный статус АЛИБИ рендерит сапфировую ленту и подзаголовок ПОДТВЕРЖДЕНО на крупной карточке", () => {
    const alibiChar: Character = {
      ...mockCharacter,
      isAlive: true,
      isExonerated: true,
    };

    const { getByTestId, queryByText, rerender } = render(
      <CharacterCard
        mode="MANIAC_VS_OPERATIVE"
        character={alibiChar}
        isSelected={false}
        stampSize="compact"
        onClick={vi.fn()}
      />
    );

    const compactBand = getByTestId("stamp-band");
    expect(compactBand.getAttribute("data-stamp-variant")).toBe("alibi");
    expect(compactBand.textContent).toContain("АЛИБИ");
    expect(queryByText("ПОДТВЕРЖДЕНО")).toBeNull();

    rerender(
      <CharacterCard
        mode="MANIAC_VS_OPERATIVE"
        character={alibiChar}
        isSelected={false}
        stampSize="large"
        onClick={vi.fn()}
      />
    );

    const largeBand = getByTestId("stamp-band");
    expect(largeBand.className).toContain("neo-stamp-band--large");
    expect(largeBand.textContent).toContain("АЛИБИ");
    expect(largeBand.textContent).toContain("ПОДТВЕРЖДЕНО");
  });
});