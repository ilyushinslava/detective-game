import { GAME_MODES_META, getDetectiveRoleName, getKillerRoleName } from "../../constants/gameMeta";

export type ModeTab = "BASE" | "MANIAC" | "THIEF" | "SECRET_SERVICE";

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
        name: "Правило Anti-Undo",
        desc: "Строгий инвариант: запрещено делать маневр, который в точности возвращает линию в состояние предыдущего хода соперника. Заблокированные направления неактивны.",
        tag: "Инвариант",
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
      goal: "Устранить 4 цели из фиксированного списка жертв или ликвидировать Оперативника.",
    },
    role2: {
      name: getDetectiveRoleName("MANIAC_VS_OPERATIVE"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Вычислить и задержать Маньяка в радиусе 3×3 (дается строго 1 попытка задержания).",
    },
    mechanics: [
      {
        name: "Список 4 жертв",
        desc: "Убийца получает картотеку из 4 конкретных целей. Нападать можно только на персонажей из этого списка в зоне 3×3 вокруг себя.",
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
        desc: "Сыщик задерживает Убийцу в зоне 3×3 вокруг своей тайной личности. Ошибка карается поражением.",
        tag: "Финал",
      },
    ],
  },
  THIEF: {
    id: "THIEF",
    title: GAME_MODES_META.THIEF_HUNT.title.ru,
    badge: "Ограбление",
    format: `5×5 • ${GAME_MODES_META.THIEF_HUNT.players?.ru}`,
    desc: "Ночной грабитель опустошает сейфы состоятельных горожан. Полиция разворачивает патрули и блокирует кварталы.",
    bannerGradient: "from-amber-950 via-zinc-950/70 to-transparent",
    borderColor: "border-amber-500/40",
    badgeColor: "text-amber-400",
    bannerImage: "/assets/modes/thief-banner.webp",
    role1: {
      name: getKillerRoleName("THIEF_HUNT"),
      badgeColor: "bg-amber-950/80 text-amber-300 border border-amber-700/60",
      goal: "Совершить 8 краж у жителей в зоне 3×3 и скрыться до завершения оцепления.",
    },
    role2: {
      name: getDetectiveRoleName("THIEF_HUNT"),
      badgeColor: "bg-blue-950/80 text-blue-300 border border-blue-700/60",
      goal: "Выставить 3 патруля, заблокировать пути отхода и задержать Грабителя.",
    },
    mechanics: [
      {
        name: "Взлом сейфов",
        desc: "Каждый персонаж хранит сокровище. Грабитель обчищает соседние клетки, помечая ограбленных маркером взлома. Цель — 8 краж.",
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
        name: "Блокировка улиц",
        desc: "Линия сетки, на которой дежурит офицер патруля, блокируется для маневров грабителя на следующий раунд.",
        tag: "Контроль",
      },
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
