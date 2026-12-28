import { describe, it, expect } from "vitest";
import { MODES_DATA, MODES_DATA_EN, type ModeTab } from "../../components/rules/rulesData";

const EXPECTED_TABS: ModeTab[] = ["BASE", "MANIAC", "THIEF", "SECRET_SERVICE", "LINE_UP"];

describe("Rules and Handbook Audit (Блок 1 Справочник)", () => {
  it("гарантирует наличие всех режимов (включая LINE_UP) и синхронность структуры RU и EN", () => {
    for (const tab of EXPECTED_TABS) {
      expect(MODES_DATA[tab]).toBeDefined();
      expect(MODES_DATA_EN[tab]).toBeDefined();
      expect(MODES_DATA[tab].mechanics.length).toBe(MODES_DATA_EN[tab].mechanics.length);
    }
    expect(MODES_DATA.LINE_UP.title).toMatch(/очная ставка/i);
    expect(MODES_DATA.LINE_UP.mechanics.some((m) => m.name === "Обвинение")).toBe(true);
    expect(MODES_DATA_EN.LINE_UP.mechanics.some((m) => m.name === "Accusation")).toBe(true);
  });

  it("проверяет корректность правил режима Почерк убийцы (MANIAC) в RU и EN: без ложной 1 попытки, Конспирация со штрафом +1 и лимит 16 пар ходов", () => {
    const maniacRu = MODES_DATA.MANIAC;
    const maniacEn = MODES_DATA_EN.MANIAC;

    expect(maniacRu.title).toMatch(/почерк убийцы/i);
    expect(maniacRu.role1.name).toBe("Маньяк");
    expect(maniacRu.role2.name).toBe("Оперативник");
    expect(maniacRu.role1.goal).toContain("4");
    expect(maniacRu.role2.goal).toMatch(/задержать|арест/i);
    expect(maniacRu.role2.goal).not.toMatch(/1 попытк/i);
    expect(maniacEn.role2.goal).not.toMatch(/1 arrest attempt/i);

    const ruText = maniacRu.mechanics.map((m) => `${m.name} ${m.desc}`).join(" ");
    const enText = maniacEn.mechanics.map((m) => `${m.name} ${m.desc}`).join(" ");

    expect(ruText).toMatch(/3×3|3x3/);
    expect(ruText).toMatch(/цепочк/i);
    expect(ruText).toMatch(/радиоперехват/i);
    expect(ruText).not.toMatch(/После ликвидации жертвы/i);
    expect(ruText).toMatch(/\+1 цель/);
    expect(ruText).toMatch(/2 карт/i);
    expect(ruText).toMatch(/16 пар ходов/);

    expect(enText).not.toMatch(/After eliminating a victim/i);
    expect(enText).toMatch(/Radio Intercept/i);
    expect(enText).toMatch(/\+1 target/i);
    expect(enText).toMatch(/2 cards/i);
    expect(enText).toMatch(/16 turn pairs/i);
  });

  it("проверяет корректность правил режима Оцепление (THIEF) в RU и EN: 8 монет, расход колоды, зона шефа и патрульных, лимит 16 пар ходов", () => {
    const thiefRu = MODES_DATA.THIEF;
    const thiefEn = MODES_DATA_EN.THIEF;

    expect(thiefRu.title).toMatch(/оцепление/i);
    expect(thiefRu.role1.name).toBe("Грабитель");
    expect(thiefRu.role2.name).toBe("Полиция");
    expect(thiefRu.role1.goal).toContain("8");
    expect(thiefRu.role2.goal).toMatch(/задержать|арест/i);

    const ruText = thiefRu.mechanics.map((m) => `${m.name} ${m.desc}`).join(" ");
    const enText = thiefEn.mechanics.map((m) => `${m.name} ${m.desc}`).join(" ");

    expect(ruText).toMatch(/Грабителю 1 монету|Грабитель получит 1 монету/);
    expect(ruText).toMatch(/блокпост/i);
    expect(ruText).toMatch(/патрул/i);
    expect(ruText).toMatch(/шефа/i);
    expect(ruText).toMatch(/колод/i);
    expect(ruText).toMatch(/16 пар ходов/);

    expect(enText).toMatch(/Blockpost/i);
    expect(enText).toMatch(/chief/i);
    expect(enText).toMatch(/deck/i);
    expect(enText).toMatch(/16 turn pairs/i);
  });

  it("проверяет корректность правил режима Директива «Ноль» (SECRET_SERVICE) в RU и EN", () => {
    const secretRu = MODES_DATA.SECRET_SERVICE;
    const secretEn = MODES_DATA_EN.SECRET_SERVICE;

    expect(secretRu.title).toMatch(/директива «ноль»/i);
    expect(secretRu.role1.goal).toMatch(/компромат/i);
    expect(secretRu.role2.goal).toMatch(/компромат/i);
    expect(secretEn.role1.goal).toMatch(/intel/i);
    expect(secretEn.role2.goal).toMatch(/intel/i);

    const ruText = secretRu.mechanics.map((m) => `${m.name} ${m.desc}`).join(" ");
    expect(ruText).toMatch(/компромат/i);
    expect(ruText).toMatch(/допрос|разоблачение/i);
  });
});
