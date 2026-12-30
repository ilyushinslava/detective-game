import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import type { Language, I18nContextType } from './types';
import { ru } from './ru';
import { en } from './en';
import { safeLocalStorage } from '../utils/storage';
import { getCurrentLanguage } from './lang';

export { getCurrentLanguage };

export const I18nContext = createContext<I18nContextType | undefined>(undefined);

const translations = { ru, en };

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => getCurrentLanguage());

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = useCallback((newLang: Language) => {
    setLangState(newLang);
    safeLocalStorage.setItem('crime_city_lang', newLang);
  }, []);

  const contextValue = useMemo<I18nContextType>(() => ({
    lang,
    setLang,
    t: translations[lang],
  }), [lang, setLang]);

  return (
    <I18nContext.Provider value={contextValue}>
      {children}
    </I18nContext.Provider>
  );
};

export const useTranslation = (): I18nContextType => {
  const context = useContext(I18nContext);
  if (!context) {
    return {
      lang: 'ru',
      setLang: () => {},
      t: ru,
    };
  }
  return context;
};

// Алиас для поддержки именования useLanguage
export const useLanguage = useTranslation;
