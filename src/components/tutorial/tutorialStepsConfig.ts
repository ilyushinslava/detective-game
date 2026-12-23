import { WIN_CONDITIONS } from "../../constants/gameRules";
import type { Language } from "../../i18n/types";
import type { CanonicalTutorialModule, TutorialStepConfig } from "./tutorialTypes";

export const TUTORIAL_STEPS_CONFIG: Record<
  CanonicalTutorialModule,
  TutorialStepConfig[]
> = {
  BASICS: [
    {
      instruction:
        "Сдвиньте 5-й столбец вниз. Елена Соколова перейдёт с нижнего края поля на верхний.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "SHIFT",
      targetShift: {
        type: "COL",
        index: 4,
        direction: "FORWARD",
        arrowId: "col-down-4",
      },
      highlightedArrowId: "col-down-4",
      targetCardId: "c3",
    },
    {
      instruction:
        "Сразу вернуть столбец назад нельзя. Сдвиньте верхний ряд вправо.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "SHIFT",
      targetShift: {
        type: "ROW",
        index: 0,
        direction: "FORWARD",
        arrowId: "row-right-0",
      },
      highlightedArrowId: "row-right-0",
      targetCardId: "c3",
    },
    {
      instruction:
        "Выберите Елену Соколову для задержания. Соседи по диагонали тоже входят в зону 3×3.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c3"],
      targetCardId: "c3",
      buttonActionKey: "ARREST",
      buttonLabel: "Задержание",
      buttonVariant: "primary",
    },
  ],

  DEDUCTION: [
    {
      instruction:
        "Выберите Марию Климову в досье. Она получит штамп АЛИБИ, а вы узнаете, есть ли рядом Маньяк.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c13"],
      targetCardId: "c13",
      buttonActionKey: "EXONERATE",
      buttonLabel: "Проверка алиби",
      buttonVariant: "primary",
      handSource: "DETECTIVE_HAND",
    },
    {
      instruction:
        "Теперь проверьте Максима Лебедева. Сравните результаты двух проверок.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c8"],
      targetCardId: "c8",
      buttonActionKey: "EXONERATE",
      buttonLabel: "Проверка алиби",
      buttonVariant: "primary",
      handSource: "DETECTIVE_HAND",
    },
    {
      instruction:
        "Из ваших соседей только у Софии Романовой нет АЛИБИ. Выберите её для задержания.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c7"],
      targetCardId: "c7",
      buttonActionKey: "ARREST",
      buttonLabel: "Задержание",
      buttonVariant: "primary",
    },
  ],

  MANIAC: [
    {
      instruction:
        "Вы играете за Маньяка. Сдвиньте 3-й столбец вниз, чтобы приблизить Елену Соколову.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "SHIFT",
      targetShift: {
        type: "COL",
        index: 2,
        direction: "FORWARD",
        arrowId: "col-down-2",
      },
      highlightedArrowId: "col-down-2",
      targetCardId: "c3",
    },
    {
      instruction:
        "Выберите Елену Соколову. Теперь цель находится на соседней клетке.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c3"],
      targetCardId: "c3",
      buttonActionKey: "KILL",
      buttonLabel: "Ликвидация",
      buttonVariant: "danger",
    },
    {
      instruction:
        "Переместите погибших вниз, чтобы изменить соседство на поле.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "ACTION_BUTTON",
      buttonActionKey: "CLEANUP",
      buttonLabel: "Зачистка",
      buttonVariant: "secondary",
    },
    {
      instruction:
        "Смените личность. В список жертв добавится ещё одна цель.",
      gameMode: "MANIAC_VS_OPERATIVE",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "ACTION_BUTTON",
      buttonActionKey: "ESCAPE",
      buttonLabel: "Конспирация",
      buttonVariant: "danger",
    },
  ],

  SPECIAL_MODES: [
    {
      instruction:
        `Оцепление. Выберите соседку с монетой Анну Мороз. Для победы Грабителю нужно ${WIN_CONDITIONS.THIEF_HUNT.TROPHIES_REQUIRED} сокровищ.`,
      gameMode: "THIEF_HUNT",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c5"],
      targetCardId: "c5",
      buttonActionKey: "ROB",
      buttonLabel: "Кража",
      buttonVariant: "danger",
    },
    {
      instruction:
        "Выберите Софию Романову в масках Грабителя, чтобы сменить личность.",
      gameMode: "THIEF_HUNT",
      activeTurn: "KILLER",
      neighborRole: "red",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c7"],
      targetCardId: "c7",
      buttonActionKey: "FAST_DISGUISE",
      buttonLabel: "Конспирация",
      buttonVariant: "danger",
      handSource: "KILLER_HAND",
    },
    {
      instruction:
        "Теперь вы играете за Полицию. Замените патрульного Бориса Песцова. Грабитель получит одно сокровище.",
      gameMode: "THIEF_HUNT",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c16"],
      targetCardId: "c16",
      buttonActionKey: "SWEAR_IN_OFFICER",
      buttonLabel: "Вызов патруля",
      buttonVariant: "secondary",
      handSource: "UNIFORMED_OFFICERS",
    },
    {
      instruction:
        "Выберите Софию Романову. Она рядом с новым патрульным, поэтому её можно задержать.",
      gameMode: "THIEF_HUNT",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c7"],
      targetCardId: "c7",
      buttonActionKey: "ARREST",
      buttonLabel: "Задержание",
      buttonVariant: "primary",
    },
    {
      instruction:
        "Директива «Ноль». Опросите Алису Смирнову, чтобы узнать, какие агенты находятся рядом с ней.",
      gameMode: "SECRET_SERVICE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      sceneKey: "SPECIAL_SECRET_SERVICE",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c9"],
      targetCardId: "c9",
      buttonActionKey: "INTERROGATE",
      buttonLabel: "Опрос свидетелей",
      buttonVariant: "primary",
    },
    {
      instruction:
        "Выберите Марка Воронова. Разоблачение агента на соседней клетке принесёт вам трофей.",
      gameMode: "SECRET_SERVICE",
      activeTurn: "DETECTIVE",
      neighborRole: "blue",
      sceneKey: "SPECIAL_SECRET_SERVICE",
      actionType: "CARD_ACTION",
      allowedCardIds: ["c2"],
      targetCardId: "c2",
      buttonActionKey: "EXPOSE_SPY",
      buttonLabel: "Разоблачение",
      buttonVariant: "danger",
    },
  ],
};

