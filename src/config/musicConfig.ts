// src/config/musicConfig.ts

export type PlayableMusicScene = "menu" | "match";
export type MusicScene = PlayableMusicScene | "stinger" | "silent";

export interface MusicTrackDef {
  /** Уникальный идентификатор трека */
  id: string;
  /** Основной файл в public/audio/ (например, menu-noir-1.mp3) */
  fileName: string;
  /** Альтернативный файл в public/audio/ (например, menu-noir-1.ogg) */
  fallbackFileName?: string;
  /** Индивидуальная поправка громкости трека (по умолчанию 1.0) */
  gain?: number;
}

export const MUSIC_AUDIO_DIR = "audio";

export const MUSIC_STORAGE_KEYS = {
  ENABLED: "crime_city_music_enabled",
  VOLUME: "crime_city_music_volume",
} as const;

export const MUSIC_DEFAULTS = {
  ENABLED: true,
  /** Дефолтная громкость фона (35%), чтобы пианино не перекрывало SFX */
  VOLUME: 0.35,
} as const;

export const MUSIC_TIMINGS = {
  /** Плавный кроссфейд между menu и match (1.5–2 сек) */
  CROSSFADE_MS: 1800,
  /** Плавное появление при старте сцены */
  FADE_IN_MS: 1200,
  /** Плавное затухание при отключении / переходе в silent */
  FADE_OUT_MS: 600,
  /** Быстрый fade-out/ducking при запуске джингла (splash / win / lose) */
  DUCK_OUT_MS: 280,
  /** Плавное возвращение фона после завершения джингла */
  DUCK_IN_MS: 1100,
  /** Множитель громкости во время джингла (0 = полный fade-out) */
  DUCK_LEVEL: 0,
  /** Страховочный таймаут возврата фона, если onended джингла не сработал */
  STINGER_FALLBACK_TIMEOUT_MS: 12000,
} as const;

/**
 * Каталог треков фоновой музыки по сценам.
 * Файлы размещаются в `public/audio/`.
 * Если файл ещё не добавлен в `public/audio/`, musicManager пропустит его без 404 в консоли.
 */
export const MUSIC_TRACK_CATALOG: Record<PlayableMusicScene, readonly MusicTrackDef[]> = {
  menu: [
    {
      id: "menu-noir-1",
      fileName: "menu-noir-1.mp3",
      fallbackFileName: "menu-noir-1.ogg",
      gain: 1.0,
    },
    {
      id: "menu-noir-2",
      fileName: "menu-noir-2.mp3",
      fallbackFileName: "menu-noir-2.ogg",
      gain: 1.0,
    },
  ],
  match: [
    {
      id: "match-tension-1",
      fileName: "match-tension-1.mp3",
      fallbackFileName: "match-tension-1.ogg",
      gain: 0.95,
    },
    {
      id: "match-tension-2",
      fileName: "match-tension-2.mp3",
      fallbackFileName: "match-tension-2.ogg",
      gain: 0.95,
    },
  ],
};
