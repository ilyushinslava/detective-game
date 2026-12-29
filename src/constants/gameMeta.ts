import { BRAND } from '../config/brand';
import type { GameModeType, Character, Role } from '../types/game';

export const GAME_MODES = {
  MANIAC_VS_OPERATIVE: 'MANIAC_VS_OPERATIVE',
  THIEF_HUNT: 'THIEF_HUNT',
  SECRET_SERVICE: 'SECRET_SERVICE',
  LINE_UP: 'LINE_UP',
} as const;

export function isThiefHuntMode(mode?: GameModeType | string | null): boolean {
  return mode === GAME_MODES.THIEF_HUNT;
}

export function isSecretServiceMode(mode?: GameModeType | string | null): boolean {
  return mode === GAME_MODES.SECRET_SERVICE;
}

export function isManiacMode(mode?: GameModeType | string | null): boolean {
  return mode === GAME_MODES.MANIAC_VS_OPERATIVE;
}

export function isLineUpMode(mode?: GameModeType | string | null): boolean {
  return mode === GAME_MODES.LINE_UP;
}

export function isActiveCharacter(char: Character): boolean {
  return char.isAlive && !char.isArrested && char.unmaskedSpyIndex === undefined;
}

export function characterStatus(char: Character) {
  const active = isActiveCharacter(char);
  return {
    active,
    isDead: !char.isAlive || char.unmaskedSpyIndex !== undefined,
    isArrested: Boolean(char.isArrested),
    isExonerated: active && char.isExonerated,
  };
}

export function characterHasCoin(char?: Character | null, mode?: GameModeType | string | null): boolean {
  if (!char || !isActiveCharacter(char) || char.isRobbed) return false;
  if (char.hasCoin !== undefined) return char.hasCoin;
  return isThiefHuntMode(mode);
}

export interface GameModeMeta {
  id: GameModeType;
  title: { ru: string; en: string };
  shortTitle: { ru: string; en: string };
  shortDesc?: { ru: string; en: string };
  description?: { ru: string; en: string };
  tags?: { ru: string[]; en: string[] };
  players?: { ru: string; en: string };
  time?: { ru: string; en: string };
  difficulty?: { ru: string; en: string };
  killerRoleName?: { ru: string; en: string };
  detectiveRoleName?: { ru: string; en: string };
  banner?: {
    gradient: string;
    borderColor: string;
    accentColor: string;
    atmosphereTitle: string;
    atmosphereSubtitle: string;
    badge: string;
  };
}

export const GAME_TITLE = BRAND.title;

/**
 * Единый источник истины (SSOT) для каноничных названий игровых режимов.
 */
export const CANONICAL_GAME_MODE_NAMES: Record<GameModeType, string> = {
  MANIAC_VS_OPERATIVE: 'ПОЧЕРК УБИЙЦЫ',
  THIEF_HUNT: 'ОЦЕПЛЕНИЕ',
  SECRET_SERVICE: 'ДИРЕКТИВА «НОЛЬ»',
  LINE_UP: 'ОЧНАЯ СТАВКА',
} as const;

export function getCanonicalGameModeName(mode?: GameModeType | string | null): string {
  if (mode && mode in CANONICAL_GAME_MODE_NAMES) {
    return CANONICAL_GAME_MODE_NAMES[mode as GameModeType];
  }
  return CANONICAL_GAME_MODE_NAMES.MANIAC_VS_OPERATIVE;
}