const TUTORIAL_STEPS_EN_OVERRIDES: Record<
  CanonicalTutorialModule,
  Array<{ instruction: string; buttonLabel?: string }>
> = {
  BASICS: [
    {
      instruction:
        "Shift the 5th column down. Elena Sokolova will wrap from the bottom edge of the board to the top.",
    },
    {
      instruction:
        "You cannot immediately shift the same column back. Shift the top row to the right.",
    },
    {
      instruction:
        "Select Elena Sokolova to arrest her. Diagonal neighbors are also within the 3×3 zone.",
      buttonLabel: "Arrest",
    },
  ],
  DEDUCTION: [
    {
      instruction:
        "Select Maria Klimova from your clue hand. She gets an ALIBI stamp and you learn if the Maniac is nearby.",
      buttonLabel: "Alibi check",
    },
    {
      instruction:
        "Now check Maxim Lebedev. Compare the results of both checks.",
      buttonLabel: "Alibi check",
    },
    {
      instruction:
        "Among your neighbors, only Sofia Romanova has no ALIBI. Select her to make an arrest.",
      buttonLabel: "Arrest",
    },
  ],
  MANIAC: [
    {
      instruction:
        "You are playing as the Maniac. Shift the 3rd column down to bring Elena Sokolova closer.",
    },
    {
      instruction:
        "Select Elena Sokolova. Your target is now on an adjacent cell.",
      buttonLabel: "Eliminate",
    },
    {
      instruction:
        "Move eliminated characters to the bottom to shift adjacency on the board.",
      buttonLabel: "Cleanup",
    },
    {
      instruction:
        "Change your identity. Another target will be added to the victim list.",
      buttonLabel: "Disguise",
    },
  ],
  SPECIAL_MODES: [
    {
      instruction:
        `Lockdown. Select your neighbor with a coin, Anna Moroz. The Thief needs ${WIN_CONDITIONS.THIEF_HUNT.TROPHIES_REQUIRED} treasures to win.`,
      buttonLabel: "Steal",
    },
    {
      instruction:
        "Select Sofia Romanova from the Thief's masks to switch your identity.",
      buttonLabel: "Disguise",
    },
    {
      instruction:
        "Now you are playing as the Police. Replace patrol officer Boris Pestsov. The Thief gains one treasure.",
      buttonLabel: "Call patrol",
    },
    {
      instruction:
        "Select Sofia Romanova. She is adjacent to the new patrol officer, so you can arrest her.",
      buttonLabel: "Arrest",
    },
    {
      instruction:
        "Directive Zero. Interview Alisa Smirnova to find out which agents are adjacent to her.",
      buttonLabel: "Interview witnesses",
    },
    {
      instruction:
        "Select Mark Voronov. Exposing an adjacent agent awards you a trophy.",
      buttonLabel: "Expose",
    },
  ],
};

const TUTORIAL_STEPS_CONFIG_EN: Record<
  CanonicalTutorialModule,
  TutorialStepConfig[]
> = (Object.keys(TUTORIAL_STEPS_CONFIG) as CanonicalTutorialModule[]).reduce(
  (acc, mod) => {
    acc[mod] = TUTORIAL_STEPS_CONFIG[mod].map((step, idx) => {
      const override = TUTORIAL_STEPS_EN_OVERRIDES[mod][idx];
      if (!override) return step;
      return {
        ...step,
        instruction: override.instruction,
        ...(override.buttonLabel !== undefined
          ? { buttonLabel: override.buttonLabel }
          : {}),
      };
    });
    return acc;
  },
  {} as Record<CanonicalTutorialModule, TutorialStepConfig[]>
);

export function getTutorialStepsConfig(
  lang: Language = "ru"
): Record<CanonicalTutorialModule, TutorialStepConfig[]> {
  return lang === "en" ? TUTORIAL_STEPS_CONFIG_EN : TUTORIAL_STEPS_CONFIG;
}
