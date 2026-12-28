import { localizeEvent } from "../i18n/events";
import { ru } from "../i18n/ru";
import { useTranslation } from "../i18n/context";
import React, { useState } from 'react';
import type { GameState } from '../types/game';
import { ArchiveState } from './ui/ArchiveState';

export type ChronicleEventKind =
  | 'elimination'
  | 'arrest'
  | 'exposure'
  | 'accusation'
  | 'alibi'
  | 'interrogation'
  | 'shift'
  | 'system';

export interface ParsedChronicleEntry {
  kind: ChronicleEventKind;
  kindLabel: string;
  roundTag: string | null;
  body: string;
}

const NON_CHARACTER_PHRASES = new Set([
  'Операция началась',
  'Матч начался',
  'Матч перезапущен',
  'Первый ход',
  'Проверка алиби',
  'Опрос свидетелей',
  'Точное задержание',
  'Победа Закона',
  'Провал конспирации',
  'Смена ряда',
  'Смена колонки',
  'Сдвиг ряда',
  'Сдвиг колонки',
]);

export function parseChronicleEntry(raw: string, g = ru.gameplay): ParsedChronicleEntry {
  const trimmed = raw.trim();
  let roundTag: string | null = null;
  let body = trimmed;

  const roundMatch = trimmed.match(/^(Раунд\s+\d+|Ход\s+\d+)\s*[:—-]?\s*(.*)$/i);
  if (roundMatch) {
    roundTag = roundMatch[1].replace(/\s+/g, ' ');
    body = roundMatch[2]?.trim() || trimmed;
  }

  let kind: ChronicleEventKind = 'system';
  let kindLabel = g.turn;

  if (/разоблач/i.test(body)) {
    kind = 'exposure';
    kindLabel = g.exposure;
  } else if (/обвин/i.test(body) && !/сняты обвинения/i.test(body)) {
    kind = 'accusation';
    kindLabel = g.accusation;
  } else if (/ликвидац|устран|убит|похит|краж|добыч|монет|конспирац|сменил облик|провал/i.test(trimmed)) {
    kind = 'elimination';
    kindLabel = /похит|краж|добыч|монет/i.test(trimmed)
      ? g.theft
      : /конспирац|облик/i.test(trimmed)
        ? g.disguise
        : g.elimination;
  } else if (/алиби|сняты обвинения|оправдан/i.test(trimmed)) {
    kind = 'alibi';
    kindLabel = g.alibi;
  } else if (/опрос|свидетел|радар/i.test(trimmed)) {
    kind = 'interrogation';
    kindLabel = g.interview;
  } else if (/задерж|арест|пойман/i.test(trimmed)) {
    kind = 'arrest';
    kindLabel = g.arrest;
  } else if (/побед/i.test(body)) {
    kindLabel = g.victory;
  } else if (/сдвиг|сдвинул|смена ряда|смена колонки|манёвр|маневр/i.test(trimmed)) {
    kind = 'shift';
    kindLabel = g.shift;
  }

  return { kind, kindLabel, roundTag: roundTag && localizeEvent(roundTag, g), body: localizeEvent(body, g) };
}

