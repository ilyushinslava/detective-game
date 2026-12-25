import type { Character } from "../types/game";
import { useTranslation } from "../i18n/context";
import { getCharacterName } from "../i18n/characterNames";
import { GameBoard } from "./GameBoard";

interface Props {
  board: Character[][];
  id: string;
  onConfirm: (id: string) => void;
}

export function CardPositionPreview({ board, id, onConfirm }: Props) {
  const { lang, t } = useTranslation();
  const card = board.flat().find(c => c.id === id);
  if (!card) return null;

  return (
    <div className="flex items-center justify-center gap-3 pb-3 shrink-0">
      {/* Повторяем текущее поле без стрелок и обработчиков хода. */}
      <div ref={node => { if (node) node.inert = true; }} aria-hidden="true" data-testid="card-position" data-card-id={id}
        className="pointer-events-none shrink-0 aspect-square w-[min(48vw,31dvh,18rem)] [&_.character-name-plate]:hidden [&_.character-number]:hidden">
        <GameBoard mode="LINE_UP" board={board} selectedCharacterId={id}
          lastShift={null} isModalOpen isHumanTurn={false} dimUnreachableCells onShift={() => {}} />
      </div>
      <div className="flex flex-col gap-2 min-w-0 max-w-48">
        <span aria-live="polite" className="font-display text-sm text-white break-words">
          {getCharacterName(card, lang)}
        </span>
        <button type="button" className="neo-button-primary rounded-neo-control min-h-11 px-2 text-xs font-bold text-white"
          onClick={() => onConfirm(id)}>
          {t.modesList.select}
        </button>
      </div>
    </div>
  );
}
