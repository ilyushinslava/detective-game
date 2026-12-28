import { GAME_MODES_META, getDetectiveRoleName, getKillerRoleName } from "../../constants/gameMeta";
import type { Language } from "../../i18n/types";

export type ModeTab = "BASE" | "MANIAC" | "THIEF" | "SECRET_SERVICE" | "LINE_UP";

export interface ModeInfo {
  id: ModeTab;
  title: string;
  badge: string;
  format: string;
  desc: string;
  bannerGradient: string;
  borderColor: string;
  badgeColor: string;
  bannerImage?: string;
  role1: {
    name: string;
    badgeColor: string;
    goal: string;
  };
  role2: {
    name: string;
    badgeColor: string;
    goal: string;
  };
  mechanics: Array<{
    name: string;
    desc: string;
    tag?: string;
  }>;
}

export const MODES_DATA: Record<ModeTab, ModeInfo> = {
  BASE: {
    id: "BASE",
    title: "Базовые правила",
    badge: "Ядро механик",
    format: "Сетка 5×5 • Все режимы",
    desc: "Базовые правила игры: модульная сетка 5×5 из 25 персонажей, радиус окружения 3×3, тактические маневры и расследования по колоде улик.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    bannerImage: "/splash-bg.webp",
    role1: {
      name: "Криминал",
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Скрывать персону среди жителей, маневрировать по сетке и устранять цели или накапливать монеты.",
    },
    role2: {
      name: "Закон",
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Сужать круг подозреваемых через радар 3×3, отсекать невиновных картами алиби и проводить точечные аресты.",
    },
    mechanics: [
      {
        name: "Сетка 5×5 и Зона 3×3",
        desc: "Поле состоит из 25 уникальных персонажей. Соседством считаются до 8 клеток вокруг фигуры (ортогонально и по диагонали). Через край поля соседство не замыкается.",
        tag: "Геометрия",
      },
      {
        name: "Тактический маневр",
        desc: "1 раз за ход игрок может выполнить маневр любого ряда или колонки на 1 клетку. Вышедшая за край карта циклически возвращается с противоположной стороны.",
        tag: "Маневр",
      },
      {
        name: "Обратный сдвиг",
        desc: "Нельзя сразу сдвинуть ту же линию обратно после хода соперника.",
      },
      {
        name: "Колода улик и Алиби",
        desc: "В колоде 25 карт, дублирующих жителей на поле. Взятие карты подтверждает алиби персонажа — этот житель точно невиновен. Выбор карты из руки двухшаговый: 1-й тап подсвечивает персонажа на поле, 2-й тап подтверждает действие.",
        tag: "Дедукция",
      },
      {
        name: "Зачистка поля",
        desc: "При скоплении устраненных персонажей игрок может сместить погибших к внешнему периметру сетки, освобождая оперативный простор в центре.",
        tag: "Зачистка",
      },
    ],
  },
  MANIAC: {
    id: "MANIAC",
    title: GAME_MODES_META.MANIAC_VS_OPERATIVE.title.ru,
    badge: "Спецоперация",
    format: `5×5 • ${GAME_MODES_META.MANIAC_VS_OPERATIVE.players?.ru}`,
    desc: "Маньяк должен устранить четыре цели по порядку. Оперативник идет по горячим следам, чтобы остановить кровавую цепочку.",
    bannerGradient: "from-rose-950 via-zinc-950/70 to-transparent",
    borderColor: "border-rose-500/40",
    badgeColor: "text-rose-400",
    bannerImage: "/assets/modes/maniac-banner.webp",
    role1: {
      name: getKillerRoleName("MANIAC_VS_OPERATIVE"),
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Устранить 4 цели по порядку или ликвидировать Оперативника без запасной персоны.",
    },
    role2: {
      name: getDetectiveRoleName("MANIAC_VS_OPERATIVE"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Вычислить и задержать Маньяка в радиусе 3×3 (при ошибке ход переходит сопернику, а невиновный получает алиби).",
    },
    mechanics: [
      {
        name: "Цепочка целей и радиоперехват",
        desc: "Маньяк может убить любого активного соседа, в том числе по диагонали. В зачёт серии идёт только первая цель цепочки. При ликвидации нецелевого жителя срабатывает радиоперехват заказа: Оперативник узнаёт номер ряда или колонки актуальной цели. Если у Оперативника нет запасной персоны в руке, его ликвидация приносит победу.",
        tag: "Охота",
      },
      {
        name: "Конспирация",
        desc: "Отдельное действие в свой ход при наличии минимум 2 карт в колоде улик: Маньяк скрытно берёт новую живую и неоправданную персону, получая штраф +1 цель в цепочку.",
        tag: "Маскировка",
      },
      {
        name: "Алиби свидетелей",
        desc: "Оперативник разыгрывает карты с руки на поле, исключая невиновных жителей из числа подозреваемых. При ранении Оперативник автоматически получает новую персону — первую живую и неоправданную карту с руки; если подходящих карт нет, он погибает.",
        tag: "Следствие",
      },
      {
        name: "Сектор задержания",
        desc: "Оперативник задерживает Маньяка в зоне 3×3 вокруг своей персоны. При ошибке вы теряете ход, а невиновный получает алиби. Лимит партии — 16 пар ходов (ничья без победителя).",
        tag: "Финал",
      },
    ],
  },
  THIEF: {
    id: "THIEF",
    title: GAME_MODES_META.THIEF_HUNT.title.ru,
    badge: "Ограбление",
    format: `5×5 • ${GAME_MODES_META.THIEF_HUNT.players?.ru}`,
    desc: "Ночной грабитель опустошает сейфы состоятельных горожан. Полиция ищет его с помощью патрульных.",
    bannerGradient: "from-amber-950 via-zinc-950/70 to-transparent",
    borderColor: "border-amber-500/40",
    badgeColor: "text-amber-400",
    bannerImage: "/assets/modes/thief-banner.webp",
    role1: {
      name: getKillerRoleName("THIEF_HUNT"),
      badgeColor: "bg-amber-950/80 text-amber-300 border border-amber-700/60",
      goal: "Собрать 8 монет до задержания.",
    },
    role2: {
      name: getDetectiveRoleName("THIEF_HUNT"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Задержать Грабителя, пока он не собрал 8 монет.",
    },
    mechanics: [
      {
        name: "Взлом сейфов",
        desc: "Каждый персонаж хранит монету. Грабитель обчищает соседние клетки, помечая ограбленных маркером взлома. Повторно ограбить того же жителя нельзя.",
        tag: "Монеты",
      },
      {
        name: "Смена внешности",
        desc: "Грабитель держит в руке запасные маски и может сменить текущую персону на карту из руки, возвращая прежнюю в руку. Смена расходует 1 карту общей колоды (при пустой колоде недоступна).",
        tag: "Маскировка",
      },
      {
        name: "Патрули полиции",
        desc: "Полиция держит на поле 1 тайного шефа и 2 открытых патрульных. Зона задержания 3×3 формируется вокруг персоны шефа и вокруг любого дежурного патрульного.",
        tag: "Оцепление",
      },
      {
        name: "Смена патруля и блокпост",
        desc: "Замена патрульного картой из колоды даёт Грабителю 1 монету, но выставляет Блокпост: ряд нового патрульного (как и ряд цели при промахе задержания) блокируется для сдвига на 1 ход. Лимит партии — 16 пар ходов (ничья без победителя).",
        tag: "Контроль",
      },
    ],
  },
  LINE_UP: {
    id: "LINE_UP",
    title: GAME_MODES_META.LINE_UP.title.ru,
    badge: "Дуэль",
    format: "5×5 • 2 игрока",
    desc: "У каждого игрока своя персона среди 25 персонажей. Задавайте вопросы по очереди и сравнивайте ответы с приметами на карточках.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    role1: { name: getKillerRoleName("LINE_UP"), badgeColor: "text-rose-400", goal: "Вычислить личность соперника и верно назвать её." },
    role2: { name: getDetectiveRoleName("LINE_UP"), badgeColor: "text-blue-400", goal: "Вычислить личность соперника и верно назвать её." },
    mechanics: [
      { name: "Вопрос", desc: "Выберите вопрос о примете. Ответ поможет исключить неподходящих персонажей." },
      { name: "Личное алиби", desc: "Выберите карточку и нажмите «Алиби», чтобы поставить или снять свою отметку." },
      { name: "Обвинение", desc: "Точное обвинение приносит победу. При ошибке персонаж остаётся жив, вы получаете штраф и передаёте ход. Третья ошибка означает поражение." },
    ],
  },
  SECRET_SERVICE: {
    id: "SECRET_SERVICE",
    title: GAME_MODES_META.SECRET_SERVICE.title.ru,
    badge: "Контрразведка",
    format: `5×5 • ${GAME_MODES_META.SECRET_SERVICE.players?.ru}`,
    desc: "Закрытая операция разведок: опрашивайте связных в секторе 3×3, вычисляйте тайных резидентов конкурентов и собирайте компромат.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    bannerImage: "/assets/modes/secret-service-banner.webp",
    role1: {
      name: getKillerRoleName("SECRET_SERVICE"),
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Первым собрать целевой компромат (3 компромата в дуэли, 4 при 3 игроках, 3 при 4+ игроках).",
    },
    role2: {
      name: getDetectiveRoleName("SECRET_SERVICE"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Первым собрать целевой компромат (3 компромата в дуэли, 4 при 3 игроках, 3 при 4+ игроках).",
    },
    mechanics: [
      {
        name: "Перекрестный опрос",
        desc: "Сканирование свидетеля радаром 3×3: радар сообщает о присутствии любого вражеского резидента в зоне охвата.",
        tag: "Радар",
      },
      {
        name: "Разоблачение резидента",
        desc: "Вскрытие подозреваемого рядом с собой. При успехе вражеский шпион раскрыт, вы получаете компромат, а соперник — новую легенду. Цель: 3 компромата (2P), 4 (3P), 3 (4+P).",
        tag: "Компромат",
      },
      {
        name: "Шпионская дуэль",
        desc: "Ход строго передается по кругу между активными разведчиками с сохранением тайны набранного компромата и масок.",
        tag: "Регламент",
      },
      {
        name: "Зачистка резидентуры",
        desc: "Раскрытые резиденты смещаются на фланги поля для разблокировки ключевых коридоров маневрирования.",
        tag: "Маневр",
      },
    ],
  },
};

export const MODES_DATA_EN: Record<ModeTab, ModeInfo> = {
  BASE: {
    id: "BASE",
    title: "Basic Rules",
    badge: "Core Mechanics",
    format: "5×5 Grid • All Modes",
    desc: "Core game rules: a modular 5×5 grid of 25 characters, 3×3 neighborhood radius, tactical line shifts, and clue-deck deduction.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    bannerImage: "/splash-bg.webp",
    role1: {
      name: "Criminal",
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Conceal your persona among citizens, maneuver across the grid, and eliminate targets or collect coins.",
    },
    role2: {
      name: "Law",
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Narrow down suspects with the 3×3 radar, clear innocents with alibi cards, and make targeted arrests.",
    },
    mechanics: [
      {
        name: "5×5 Grid & 3×3 Area",
        desc: "The board has 25 unique characters. Neighbors are up to 8 adjacent tiles (orthogonal and diagonal). Adjacency does not wrap around board edges.",
        tag: "Geometry",
      },
      {
        name: "Tactical Maneuver",
        desc: "Once per turn, shift any row or column by 1 tile. The card pushed off the edge wraps around to the opposite side.",
        tag: "Maneuver",
      },
      {
        name: "Reverse Shift Block",
        desc: "You cannot immediately shift the same line back in the opposite direction after your opponent’s turn.",
      },
      {
        name: "Clue Deck & Alibi",
        desc: "The deck holds 25 cards matching the characters on the board. Drawing a card confirms that character’s alibi — they are proven innocent. Hand card selection is two-step: the 1st tap previews the character on the board, and the 2nd tap confirms the action.",
        tag: "Deduction",
      },
      {
        name: "Board Cleanup",
        desc: "When eliminated characters pile up, you can pack them toward the outer edge of the grid to free up central lanes.",
        tag: "Cleanup",
      },
    ],
  },
  MANIAC: {
    id: "MANIAC",
    title: GAME_MODES_META.MANIAC_VS_OPERATIVE.title.en,
    badge: "Special Op",
    format: `5×5 • ${GAME_MODES_META.MANIAC_VS_OPERATIVE.players?.en}`,
    desc: "The Maniac must eliminate four targets in sequence. The Operative tracks fresh leads to stop the killing spree.",
    bannerGradient: "from-rose-950 via-zinc-950/70 to-transparent",
    borderColor: "border-rose-500/40",
    badgeColor: "text-rose-400",
    bannerImage: "/assets/modes/maniac-banner.webp",
    role1: {
      name: getKillerRoleName("MANIAC_VS_OPERATIVE", "en"),
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Eliminate 4 targets in order, or eliminate the Operative when they have no backup persona.",
    },
    role2: {
      name: getDetectiveRoleName("MANIAC_VS_OPERATIVE", "en"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Deduce and arrest the Maniac within your 3×3 area (a wrong arrest costs your turn and grants the innocent an alibi).",
    },
    mechanics: [
      {
        name: "Target Chain & Radio Intercept",
        desc: "The Maniac can eliminate any active neighbor, including diagonally. Only the first target in the chain counts toward the streak. Eliminating a non-target citizen triggers a Radio Intercept, revealing the row or column of the active target. Eliminating the Operative with no backup persona wins immediately.",
        tag: "Hunt",
      },
      {
        name: "Disguise Swap",
        desc: "A separate action on the Maniac’s turn when at least 2 cards remain in the clue deck: secretly draw a new living, unexonerated persona at the penalty of +1 target in the chain.",
        tag: "Disguise",
      },
      {
        name: "Witness Alibis",
        desc: "The Operative plays cards from hand onto the board to clear innocent citizens from the suspect pool. If wounded, the Operative automatically takes a new persona — the first living, unexonerated card from hand; if none remain, they are eliminated.",
        tag: "Investigation",
      },
      {
        name: "Arrest Sector",
        desc: "The Operative arrests the Maniac within the 3×3 area around their persona. A wrong arrest costs your turn and gives the innocent an alibi. Match limit is 16 turn pairs (draw if reached).",
        tag: "Endgame",
      },
    ],
  },
  THIEF: {
    id: "THIEF",
    title: GAME_MODES_META.THIEF_HUNT.title.en,
    badge: "Interception",
    format: `5×5 • ${GAME_MODES_META.THIEF_HUNT.players?.en}`,
    desc: "A night burglar empties wealthy citizens’ safes. Police close in using open patrol officers.",
    bannerGradient: "from-amber-950 via-zinc-950/70 to-transparent",
    borderColor: "border-amber-500/40",
    badgeColor: "text-amber-400",
    bannerImage: "/assets/modes/thief-banner.webp",
    role1: {
      name: getKillerRoleName("THIEF_HUNT", "en"),
      badgeColor: "bg-amber-950/80 text-amber-300 border border-amber-700/60",
      goal: "Steal 8 coins before getting arrested.",
    },
    role2: {
      name: getDetectiveRoleName("THIEF_HUNT", "en"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Arrest the Thief before they collect 8 coins.",
    },
    mechanics: [
      {
        name: "Safe Cracking",
        desc: "Each character holds a coin. The Thief loots adjacent tiles, marking robbed citizens. A citizen cannot be robbed twice.",
        tag: "Loot",
      },
      {
        name: "Disguise Change",
        desc: "The Thief holds backup disguises in hand and can swap to a card from hand, returning the old persona to hand. Swapping discards 1 card from the shared deck (unavailable when empty).",
        tag: "Disguise",
      },
      {
        name: "Police Patrols",
        desc: "Police operate with 1 secret chief and 2 open patrol officers on the grid. The 3×3 arrest zone forms around the chief’s persona and around any active patrol officer.",
        tag: "Cordon",
      },
      {
        name: "Patrol Rotation & Blockpost",
        desc: "Replacing a patrol officer from the deck gives the Thief 1 coin, but deploys a Blockpost: the new officer’s row (and the target’s row on a missed arrest) cannot be shifted for 1 turn. Match limit is 16 turn pairs (draw if reached).",
        tag: "Control",
      },
    ],
  },
  LINE_UP: {
    id: "LINE_UP",
    title: GAME_MODES_META.LINE_UP.title.en,
    badge: "Duel",
    format: "5×5 • 2 players",
    desc: "Each player has a persona among 25 characters. Take turns asking questions and cross-checking traits on the cards.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    role1: { name: getKillerRoleName("LINE_UP", "en"), badgeColor: "text-rose-400", goal: "Deduce your opponent’s identity and accuse them accurately." },
    role2: { name: getDetectiveRoleName("LINE_UP", "en"), badgeColor: "text-blue-400", goal: "Deduce your opponent’s identity and accuse them accurately." },
    mechanics: [
      { name: "Question", desc: "Pick a trait question. The answer lets you rule out characters who don’t match." },
      { name: "Personal Alibi", desc: "Select a card and tap “Alibi” to toggle your own elimination mark." },
      { name: "Accusation", desc: "A correct accusation wins the match. A wrong accusation incurs a strike and ends your turn; a third strike loses the game." },
    ],
  },
  SECRET_SERVICE: {
    id: "SECRET_SERVICE",
    title: GAME_MODES_META.SECRET_SERVICE.title.en,
    badge: "Counter-Intel",
    format: `5×5 • ${GAME_MODES_META.SECRET_SERVICE.players?.en}`,
    desc: "Covert agency clash: scan contacts in a 3×3 sector, unmask rival handlers, and gather intel.",
    bannerGradient: "from-blue-950 via-zinc-950/70 to-transparent",
    borderColor: "border-blue-500/40",
    badgeColor: "text-blue-400",
    bannerImage: "/assets/modes/secret-service-banner.webp",
    role1: {
      name: getKillerRoleName("SECRET_SERVICE", "en"),
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Be the first to collect the target intel (3 intel in a duel, 4 with 3 players, 3 with 4+ players).",
    },
    role2: {
      name: getDetectiveRoleName("SECRET_SERVICE", "en"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Be the first to collect the target intel (3 intel in a duel, 4 with 3 players, 3 with 4+ players).",
    },
    mechanics: [
      {
        name: "Cross-Interrogation",
        desc: "Scan a witness with the 3×3 radar: it reports whether any enemy handler is present in range.",
        tag: "Radar",
      },
      {
        name: "Unmask Handler",
        desc: "Expose an adjacent suspect. On success, the rival spy is unmasked, you gain intel, and they take a new cover. Goal: 3 intel (2P), 4 (3P), 3 (4+P).",
        tag: "Intel",
      },
      {
        name: "Spy Duel",
        desc: "Turns rotate strictly among active agents while keeping collected intel and disguises concealed.",
        tag: "Protocol",
      },
      {
        name: "Station Cleanup",
        desc: "Unmasked handlers are packed toward the board flanks to reopen key maneuvering lanes.",
        tag: "Maneuver",
      },
    ],
  },
};

export function getModesData(lang: Language = "ru"): Record<ModeTab, ModeInfo> {
  return lang === "en" ? MODES_DATA_EN : MODES_DATA;
}
