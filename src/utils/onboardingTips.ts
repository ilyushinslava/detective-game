import { useCallback, useEffect, useState } from "react";
import { safeLocalStorage } from "./storage";
import type { Language } from "../i18n/types";

export type OnboardingTipId = "role_hold_peek" | "line_up_categories";

export const ONBOARDING_TIP_KEYS: Record<OnboardingTipId, string> = {
  role_hold_peek: "prime_suspect_onboarding_tip_role_hold_v1",
  line_up_categories: "prime_suspect_onboarding_tip_lineup_v1",
};

export const ONBOARDING_TIP_COPY_BY_LANG: Record<Language, Record<OnboardingTipId, string>> = {
  ru: {
    role_hold_peek: "Удерживайте карточку, чтобы подсмотреть свою личность",
    line_up_categories: "Задавайте вопросы по категориям, чтобы отсекать по половине стола",
  },
  en: {
    role_hold_peek: "Hold the card to peek at your secret identity",
    line_up_categories: "Ask questions by category to eliminate half the board at once",
  },
};

export const ONBOARDING_TIP_COPY: Record<OnboardingTipId, string> = ONBOARDING_TIP_COPY_BY_LANG.ru;

export function getOnboardingTipCopy(tipId: OnboardingTipId, lang: Language = "ru"): string {
  return ONBOARDING_TIP_COPY_BY_LANG[lang]?.[tipId] ?? ONBOARDING_TIP_COPY_BY_LANG.ru[tipId];
}

export function hasSeenOnboardingTip(tipId: OnboardingTipId): boolean {
  return safeLocalStorage.getItem(ONBOARDING_TIP_KEYS[tipId]) === "1";
}

export function markOnboardingTipSeen(tipId: OnboardingTipId): void {
  safeLocalStorage.setItem(ONBOARDING_TIP_KEYS[tipId], "1");
}

export function resetOnboardingTips(): void {
  (Object.keys(ONBOARDING_TIP_KEYS) as OnboardingTipId[]).forEach((tipId) => {
    safeLocalStorage.removeItem(ONBOARDING_TIP_KEYS[tipId]);
  });
}

export function useOnboardingTip(tipId: OnboardingTipId, enabled: boolean) {
  const [isDismissed, setIsDismissed] = useState<boolean>(() =>
    hasSeenOnboardingTip(tipId)
  );

  useEffect(() => {
    if (enabled && !isDismissed && hasSeenOnboardingTip(tipId)) {
      setIsDismissed(true);
    }
  }, [enabled, isDismissed, tipId]);

  const dismiss = useCallback(() => {
    markOnboardingTipSeen(tipId);
    setIsDismissed(true);
  }, [tipId]);

  return {
    isVisible: enabled && !isDismissed,
    dismiss,
  };
}
