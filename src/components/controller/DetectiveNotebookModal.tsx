import { useTranslation } from "../../i18n/context";
import React, { useState, useMemo } from 'react';
import type { Character, GameModeType } from '../../types/game';
import {
  getCardNameTextClass,
  getOfficialStatusBadge,
  isCharacterTargetVictim,
  resolveCardVisualState,
} from '../character';
import { useDetectiveNotebook, type CharacterNoteStatus } from '../../hooks/useDetectiveNotebook';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { ArchiveState } from '../ui/ArchiveState';
import { triggerHaptic } from '../../utils/haptics';

export type NotebookFilter = 'ALL' | 'SUSPECT' | 'CLEARED';

export interface DetectiveNotebookModalProps {
  isOpen: boolean;
  onClose: () => void;
  characters: Character[];
  mode?: GameModeType;
  victimList?: string[];
  uniformedOfficers?: string[];
  marks?: Record<string, CharacterNoteStatus>;
  notes?: string;
  sessionKey?: string;
  role?: string;
  onCycleMark?: (characterId: string) => void;
  onSetMark?: (characterId: string, status: CharacterNoteStatus) => void;
  onSetNotesText?: (notes: string) => void;
  onUpdateNote?: (notes: string) => void;
  onClearNotebook?: () => void;
  onClear?: () => void;
  characterImages?: Record<string, { default: string }>;
}

const Icons = {
  Close: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Book: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 text-blue-400">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  ),
  Check: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-3.5 h-3.5 text-blue-400">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  Alert: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-3.5 h-3.5 text-rose-500">
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ),
};

