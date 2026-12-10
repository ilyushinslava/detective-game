// @vitest-environment node
import { describe, it, expect } from "vitest";
import { isActionAllowedForMode, pickRandomSpyIdentity } from "../index";

describe("Серверная изоляция действий в SECRET_SERVICE", () => {
  it.each([
    "ACCUSE", "ARREST", "EXONERATE", "DISGUISE", "ROB", "SWEAR_IN", "ESCAPE", "CONSPIRACY",
  ])("%s отклоняется", (type) => {
    expect(isActionAllowedForMode("SECRET_SERVICE", type)).toBe(false);
  });

  it("ACCUSE по-прежнему разрешён в других режимах (Дуэль/Маньяк)", () => {
    expect(isActionAllowedForMode("MANIAC_VS_OPERATIVE", "ACCUSE")).toBe(true);
    expect(isActionAllowedForMode("LINE_UP", "ACCUSE")).toBe(true);
  });

  it("разоблачение и допрос шпионов разрешены", () => {
    expect(isActionAllowedForMode("SECRET_SERVICE", "CAPTURE_SPY")).toBe(true);
    expect(isActionAllowedForMode("SECRET_SERVICE", "INTERROGATE")).toBe(true);
  });
});

describe("Случайная новая личность шпиона", () => {
  it("выбирает по генератору, а не всегда первый элемент", () => {
    const ids = ["a", "b", "c", "d"];
    expect(pickRandomSpyIdentity(ids, () => 0)).toBe("a");
    expect(pickRandomSpyIdentity(ids, () => 0.99)).toBe("d");
    expect(pickRandomSpyIdentity(ids, () => 0.5)).toBe("c");
  });

  it("возвращает null для пустого резерва", () => {
    expect(pickRandomSpyIdentity([])).toBeNull();
  });
});
