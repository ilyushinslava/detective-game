import React from 'react';

export interface RatingDeltaBadgeProps {
  label: string;
  rating?: number;
  ratingDelta?: number;
}

export const RatingDeltaBadge: React.FC<RatingDeltaBadgeProps> = ({
  label,
  rating,
  ratingDelta,
}) => {
  if (rating === undefined) return null;

  return (
    <div className="game-over-rating neo-dossier-folder items-center gap-1.5 text-xs font-mono mb-3 px-3 py-1 text-zinc-300">
      <span>{label}</span>
      <span className="font-bold text-white tabular-nums">{rating}</span>
      {ratingDelta !== undefined && (
        <span className={`font-bold tabular-nums ${ratingDelta >= 0 ? 'text-blue-400' : 'text-rose-400'}`}>
          ({ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta})
        </span>
      )}
    </div>
  );
};
