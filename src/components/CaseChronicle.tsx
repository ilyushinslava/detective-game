import React, { useState } from 'react';
import type { GameState } from '../types/game';
import { ArchiveState } from './ui/ArchiveState';

export function summarizeCase(state: Pick<GameState, 'board' | 'log' | 'turnCount'> & {
  turnNumber?: number;
  history?: unknown[];
}) {
  const log = state.log ?? [];
  const events = log.filter(entry => entry.trim() &&
    !/^(Операция началась|Раунд \d+|Матч начался|Матч перезапущен)|завершил ход/i.test(entry));
  const significant = /ликвидац|устран|убит|задерж|арест|похит|добыч|разоблач|обвин|побед|пойман|раскры|время истек|сменил облик/i;
  const selected = events.map((text, index) => ({ text, index }))
    .sort((a, b) => Number(significant.test(b.text)) - Number(significant.test(a.text)) || b.index - a.index)
    .slice(0, 4)
    .sort((a, b) => a.index - b.index);

  return {
    turns: state.turnCount ?? state.turnNumber ?? state.history?.length ?? Math.max(1, Math.floor(log.length / 2)),
    survivors: state.board.flat().filter(card => card.isAlive).length,
    events: selected.map(event => event.text),
  };
}

export type CaseSummary = ReturnType<typeof summarizeCase>;

export function CaseChronicle({ summary, buttonRef }: {
  summary: CaseSummary;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative w-full max-w-2xl shrink-0">
      <button type="button" ref={buttonRef} aria-expanded={open} onClick={() => setOpen(!open)}
        className="neo-panel w-full min-h-[44px] rounded-neo-control flex items-center justify-between px-4 font-display uppercase tracking-wider text-sm sm:text-lg text-zinc-100 focus-visible:ring-2 focus-visible:ring-blue-600">
        Хроника дела
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className={open ? 'rotate-180' : ''}>
          <path d="M3 12l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {open && (
        <section aria-label="Итоги партии" className="neo-panel absolute bottom-full mb-1 w-full max-h-[45dvh] overflow-y-auto rounded-neo-panel bg-background-panel p-3 sm:p-5 text-left text-sm sm:text-lg text-zinc-100 shadow-neo-tv-panel">
          <div className="flex justify-between gap-2 font-display uppercase">
            <span>Ходов {summary.turns}</span><span>Выжило {summary.survivors}</span>
          </div>
          {summary.events.length === 0 ? (
            <ArchiveState
              compact
              variant="empty"
              title="Записей пока нет"
              className="mt-2 py-3"
            />
          ) : (
            <ol className="mt-2 divide-y divide-white/10">
              {summary.events.map((text, i) => <li className="py-1 break-words" key={i}>{text}</li>)}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
