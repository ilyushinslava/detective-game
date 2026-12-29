import { useTranslation } from "../../i18n/context";
import type { TranslationSchema } from "../../i18n/types";
// src/components/duel/DuelQuestionCatalogModal.tsx
import { useState, useMemo } from "react";
import { DUEL_QUESTIONS } from "../../constants/duelQuestions";
import type { DuelCategory } from "../../types/duel";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { ArchiveState } from "../ui/ArchiveState";

interface DuelQuestionCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectQuestion: (questionId: string) => void;
}

function labels(g: TranslationSchema["gameplay"]) {
  return {
    ALL: g.allLabel,
    APPEARANCE: g.appearance,
    CLOTHING: g.clothing,
    ACCESSORIES: g.accessories,
  } satisfies Record<DuelCategory | "ALL", string>;
}

const Icons = {
  Search: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  X: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Check: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-4 h-4">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
};

export const DuelQuestionCatalogModal = ({
  isOpen,
  onClose,
  onSelectQuestion,
}: DuelQuestionCatalogModalProps) => {
  const { t: { gameplay: g } } = useTranslation();
  const CATEGORY_LABELS = labels(g);
  const questions = useMemo(() => DUEL_QUESTIONS.map(q => ({
    ...q, ...g.duelQuestions[q.id as keyof typeof g.duelQuestions],
  })), [g]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<DuelCategory | "ALL">("ALL");
  const [pendingQuestionId, setPendingQuestionId] = useState<string | null>(null);

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return questions.filter((q) => {
      const matchCategory = selectedCategory === "ALL" || q.category === selectedCategory;
      const matchSearch =
        query === "" ||
        q.text.toLowerCase().includes(query) ||
        q.tags.some((tag) => tag.toLowerCase().includes(query));
      return matchCategory && matchSearch;
    });
  }, [questions, searchQuery, selectedCategory]);

  const selectedQuestion = useMemo(() => {
    return questions.find((q) => q.id === pendingQuestionId);
  }, [questions, pendingQuestionId]);

  const handleClose = () => {
    setPendingQuestionId(null);
    setSearchQuery("");
    setSelectedCategory("ALL");
    onClose();
  };

  const handleConfirm = () => {
    if (pendingQuestionId) {
      onSelectQuestion(pendingQuestionId);
      handleClose();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdrop={false}
      scrollable={true}
      maxWidthClassName="max-w-lg"
      overlayClassName="bg-neo-scrim/90 sm:bg-neo-scrim/85 sm:backdrop-blur-md p-2 sm:p-4"
      className="neo-modal-dossier rounded-neo-panel p-3.5 sm:p-5 [@media(max-height:480px)]:p-3 max-h-[calc(100dvh-1rem)] sm:max-h-[85dvh] flex flex-col text-left"
      footer={
        selectedQuestion ? (
          <div className="w-full flex flex-col gap-2 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:items-center [@media(max-height:480px)]:justify-between">
            <div className="min-w-0">
              <span className="text-[11px] font-black text-blue-400 uppercase tracking-widest block mb-0.5 [@media(max-height:480px)]:hidden">
                {g.selectedQuestion}
              </span>
              <span className="text-xs sm:text-sm font-bold text-zinc-100 leading-snug block break-words">
                {selectedQuestion.text}
              </span>
            </div>
            <Button
              variant="law"
              fullWidth
              onClick={handleConfirm}
              className="!h-11 sm:!h-12 min-h-[44px] [@media(max-height:480px)]:w-auto [@media(max-height:480px)]:shrink-0 [@media(max-height:480px)]:px-4 text-xs font-black tracking-widest uppercase"
            >
              {g.confirmQuestion}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col flex-1 min-h-0 [@media(max-height:480px)]:overflow-y-auto [@media(max-height:480px)]:custom-scrollbar">
        {/* Header */}
        <div className="flex items-center justify-between mb-3 [@media(max-height:480px)]:mb-2 shrink-0">
          <h2 className="text-base sm:text-lg font-black uppercase tracking-widest text-zinc-100">
            {g.questionCatalog}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={g.close}
            className="text-zinc-400 hover:text-zinc-200 transition cursor-pointer min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-neo-control touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <Icons.X />
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative mb-3 [@media(max-height:480px)]:mb-2 shrink-0">
          <div className="absolute inset-y-0 left-3 flex items-center text-zinc-500 pointer-events-none">
            <Icons.Search />
          </div>
          <Input
            type="text"
            placeholder={g.searchTextOrTags}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-background-surface/90 pl-10 pr-10 py-2.5 [@media(max-height:480px)]:py-2 text-zinc-200 focus:ring-1 focus:ring-blue-500/30 shadow-inner"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={g.clearSearch}
              className="absolute inset-y-0 right-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-neo-control text-zinc-400 hover:text-zinc-200 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <Icons.X />
            </button>
          )}
        </div>

        {/* Categories */}
        <div className="flex flex-wrap [@media(max-height:480px)]:flex-nowrap [@media(max-height:480px)]:overflow-x-auto gap-1.5 sm:gap-2 pb-2 mb-2 [@media(max-height:480px)]:pb-1.5 [@media(max-height:480px)]:mb-1.5 shrink-0 custom-scrollbar">
          {(["ALL", "APPEARANCE", "CLOTHING", "ACCESSORIES"] as const).map((cat) => {
            const isActive = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[44px] px-3 sm:px-3.5 py-2 rounded-neo-control text-[11px] font-black uppercase tracking-widest whitespace-nowrap shrink-0 transition border cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                  isActive
                    ? "bg-blue-950/60 border-blue-500/50 text-blue-200 shadow-neo-law"
                    : "bg-background-surface/70 border-white/10 text-zinc-400 hover:text-zinc-200 hover:border-white/25"
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>

        {/* Question List */}
        <div className="flex-1 overflow-y-auto [@media(max-height:480px)]:overflow-visible custom-scrollbar pr-1 min-h-0">
          {filteredQuestions.length === 0 ? (
            <ArchiveState
              compact
              variant="empty"
              tone="neutral"
              title={g.noQuestionsFound}
              description={g.tryADifferentSearchOrCategory}
            />
          ) : (
            <div className="flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {filteredQuestions.map((q) => {
                const isSelected = pendingQuestionId === q.id;
                return (
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    key={q.id}
                    onClick={() => setPendingQuestionId(q.id)}
                    className={`w-full text-left flex min-h-[44px] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/70 ${
                      isSelected
                        ? "bg-blue-950/35 border-l-2 border-l-blue-500"
                        : "border-l-2 border-l-transparent hover:bg-white/[0.03]"
                    }`}
                  >
                    <span className="flex-1 py-3 px-3 flex flex-col gap-1.5 min-w-0">
                      <span className="flex items-start justify-between gap-3">
                        <span className={`text-sm font-bold leading-snug ${isSelected ? "text-blue-100" : "text-zinc-200"}`}>
                          {q.text}
                        </span>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-blue-500 text-zinc-950 flex items-center justify-center shrink-0 shadow-neo-law">
                            <Icons.Check />
                          </span>
                        )}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-black uppercase tracking-widest text-zinc-300 bg-background-main px-2 py-0.5 rounded-neo-badge border border-white/15">
                          {CATEGORY_LABELS[q.category]}
                        </span>
                        {q.tags.map((tag) => (
                          <span key={tag} className="text-[11px] font-mono text-zinc-400 uppercase">
                            #{tag}
                          </span>
                        ))}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
