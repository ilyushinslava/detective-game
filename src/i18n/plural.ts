import type { Language } from './types';

export interface PluralForms {
  one: string;
  few?: string;
  many?: string;
  other: string;
}

const pluralRulesCache: Partial<Record<Language, Intl.PluralRules>> = {};

function getPluralRules(lang: Language): Intl.PluralRules {
  if (!pluralRulesCache[lang]) {
    pluralRulesCache[lang] = new Intl.PluralRules(lang);
  }
  return pluralRulesCache[lang]!;
}

/**
 * Выбирает корректную форму существительного для числа по правилам Intl.PluralRules.
 */
export function selectPlural(count: number, forms: PluralForms, lang: Language = 'ru'): string {
  const category = getPluralRules(lang).select(Math.abs(count));
  if (category === 'one') return forms.one;
  if (category === 'few') return forms.few ?? forms.other;
  if (category === 'many') return forms.many ?? forms.other;
  return forms.other;
}

/**
 * Форматирует строку вида "<число> <существительное>" с корректным склонением.
 */
export function formatPlural(count: number, forms: PluralForms, lang: Language = 'ru'): string {
  return `${count} ${selectPlural(count, forms, lang)}`;
}