export const GAME_MODES_META: Record<GameModeType, GameModeMeta> = {
  MANIAC_VS_OPERATIVE: {
    id: 'MANIAC_VS_OPERATIVE',
    title: {
      ru: 'ПОЧЕРК УБИЙЦЫ',
      en: "Killer's Signature",
    },
    shortTitle: {
      ru: 'ПОЧЕРК УБИЙЦЫ',
      en: "Killer's Signature",
    },
    shortDesc: {
      ru: 'Вычисли маньяка по следу убийств в радиусе 3×3',
      en: 'Track the Maniac by crime trails in a 3×3 radius',
    },
    description: {
      ru: 'Смертельная дуэль Оперативника и Маньяка. Вычислите логово по радиусу преступлений.',
      en: 'A deadly duel between the Operative and the Maniac. Deduce the lair by crime radius.',
    },
    tags: {
      ru: ['2 ИГРОКА', 'АСИММЕТРИЯ', 'ПОЧЕРК УБИЙЦЫ'],
      en: ['2 PLAYERS', 'ASYMMETRIC', "KILLER'S SIGNATURE"],
    },
    players: { ru: '2 игрока', en: '2 players' },
    time: { ru: '20 мин', en: '20 min' },
    difficulty: { ru: 'Средняя', en: 'Medium' },
    killerRoleName: { ru: 'Маньяк', en: 'Maniac' },
    detectiveRoleName: { ru: 'Оперативник', en: 'Operative' },
    banner: {
      gradient: 'from-rose-950/60 via-zinc-950 to-zinc-950',
      borderColor: 'border-rose-900/40',
      accentColor: '#E11D48',
      atmosphereTitle: 'НОЧНОЙ ДОЖДЬ И ВСПЫШКА ВЫСТРЕЛА',
      atmosphereSubtitle: 'Капли стекают по стеклу телефонной будки. В отражении — силуэт в плаще.',
      badge: 'КРАСНЫЙ СЕКТОР',
    },
  },
  THIEF_HUNT: {
    id: 'THIEF_HUNT',
    title: {
      ru: 'ОЦЕПЛЕНИЕ',
      en: 'Cordon',
    },
    shortTitle: {
      ru: 'ОЦЕПЛЕНИЕ',
      en: 'Cordon',
    },
    shortDesc: {
      ru: 'Поймай вора в оцеплении, пока он меняет маски',
      en: 'Corner the shifting thief before they rob the city',
    },
    description: {
      ru: 'Ловите дерзкого вора в кварталах города, пока полиция стягивает патрули.',
      en: 'Catch an elusive thief in city blocks while police tighten patrols.',
    },
    tags: {
      ru: ['2 ИГРОКА', 'ПЕРЕХВАТ', 'СМЕНА МАСОК'],
      en: ['2 PLAYERS', 'INTERCEPTION', 'DISGUISE SHIFT'],
    },
    players: { ru: '2 игрока', en: '2 players' },
    time: { ru: '25 мин', en: '25 min' },
    difficulty: { ru: 'Высокая', en: 'Hard' },
    killerRoleName: { ru: 'Грабитель', en: 'Thief' },
    detectiveRoleName: { ru: 'Полиция', en: 'Police' },
    banner: {
      gradient: 'from-blue-950/60 via-zinc-950 to-zinc-950',
      borderColor: 'border-blue-900/40',
      accentColor: '#2563EB',
      atmosphereTitle: 'НЕОНОВЫЕ ОГНИ И БЛИКИ НА МОКРОМ АСФАЛЬТЕ',
      atmosphereSubtitle: 'Мигалки патрулей разрезают ночной квартал. Грабитель меняет маски в толпе.',
      badge: 'СИНИЙ ПЕРЕХВАТ',
    },
  },
  SECRET_SERVICE: {
    id: 'SECRET_SERVICE',
    title: {
      ru: 'ДИРЕКТИВА «НОЛЬ»',
      en: 'Directive Zero',
    },
    shortTitle: {
      ru: 'ДИРЕКТИВА «НОЛЬ»',
      en: 'Directive Zero',
    },
    shortDesc: {
      ru: 'Собери компромат и раскрой чужих агентов в толпе',
      en: 'Gather intel and unmask rival agents in the crowd',
    },
    description: {
      ru: 'Битва спецслужб на улицах мегаполиса. Опрашивайте свидетелей и вскрывайте резидентов.',
      en: 'Intelligence battle on city streets. Interrogate witnesses and expose handlers.',
    },
    tags: {
      ru: ['2–9 ИГРОКА', 'КОНТРРАЗВЕДКА', 'БЛЕФ'],
      en: ['2–9 PLAYERS', 'COUNTER-INTEL', 'BLUFF'],
    },
    players: { ru: '2–9 игрока', en: '2–9 players' },
    time: { ru: '30 мин', en: '30 min' },
    difficulty: { ru: 'Средняя', en: 'Medium' },
    killerRoleName: { ru: 'Зенит', en: 'Zenith' },
    detectiveRoleName: { ru: 'Дамаск', en: 'Damascus' },
    banner: {
      gradient: 'from-blue-950/60 via-zinc-950 to-zinc-950',
      borderColor: 'border-blue-900/40',
      accentColor: '#2563EB',
      atmosphereTitle: 'ТИХИЙ ОФИС И МОНИТОРЫ ШИФРОВАНИЯ',
      atmosphereSubtitle: 'Монохромный терминал и папка «СОВЕРШЕННО СЕКРЕТНО». Война спецслужб.',
      badge: 'ГРИФ СЕКРЕТНО',
    },
  },
  LINE_UP: {
    id: 'LINE_UP',
    title: {
      ru: 'ОЧНАЯ СТАВКА',
      en: 'Line-Up',
    },
    shortTitle: {
      ru: 'ОЧНАЯ СТАВКА',
      en: 'Line-Up',
    },
    shortDesc: {
      ru: 'Чистая дедукция: отсекай улики и назови цель первым',
      en: 'Pure deduction: narrow the clues and name the rival first',
    },
    description: {
      ru: 'Классическая детективная дуэль. Задавайте вопросы по каталогу и найдите соперника.',
      en: 'Classic deduction duel. Inquire through catalog clues and unmask the rival.',
    },
    tags: {
      ru: ['2 ИГРОКА', 'ДЕДУКЦИЯ', 'БЕЗ СЛУЧАЙНОСТЕЙ'],
      en: ['2 PLAYERS', 'DEDUCTION', 'NO RNG'],
    },
    players: { ru: '2 игрока', en: '2 players' },
    time: { ru: '8 мин', en: '8 min' },
    difficulty: { ru: 'Средняя', en: 'Medium' },
    killerRoleName: { ru: 'Подозреваемый', en: 'Suspect' },
    detectiveRoleName: { ru: 'Следователь', en: 'Inspector' },
    banner: {
      gradient: 'from-amber-950/40 via-zinc-950 to-zinc-950',
      borderColor: 'border-amber-900/40',
      accentColor: '#F59E0B',
      atmosphereTitle: 'ДОПРОСНАЯ КОМНАТА И ЛАМПА ПОД АБАЖУРОМ',
      atmosphereSubtitle: 'Зеркало Гезелла, сигаретный дым и досье 25 подозреваемых на столе.',
      badge: 'ОЧНАЯ СТАВКА',
    },
  },
};

