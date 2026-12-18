import { GAME_MODES_META, getDetectiveRoleName, getKillerRoleName } from "../../constants/gameMeta";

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
      goal: "Скрывать тайную личность среди жителей, маневрировать по сетке и устранять цели или накапливать добычу.",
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
        desc: "В колоде 25 карт, дублирующих жителей на поле. Взятие карты подтверждает алиби персонажа — этот житель точно невиновен.",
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
    desc: "Серийный убийца действует по скрытому заказу из 4 жертв. Оперативник идет по горячим следам, чтобы остановить кровавую цепочку.",
    bannerGradient: "from-rose-950 via-zinc-950/70 to-transparent",
    borderColor: "border-rose-500/40",
    badgeColor: "text-rose-400",
    bannerImage: "/assets/modes/maniac-banner.webp",
    role1: {
      name: getKillerRoleName("MANIAC_VS_OPERATIVE"),
      badgeColor: "bg-rose-950/80 text-rose-400 border border-rose-700/60",
      goal: "Устранить 4 цели по порядку или ликвидировать Оперативника без запасной личности.",
    },
    role2: {
      name: getDetectiveRoleName("MANIAC_VS_OPERATIVE"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Вычислить и задержать Маньяка в радиусе 3×3 (дается строго 1 попытка задержания).",
    },
    mechanics: [
      {
        name: "Список 4 жертв",
        desc: "Маньяк может убить любого активного соседа, в том числе по диагонали. В зачёт серии идёт только первая цель списка. Обычная жертва выбывает без очка. Если у Оперативника нет запасной личности в руке, его ликвидация приносит победу.",
        tag: "Охота",
      },
      {
        name: "Смена маски",
        desc: "После ликвидации жертвы Убийца может взять новую личность из колоды улик, сбросив подозрения.",
        tag: "Маскировка",
      },
      {
        name: "Алиби свидетелей",
        desc: "Сыщик разыгрывает карты с руки на поле, исключая невиновных жителей из числа подозреваемых.",
        tag: "Следствие",
      },
      {
        name: "Сектор задержания",
        desc: "Сыщик задерживает Убийцу в зоне 3×3 вокруг своей тайной личности. При ошибке вы теряете ход, а невиновный получает алиби.",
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
      goal: "Собрать 8 сокровищ до задержания.",
    },
    role2: {
      name: getDetectiveRoleName("THIEF_HUNT"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Задержать Грабителя, пока он не собрал 8 сокровищ.",
    },
    mechanics: [
      {
        name: "Взлом сейфов",
        desc: "Каждый персонаж хранит сокровище. Грабитель обчищает соседние клетки, помечая ограбленных маркером взлома. Повторно ограбить того же жителя нельзя.",
        tag: "Добыча",
      },
      {
        name: "Смена внешности",
        desc: "Грабитель держит в руке пул запасных масок и может мгновенно сменить текущую внешность на карту из руки в любой подходящий момент.",
        tag: "Маскировка",
      },
      {
        name: "Патрули полиции",
        desc: "Полиция выставляет открытые жетоны офицеров на сетку. Зона задержания формируется вокруг любого дежурного патрульного.",
        tag: "Оцепление",
      },
      {
        name: "Вызов патруля",
        desc: "Заменить патрульного. Грабитель получит 1 сокровище.",
        tag: "Контроль",
      },
    ],
  },
  LINE_UP: {
    id: "LINE_UP",
    title: GAME_MODES_META.LINE_UP.title.ru,
    badge: "Дуэль",
    format: "5×5 • 2 игрока",
    desc: "У каждого игрока своя тайная личность среди 25 персонажей. Задавайте вопросы по очереди и сравнивайте ответы с приметами на карточках.",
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