const KIND_STYLES: Record<Exclude<ChronicleEventKind, "exposure" | "accusation">, { badge: string; border: string; name: string }> = {
  elimination: {
    badge: 'bg-rose-950/85 text-rose-200 border-rose-500/55',
    border: 'border-l-rose-500',
    name: 'text-rose-100 bg-rose-950/60 border border-rose-500/35',
  },
  arrest: {
    badge: 'bg-blue-950/90 text-blue-200 border-blue-500/60',
    border: 'border-l-blue-500',
    name: 'text-blue-100 bg-blue-950/60 border border-blue-500/35',
  },
  alibi: {
    badge: 'bg-blue-950/85 text-blue-200 border-blue-600/60',
    border: 'border-l-blue-600',
    name: 'text-blue-100 bg-blue-950/55 border border-blue-600/35',
  },
  interrogation: {
    badge: 'bg-blue-950/70 text-blue-300 border-blue-500/45',
    border: 'border-l-blue-400',
    name: 'text-zinc-100 bg-white/[0.08] border border-white/15',
  },
  shift: {
    badge: 'bg-background-panel text-zinc-200 border-white/20',
    border: 'border-l-zinc-400',
    name: 'text-zinc-100 bg-white/[0.08] border border-white/15',
  },
  system: {
    badge: 'bg-background-surface text-zinc-300 border-white/15',
    border: 'border-l-white/20',
    name: 'text-zinc-100 bg-white/[0.08] border border-white/15',
  },
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(
  text: string,
  nameClass: string,
  characterNames?: readonly string[],
): React.ReactNode {
  const knownNames = (characterNames ?? [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 3);

  const pattern = knownNames.length > 0
    ? new RegExp(`(${knownNames.map(escapeRegExp).join('|')})`, 'g')
    : /([А-ЯЁ][а-яё]{2,}\s+[А-ЯЁ][а-яё]{2,})/g;

  const parts = text.split(pattern);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    if (idx % 2 === 1 && !NON_CHARACTER_PHRASES.has(part)) {
      return (
        <strong
          key={idx}
          className={`font-semibold px-1 py-px rounded-neo-badge whitespace-normal break-words ${nameClass}`}
        >
          {part}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function ChronicleEntryRow({
  entry,
  stepNumber,
  characterNames,
  compact = false,
  dense = false,
}: {
  entry: string;
  stepNumber?: number;
  characterNames?: readonly string[];
  compact?: boolean;
  dense?: boolean;
}) {
  const { t } = useTranslation();
  const parsed = parseChronicleEntry(entry, t.gameplay);
  const style = KIND_STYLES[parsed.kind === "exposure" || parsed.kind === "accusation" ? "arrest" : parsed.kind];
  const turnBadge = parsed.roundTag ?? (stepNumber !== undefined ? `#${String(stepNumber).padStart(2, '0')}` : null);

  return (
    <div
      data-chronicle-kind={parsed.kind}
      className={`rounded-neo-card-compact bg-background-main/85 border border-white/10 border-l-2 ${style.border} ${
        dense
          ? 'px-2.5 py-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left'
          : `${compact ? 'px-2.5 py-2' : 'px-3 py-2.5'} flex flex-col gap-1.5 text-left`
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {turnBadge && (
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider tabular-nums px-1.5 py-0.5 rounded-neo-badge bg-background-panel border border-white/15 text-zinc-200 shrink-0">
            {turnBadge}
          </span>
        )}
        <span
          className={`font-display text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-neo-badge border shrink-0 ${style.badge}`}
        >
          {parsed.kindLabel}
        </span>
      </div>
      <p className={`font-sans text-xs sm:text-sm text-zinc-200 ${dense ? 'leading-snug min-w-0' : 'leading-relaxed'} whitespace-normal break-words`}>
        {renderHighlightedText(parsed.body, style.name, characterNames)}
      </p>
    </div>
  );
}

export function summarizeCase(state: Pick<GameState, 'board' | 'log' | 'turnCount'> & {
  turnNumber?: number;
  history?: unknown[];
}) {
  const log = state.log ?? [];
  const events = log.filter(entry => entry.trim() &&
    !/^(Операция началась|Раунд \d+|Матч начался|Матч перезапущен)|завершил ход/i.test(entry));
  const significant = /ликвидац|устран|убит|задерж|арест|похит|добыч|монет|разоблач|обвин|побед|пойман|раскры|время истек|сменил облик/i;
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
  const { t: { gameplay: g } } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative w-full max-w-2xl shrink-0">
      <button type="button" ref={buttonRef} aria-expanded={open} onClick={() => setOpen(!open)}
        className="neo-panel w-full min-h-[44px] rounded-neo-control flex items-center justify-between px-4 font-display uppercase tracking-wider text-sm sm:text-lg text-zinc-100 focus-visible:ring-2 focus-visible:ring-blue-600">
        {g.caseTimeline}
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className={open ? 'rotate-180' : ''}>
          <path d="M3 12l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {open && (
        <section aria-label={g.matchSummary} className="neo-panel absolute bottom-full mb-1 w-full max-h-[55dvh] overflow-y-auto overscroll-contain custom-scrollbar rounded-neo-panel bg-background-panel p-2.5 sm:p-3.5 text-left text-sm sm:text-lg text-zinc-100 shadow-neo-tv-panel">
          <div className="flex justify-between gap-2 font-display uppercase pb-1.5 border-b border-white/10">
            <span className="font-mono text-xs sm:text-sm text-blue-200 bg-blue-950/60 border border-blue-500/40 px-2 py-0.5 rounded-neo-badge">{g.turns} {summary.turns}</span>
            <span className="font-mono text-xs sm:text-sm text-zinc-200 bg-background-surface border border-white/15 px-2 py-0.5 rounded-neo-badge">{g.survivors} {summary.survivors}</span>
          </div>
          {summary.events.length === 0 ? (
            <ArchiveState
              compact
              variant="empty"
              title={g.noEntriesYet}
              className="mt-2 py-3"
            />
          ) : (
            <ol className="mt-2 space-y-1.5">
              {summary.events.map((text, i) => (
                <li key={i}>
                  <ChronicleEntryRow entry={text} stepNumber={i + 1} compact dense />
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
