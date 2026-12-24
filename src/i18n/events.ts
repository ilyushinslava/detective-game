import { localizeCharacterNames } from "./characterNames";
import { ru } from "./ru";

type Gameplay = typeof ru.gameplay;

// Saved games and network peers use the same Russian event strings. Translate
// only at the display boundary, after event classification and sound cues.
const keys = Object.keys(ru.gameplay.events) as (keyof Gameplay["events"])[];
const templates = keys.map(key => ({
  key,
  parts: ru.gameplay.events[key].split(/\{\d+\}/),
})).sort((a, b) => b.parts.join("").length - a.parts.join("").length);

function matchParts(text: string, parts: string[]): string[] | null {
  if (!text.startsWith(parts[0])) return null;
  let offset = parts[0].length;
  const values: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const end = i === parts.length - 1
      ? text.length - parts[i].length
      : text.indexOf(parts[i], offset);
    if (end < offset || !text.startsWith(parts[i], end)) return null;
    values.push(text.slice(offset, end));
    offset = end + parts[i].length;
  }
  return offset === text.length ? values : null;
}

export function localizeEvent(text: string, g: Gameplay, depth = 0): string {
  if (g === ru.gameplay || depth > 3 || !/[а-яё]/i.test(text)) return text;
  for (const id of Object.keys(g.duelQuestions) as (keyof Gameplay["duelQuestions"])[]) {
    if (ru.gameplay.duelQuestions[id].text === text) return g.duelQuestions[id].text;
  }
  for (const { key, parts } of templates) {
    const values = matchParts(text, parts);
    if (!values) continue;
    return g.events[key].replace(/\{(\d+)\}/g, (_, index) =>
      localizeEvent(values[Number(index)], g, depth + 1)
    );
  }
  // An elimination or exposure can append several independent outcomes.
  const boundary = text.search(/[.!] (?=[А-ЯЁ])/);
  if (boundary >= 0) {
    return localizeEvent(text.slice(0, boundary + 1), g, depth + 1)
      + localizeEvent(text.slice(boundary + 1), g, depth + 1);
  }
  return localizeCharacterNames(text, "en");
}