export const DetectiveNotebookModal: React.FC<DetectiveNotebookModalProps> = ({
  isOpen,
  onClose,
  characters,
  mode = 'MANIAC_VS_OPERATIVE',
  victimList,
  uniformedOfficers,
  marks,
  notes,
  sessionKey,
  role,
  onCycleMark,
  onSetNotesText,
  onUpdateNote,
  onClearNotebook,
  onClear,
  characterImages,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [filter, setFilter] = useState<NotebookFilter>('ALL');

  // Локальный фоллбэк на SSOT-хук, если пропсы отметок не переданы снаружи
  const fallbackSessionKey = useMemo(() => {
    return characters.length > 0
      ? `chars_${characters.map((c) => c.id).slice(0, 3).join('_')}`
      : 'default';
  }, [characters]);

  const internalNotebook = useDetectiveNotebook(sessionKey || fallbackSessionKey, role);

  if (!isOpen) return null;

  const activeMarks = marks ?? internalNotebook.marks;
  const activeNotes = notes ?? internalNotebook.notes;

  const handleCycleMark = (characterId: string) => {
    triggerHaptic('light');
    if (onCycleMark) {
      onCycleMark(characterId);
    } else {
      internalNotebook.cycleMark(characterId);
    }
  };

  const handleSetNotesText = (text: string) => {
    if (onSetNotesText) {
      onSetNotesText(text);
    } else if (onUpdateNote) {
      onUpdateNote(text);
    } else {
      internalNotebook.setNotesText(text);
    }
  };

  const handleClear = () => {
    triggerHaptic('medium');
    if (onClearNotebook) {
      onClearNotebook();
    } else if (onClear) {
      onClear();
    } else {
      internalNotebook.clearNotebook();
    }
  };

  const clearedCount = Object.values(activeMarks).filter((m) => m === 'CLEARED').length;
  const suspectCount = Object.values(activeMarks).filter((m) => m === 'SUSPECT').length;

  const filteredCharacters = characters.filter((char) => {
    if (filter === 'SUSPECT') return activeMarks[char.id] === 'SUSPECT';
    if (filter === 'CLEARED') return activeMarks[char.id] === 'CLEARED';
    return true;
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="sheet"
      scrollable={true}
      maxWidthClassName="max-w-lg"
      overlayClassName="bg-neo-scrim/90 font-sans"
      className="max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] rounded-t-3xl sm:rounded-3xl p-0 flex flex-col overflow-hidden text-left"
    >
        {/* Шапка блокнота */}
        <div className="p-3.5 sm:p-5 [@media(max-height:480px)]:py-2.5 border-b border-white/10 flex items-center justify-between bg-background-surface/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <Icons.Book />
            <div>
              <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                {g.caseNotebook}
              </h3>
              <p className="text-[11px] text-zinc-400 font-medium [@media(max-height:480px)]:hidden">
                {g.privateNotesOnlyVisibleToYou}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-neo-control bg-background-main/85 border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white transition cursor-pointer touch-manipulation active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            aria-label={g.closeNotebook}
          >
            <Icons.Close />
          </button>
        </div>

        {/* Единая панель фильтров и счётчиков */}
        <div className="px-3 py-2 [@media(max-height:480px)]:py-1.5 bg-background-main/70 border-b border-white/10 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-pressed={filter === 'ALL'}
            onClick={() => {
              triggerHaptic('light');
              setFilter('ALL');
            }}
            className={`flex-1 min-w-0 min-h-[44px] py-1.5 px-1.5 rounded-neo-control text-[11px] font-bold uppercase tracking-tight leading-tight transition cursor-pointer touch-manipulation ${
              filter === 'ALL'
                ? 'bg-white/15 text-white border border-white/25 shadow-sm'
                : 'bg-background-surface/85 text-zinc-400 hover:text-zinc-200 border border-white/10'
            }`}
          >
            {g.all}{characters.length})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'SUSPECT'}
            onClick={() => {
              triggerHaptic('light');
              setFilter('SUSPECT');
            }}
            className={`flex-1 min-w-0 min-h-[44px] py-1.5 px-1.5 rounded-neo-control text-[11px] font-bold uppercase tracking-tight leading-tight transition cursor-pointer touch-manipulation ${
              filter === 'SUSPECT'
                ? 'bg-rose-950/90 text-rose-300 border border-rose-500/60 shadow-sm'
                : 'bg-background-surface/85 text-zinc-400 hover:text-rose-300 border border-white/10'
            }`}
          >
            {g.suspects}{suspectCount})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'CLEARED'}
            onClick={() => {
              triggerHaptic('light');
              setFilter('CLEARED');
            }}
            className={`flex-1 min-w-0 min-h-[44px] py-1.5 px-1.5 rounded-neo-control text-[11px] font-bold uppercase tracking-tight leading-tight transition cursor-pointer touch-manipulation ${
              filter === 'CLEARED'
                ? 'bg-blue-950/90 text-blue-300 border border-blue-500/60 shadow-sm'
                : 'bg-background-surface/85 text-zinc-400 hover:text-blue-300 border border-white/10'
            }`}
          >
            {g.innocent}{clearedCount})
          </button>
        </div>

        {/* Скроллируемая область: список персонажей и текстовое поле */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 sm:p-4 [@media(max-height:480px)]:p-2.5 space-y-3 sm:space-y-4">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                {g.characters}
              </span>
              <span className="text-[11px] text-zinc-500 font-normal">
                {g.tapToCycle}
              </span>
            </div>

            {filteredCharacters.length === 0 ? (
              <ArchiveState
                compact
                variant="empty"
                tone={filter === 'SUSPECT' ? 'threat' : filter === 'CLEARED' ? 'law' : 'neutral'}
                title={
                  filter === 'SUSPECT'
                    ? g.noSuspects
                    : filter === 'CLEARED'
                      ? g.noAlibisMarked
                      : g.noEntriesYet
                }
                description={
                  filter === 'SUSPECT'
                    ? g.tapACharacterUnderAllToMark
                    : filter === 'CLEARED'
                      ? g.markClearedCharactersToNarrowTheSearch
                      : g.charactersWillAppearWhenTheMatchStarts
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredCharacters.map((char) => {
                  const mark = activeMarks[char.id] || 'NEUTRAL';
                  const isCleared = mark === 'CLEARED';
                  const isSuspect = mark === 'SUSPECT';
                  const isTargetVictim = isCharacterTargetVictim(char.id, mode, victimList);
                  const isUniformedOfficer = Boolean(uniformedOfficers?.includes(char.id));
                  const visual = resolveCardVisualState(char, mode, { isTargetVictim });
                  const officialBadge = getOfficialStatusBadge(visual, {
                    exposed: g.exposed,
                    arrested: g.arrested,
                    killed: g.killed,
                    alibi: g.alibi,
                  });

                  const imgAsset =
                    characterImages?.[`./assets/characters/${char.id}.webp`]?.default ||
                    characterImages?.[`../assets/characters/${char.id}.webp`]?.default;

                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => handleCycleMark(char.id)}
                      className={`neo-dossier-folder w-full p-2.5 text-left items-center justify-between cursor-pointer active:scale-[0.98] ${
                        isCleared
                          ? 'neo-dossier-folder--law'
                          : isSuspect
                            ? 'neo-dossier-folder--threat'
                            : visual.status === 'killed' || visual.status === 'exposed' || visual.status === 'target'
                              ? 'neo-dossier-folder--threat'
                              : visual.status === 'alibi'
                                ? 'neo-dossier-folder--law'
                                : 'hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {imgAsset ? (
                          <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 border border-white/10 relative">
                            <img
                              src={imgAsset}
                              alt={char.name}
                              loading="lazy"
                              decoding="async"
                              className={`w-full h-full object-cover ${
                                visual.isDead
                                  ? 'grayscale brightness-50 opacity-75'
                                  : isCleared
                                    ? 'grayscale opacity-60'
                                    : ''
                              }`}
                            />
                          </div>
                        ) : (
                          <span className="font-mono text-xs font-bold text-zinc-400 shrink-0">
                            #{char.id.replace('c', '').padStart(2, '0')}
                          </span>
                        )}
                        <span
                          className={`text-xs font-bold leading-tight ${
                            visual.status !== 'active'
                              ? getCardNameTextClass(visual)
                              : isCleared
                                ? 'text-blue-200 line-through'
                                : isSuspect
                                  ? 'text-rose-200'
                                  : 'text-zinc-200'
                          }`}
                        >
                          {char.name}
                        </span>
                      </div>

                      <div className="shrink-0 ml-2 flex items-center gap-1">
                        {isUniformedOfficer && visual.active && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-950/90 border border-blue-500/60 text-[11px] font-bold uppercase text-blue-300">
                            {g.patrol}
                          </span>
                        )}
                        {officialBadge && (
                          <span
                            data-stamp-variant={officialBadge.variant}
                            className={`px-1.5 py-0.5 rounded-lg border text-[11px] font-bold uppercase ${officialBadge.className}`}
                          >
                            {officialBadge.label}
                          </span>
                        )}
                        {isCleared && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-900/60 border border-blue-500/50 text-[11px] font-bold text-blue-200">
                            <Icons.Check />
                            {g.innocentLabel}
                          </span>
                        )}
                        {isSuspect && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-900/60 border border-rose-500/50 text-[11px] font-bold text-rose-200">
                            <Icons.Alert />
                            {g.suspect}
                          </span>
                        )}
                        {!isCleared && !isSuspect && !officialBadge && (
                          <span className="px-2 py-0.5 rounded-lg bg-background-main/85 text-[11px] font-medium text-zinc-400 border border-white/10">
                            {g.unmarked}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Личные текстовые заметки */}
          <div className="pt-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              {g.privateNotesAndTheories}
            </label>
            <Textarea
              value={activeNotes}
              onChange={(e) => handleSetNotesText(e.target.value)}
              placeholder={g.recordSuspectsExcludedRowsAlibisOrTheories}
              rows={3}
              className="p-3 rounded-xl bg-background-surface/90 text-base [@media(hover:hover)_and_(pointer:fine)]:text-xs placeholder-zinc-500 resize-none font-sans custom-scrollbar"
            />
          </div>
        </div>

        {/* Подвал блокнота */}
        <div className="neo-dossier-perforation p-3 sm:p-4 [@media(max-height:480px)]:py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-background-surface/80 flex items-center justify-between gap-2 shrink-0">
          <Button
            variant="ghost"
            onClick={handleClear}
            className="min-h-[44px] px-3 text-xs text-zinc-400 hover:text-zinc-200 transition font-medium"
          >
            {g.clearAllMarks}
          </Button>
          <Button
            variant="primary-info"
            onClick={onClose}
            className="min-h-[44px] px-5 text-xs font-bold uppercase tracking-wider"
          >
            {g.done}
          </Button>
        </div>
    </Modal>
  );
};
