import { useEffect, useRef, useState } from 'react';
import type { GameModeType } from '../../types/game';
import { soundManager } from '../../utils/audio';

const ROUND_EVIDENCE_POOL: Record<GameModeType, string[]> = {
  MANIAC_VS_OPERATIVE: [
    'Камера у чёрного входа зафиксировала силуэт в длинном плаще. На брусчатке осталась пуговица с медным кантом.',
    'В переулке за телефонной будкой обнаружен свежий отпечаток подошвы и обрывок маршрутной квитанции.',
    'Диспетчерская сообщила о коротком замыкании фонарей ровно за минуту до перемещения в квартале.',
    'Свидетель из ночной аптеки заметил человека, сверявшего список адресов под козырьком подъезда.',
    'Криминалисты сняли частицы уличной глины у пожарной лестницы — подозреваемый меняет позицию в толпе.',
  ],
  THIEF_HUNT: [
    'Сейфовый датчик зафиксировал магнитный импульс рядом с витриной. Оцепление стягивается к перекрёстку.',
    'На водосточной трубе найдены волокна замшевых перчаток — грабитель уходит через соседние дворы.',
    'Патрульный экипаж обнаружил сброшенный футляр от монет в двух кварталах от центральной площади.',
    'Камера ломбарда засекла поспешную смену верхней одежды в проходной арке.',
  ],
  SECRET_SERVICE: [
    'Пеленгатор перехватил короткую шифрограмму на резервной частоте дипломатического квартала.',
    'В камере хранения вокзала оставлен пустой дипломат с двойным дном и следами микроплёнки.',
    'Наружное наблюдение зафиксировало тайную закладку под скамьёй у северного сквера.',
    'Служба безопасности обнаружила поддельный пропуск с печатью закрытого сектора.',
  ],
  LINE_UP: [
    'Показания ключевого свидетеля сузили круг примет: подозреваемый избегает прямого света прожекторов.',
    'Сличение архивных карточек выявило несовпадение в заявленном маршруте подозреваемого.',
    'Эксперт-физиономист отметил характерную деталь одежды на снимке с дорожной камеры.',
  ],
};

interface TvRoundEvidenceProps {
  mode?: GameModeType;
  roundNumber: number;
  isKillerTurn: boolean;
}

export function TvRoundEvidence({
  mode = 'MANIAC_VS_OPERATIVE',
  roundNumber,
  isKillerTurn,
}: TvRoundEvidenceProps) {
  const [isOpen, setIsOpen] = useState(false);
  const previousRound = useRef(roundNumber);

  useEffect(() => {
    if (roundNumber !== previousRound.current) {
      previousRound.current = roundNumber;
      setIsOpen(roundNumber > 1);
    }
  }, [roundNumber]);

  const pool = ROUND_EVIDENCE_POOL[mode] || ROUND_EVIDENCE_POOL.MANIAC_VS_OPERATIVE;
  const evidence = pool[(roundNumber - 1 + Number(!isKillerTurn)) % pool.length];

  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid="tv-evidence-envelope"
      aria-expanded={isOpen}
      onClick={() => {
        soundManager.play('click');
        setIsOpen((open) => !open);
      }}
      className={`neo-card w-full text-left rounded-neo-panel p-2.5 sm:p-3 shrink-0 cursor-pointer transition-[filter,border-color] hover:brightness-105 ${
        isOpen ? 'envelope-open' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-100">
          <span className="font-display">Улика раунда</span>
          <span className="font-mono text-zinc-300">#{roundNumber}</span>
        </span>
        <span className="font-mono text-xs px-2 py-0.5 rounded-neo-card-compact border border-blue-500/50 bg-blue-950/80 text-blue-200 font-bold">
          {isOpen ? 'Свернуть' : 'Вскрыть'}
        </span>
      </div>
      <div className="relative mt-2 rounded-neo-control bg-background-surface border border-white/15 pt-5 overflow-hidden">
        <div
          aria-hidden="true"
          className="envelope-flap absolute inset-x-0 top-0 h-5 bg-background-panel border-b border-white/15 rounded-t-neo-control flex items-center justify-center z-20"
        >
          <span className="w-4 h-4 rounded-full bg-rose-800 border border-rose-300/60 shadow flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-200/90" />
          </span>
        </div>
        {isOpen && (
          <p data-testid="tv-evidence-text" className="evidence-slip max-h-10 overflow-y-auto custom-scrollbar sm:max-h-none px-1.5 sm:px-3 pb-1 text-xs sm:text-sm font-sans font-medium text-zinc-200 leading-snug break-words">
            {evidence}
          </p>
        )}
      </div>
    </button>
  );
}
