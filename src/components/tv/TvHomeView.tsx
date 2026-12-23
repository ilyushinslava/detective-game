import { useTranslation } from "../../i18n/context";
import React, { useEffect } from 'react';
import { GAME_TITLE } from '../../constants/gameMeta';
import { soundManager } from '../../utils/audio';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';

export interface TvHomeViewProps {
  onCreateRoom: () => void;
}

export const TvHomeView: React.FC<TvHomeViewProps> = ({ onCreateRoom }) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  useSpatialNavigation({ initialFocusSelector: '[data-tv-home-btn="true"]' });

  useEffect(() => {
    soundManager.startTvAmbient();
    return () => {
      soundManager.stopTvAmbient();
    };
  }, []);

  const handleCreate = () => {
    soundManager.play('confirm');
    onCreateRoom();
  };

  return (
    <div className="tv-root fixed inset-0 z-50 flex flex-col justify-between bg-background-main text-white select-none p-10 lg:p-16 overflow-hidden font-sans">
      {/* Кинематографичный многослойный градиент: от темно-бордового/винного к глубокому угольному */}
      <div aria-hidden="true" className="absolute inset-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />

      {/* Верхний лаконичный статус-бар */}
      <div className="relative z-10 flex items-center justify-between border-b border-border-subtle pb-6">
        <div className="neo-clearance-tag neo-clearance-tag--threat pr-4">
          <div className="neo-clearance-spine" />
          <div className="flex items-center gap-3 px-4 py-2">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)]" />
            <span className="text-xs lg:text-sm font-display font-bold uppercase tracking-[0.3em] text-white/85">
              TV PARTY EDITION
            </span>
          </div>
        </div>
      </div>

      {/* Центральный блок: Монументальный консольный логотип и сочный рубиновый CTA */}
      <div className="relative z-10 my-auto flex flex-col items-center text-center max-w-4xl mx-auto space-y-12">
        <div className="space-y-4">
          <div className="text-rose-200/60 tracking-[0.45em] font-light text-xs lg:text-sm uppercase">
            {g.aDetectiveStrategyPartyGame}
          </div>
          <h1 className="text-7xl lg:text-9xl font-display font-black uppercase tracking-tight text-white drop-shadow-[0_15px_40px_rgba(0,0,0,0.95)]">
            {GAME_TITLE[lang]}
          </h1>
          <p className="text-lg lg:text-xl font-sans font-light text-white/60 max-w-2xl mx-auto leading-relaxed">
            {g.anInteractiveBattleOfDetectivesSpiesAnd}
          </p>
        </div>

        {/* Сочный рубиновый CTA-элемент с градиентом, внутренней тенью и объемным свечением */}
        <div className="w-full max-w-md">
          <button
            type="button"
            data-tv-home-btn="true"
            tabIndex={0}
            onClick={handleCreate}
            className="w-full py-5 px-8 rounded-2xl bg-gradient-to-r from-rose-700 via-rose-700 to-rose-800 hover:from-rose-600 hover:via-rose-600 hover:to-rose-700 border border-rose-400/40 text-white font-display font-black text-xl lg:text-2xl uppercase tracking-wider transition-[transform,background-color,border-color,box-shadow] duration-300 cursor-pointer shadow-[0_12px_35px_rgba(225,29,72,0.4),inset_0_1px_1px_rgba(255,255,255,0.4)] active:scale-95 focus:outline-none focus:scale-105 focus:border-white focus:bg-gradient-to-r focus:from-rose-600 focus:via-rose-500 focus:to-rose-600 focus:shadow-[0_0_50px_rgba(244,63,94,0.65),inset_0_0_25px_rgba(255,255,255,0.35)]"
          >
            <span className="drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]">{g.createRoom}</span>
          </button>
        </div>
      </div>

      {/* Нижняя лаконичная полоса */}
      <div className="neo-dossier-perforation relative z-10 flex items-center justify-between pt-6 text-xs text-white/40 font-mono">
        <div>{GAME_TITLE.en.toUpperCase()} • CONSOLE CLIENT</div>
        <div>PRESS [ENTER] TO START</div>
      </div>
    </div>
  );
};