export function getGameModeTitle(mode: GameModeType | string, lang: 'ru' | 'en' = 'ru'): string {
  if (lang === 'ru' && mode && mode in CANONICAL_GAME_MODE_NAMES) {
    return CANONICAL_GAME_MODE_NAMES[mode as GameModeType];
  }
  const meta = GAME_MODES_META[mode as GameModeType];
  if (meta) {
    return meta.title[lang] || meta.title.ru;
  }
  return CANONICAL_GAME_MODE_NAMES.MANIAC_VS_OPERATIVE;
}

export interface GameModeCardData {
  id: GameModeType;
  title: string;
  shortTitle: string;
  shortDesc: string;
  players: string;
  time: string;
  difficulty: string;
  description: string;
  tags: string[];
  isAvailable: boolean;
  killerRoleName: string;
  detectiveRoleName: string;
  banner?: GameModeMeta['banner'];
}

export function getGameModesList(lang: 'ru' | 'en' = 'ru'): GameModeCardData[] {
  const modes: GameModeType[] = [
    'MANIAC_VS_OPERATIVE',
    'THIEF_HUNT',
    'SECRET_SERVICE',
    'LINE_UP',
  ];
  return modes.map((id) => {
    const meta = GAME_MODES_META[id];
    const description = meta.description?.[lang] || meta.description?.ru || '';
    return {
      id,
      title: meta.title[lang] || meta.title.ru,
      shortTitle: meta.shortTitle[lang] || meta.shortTitle.ru,
      shortDesc: meta.shortDesc?.[lang] || meta.shortDesc?.ru || description,
      players: meta.players?.[lang] || meta.players?.ru || '2 игрока',
      time: meta.time?.[lang] || meta.time?.ru || '20 мин',
      difficulty: meta.difficulty?.[lang] || meta.difficulty?.ru || 'Средняя',
      description,
      tags: meta.tags?.[lang] || meta.tags?.ru || [],
      isAvailable: true,
      killerRoleName: meta.killerRoleName?.[lang] || meta.killerRoleName?.ru || '',
      detectiveRoleName: meta.detectiveRoleName?.[lang] || meta.detectiveRoleName?.ru || '',
      banner: meta.banner,
    };
  });
}

export function getKillerRoleName(mode?: GameModeType | string | null, lang: 'ru' | 'en' = 'ru'): string {
  const fallback = lang === 'en' ? 'Maniac' : 'Маньяк';
  if (!mode || !(mode in GAME_MODES_META)) return fallback;
  return GAME_MODES_META[mode as GameModeType].killerRoleName?.[lang] || fallback;
}

export function getDetectiveRoleName(mode?: GameModeType | string | null, lang: 'ru' | 'en' = 'ru'): string {
  const fallback = lang === 'en' ? 'Operative' : 'Оперативник';
  if (!mode || !(mode in GAME_MODES_META)) return fallback;
  return GAME_MODES_META[mode as GameModeType].detectiveRoleName?.[lang] || fallback;
}

export function getRoleName(mode: GameModeType | string | undefined | null, role: Role, lang: 'ru' | 'en' = 'ru'): string {
  return role === 'KILLER' ? getKillerRoleName(mode, lang) : getDetectiveRoleName(mode, lang);
}

export function getDefeatLabel(char?: Character) {
  if (char?.isArrested) return "АРЕСТОВАН";
  if (char?.unmaskedSpyIndex !== undefined) return "РАСКРЫТ";
  return char?.isAlive === false ? "УБИТ" : "ПОРАЖЕНИЕ";
}
