import { ALL_CHARACTERS } from "../constants/characters";
import type { GameState } from "../types/game";
import type { Language } from "./types";

const englishNames: Readonly<Record<string, string>> = {
  c1: "Ruslan Gromov",
  c2: "Mark Voronov",
  c3: "Elena Sokolova",
  c4: "Artur Black",
  c5: "Anna Moroz",
  c6: "Dmitry Volkov",
  c7: "Sofia Romanova",
  c8: "Maksim Lebedev",
  c9: "Alisa Smirnova",
  c10: "Roman Orlov",
  c11: "Viktoria Kim",
  c12: "Timur Mkoyan",
  c13: "Maria Klimova",
  c14: "Denis Popov",
  c15: "Alina Ilyina",
  c16: "Boris Pestsov",
  c17: "Daria Efremova",
  c18: "Pavel Makarov",
  c19: "Olga Zaitseva",
  c20: "Sergey Stepanov",
  c21: "Natalia Petrova",
  c22: "Andrey Semenov",
  c23: "Anna Petina",
  c24: "Ilya Grishin",
  c25: "Ksenia Belova",
  c26: "Marat Omarov",
  c27: "Yuri Somov",
  c28: "Polina Kutsurova",
  c29: "Leonid Burov",
  c30: "Vera Sever",
  c31: "Matvey Lavrov",
  c32: "Nadezhda Kravets",
  c33: "Slava Kostrov",
  c34: "Lev Brandt",
  c35: "Lilia Razova",
  c36: "Roman Vetrov",
  c37: "Sveta Zhukova",
  c38: "Ilya Lomov",
  c39: "Inna Chadova",
  c40: "Timofey Bragin",
  c41: "Yaroslav Mukhin",
  c42: "Tamara Gorskaya",
  c43: "Gleb Zheleznov",
  c44: "Vladimir Shelest",
  c45: "Viktor Gradov",
  c46: "Sofia Knight",
  c47: "Sergey Platov",
  c48: "Mila Plieva",
  c49: "Vasily Beridze",
  c50: "Georgy Kushchin",
};

export function getCharacterName(char: { id: string; name: string }, lang: Language): string {
  return lang === "en" && Object.prototype.hasOwnProperty.call(englishNames, char.id) ? englishNames[char.id] : char.name;
}

// Saved events and interrogations carry full names without IDs.
const byName = new Map(ALL_CHARACTERS.map(char => [char.name, getCharacterName(char, "en")]));
const names = new RegExp([...byName.keys()].join("|"), "g");

export function localizeCharacterNames(text: string, lang: Language): string {
  return lang === "en" ? text.replace(names, name => byName.get(name) ?? name) : text;
}

// Keep canonical cards and log strings in the reducer, AI and network layer.
export function displayGameState(state: GameState, lang: Language): GameState {
  if (lang !== "en") return state;
  function target<T extends { targetName: string }>(result: T): T {
    return { ...result, targetName: localizeCharacterNames(result.targetName, lang) };
  }
  return {
    ...state,
    board: state.board.map(row => row.map(char => ({ ...char, name: getCharacterName(char, lang) }))),
    lastInterrogation: state.lastInterrogation && target(state.lastInterrogation),
    lastSpyInterrogation: state.lastSpyInterrogation && target(state.lastSpyInterrogation),
    duelAccusations: state.duelAccusations?.map(entry => ({
      ...entry, targetName: getCharacterName({ id: entry.targetId, name: entry.targetName }, lang),
    })),
  };
}
