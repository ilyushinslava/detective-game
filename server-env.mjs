import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Безопасный парсер .env / .env.local без внешних зависимостей и без логирования секретов.
 */
export function parseEnvContent(content) {
  const result = {};
  if (typeof content !== 'string') return result;

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const normalized = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;

    const eqIndex = normalized.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = normalized.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = normalized.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    } else {
      const commentIdx = value.indexOf(' #');
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trim();
      }
    }

    result[key] = value;
  }

  return result;
}

/**
 * Загружает переменные из .env.local и .env в targetEnv (по умолчанию process.env),
 * не перезаписывая уже заданные переменные окружения процесса.
 */
export function loadEnvFiles(rootDir, targetEnv = process.env) {
  const loadedKeys = [];
  const candidateFiles = ['.env.local', '.env'];

  for (const fileName of candidateFiles) {
    const fullPath = resolve(rootDir, fileName);
    if (!existsSync(fullPath)) continue;

    try {
      const raw = readFileSync(fullPath, 'utf-8');
      const parsed = parseEnvContent(raw);
      for (const [key, value] of Object.entries(parsed)) {
        if (targetEnv[key] === undefined) {
          targetEnv[key] = value;
          loadedKeys.push(key);
        }
      }
    } catch {
      // Ошибка чтения файла окружения не должна прерывать запуск автономного сервера
    }
  }

  return loadedKeys;
}

function cleanEnvValue(val) {
  if (typeof val !== 'string') return '';
  return val.trim();
}

function isPlaceholderSupabaseUrl(url) {
  if (!url) return true;
  return !url.startsWith('http') || url.includes('your-project.supabase.co');
}

/**
 * Определяет конфигурацию облачного Supabase для server-standalone.mjs.
 * Поддерживает как STANDALONE_SUPABASE_*, так и стандартные VITE_SUPABASE_* / SUPABASE_SERVICE_ROLE_KEY.
 */
export function resolveServerSupabaseConfig(env = process.env) {
  const rawStandaloneUrl = cleanEnvValue(env.STANDALONE_SUPABASE_URL);
  const rawViteUrl = cleanEnvValue(env.VITE_SUPABASE_URL);

  const publicKey =
    cleanEnvValue(env.STANDALONE_SUPABASE_PUBLIC_KEY) ||
    cleanEnvValue(env.VITE_SUPABASE_ANON_KEY);

  const serviceRoleKey =
    cleanEnvValue(env.STANDALONE_SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(env.SUPABASE_SERVICE_ROLE_KEY);

  const candidateUrl = !isPlaceholderSupabaseUrl(rawStandaloneUrl)
    ? rawStandaloneUrl
    : !isPlaceholderSupabaseUrl(rawViteUrl)
      ? rawViteUrl
      : '';

  const isConfigured = Boolean(candidateUrl && (publicKey || serviceRoleKey));

  return {
    url: isConfigured ? candidateUrl : '',
    publicKey: isConfigured ? publicKey : '',
    serviceRoleKey: isConfigured ? serviceRoleKey : '',
    isConfigured,
  };
}
