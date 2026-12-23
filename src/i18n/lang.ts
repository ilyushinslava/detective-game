import { safeLocalStorage } from "../utils/storage";
import type { Language } from "./types";

export function getCurrentLanguage(): Language {
  return safeLocalStorage.getItem("crime_city_lang") === "en" ? "en" : "ru";
}
