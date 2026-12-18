const DANGEROUS_JSON_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Безопасный парсинг JSON с защитой от Prototype Pollution:
 * отбрасывает ключи `__proto__`, `constructor` и `prototype`.
 */
export function safeJsonParse(raw: string): any {
  return JSON.parse(raw, (key, value) => (DANGEROUS_JSON_KEYS.has(key) ? undefined : value));
}
