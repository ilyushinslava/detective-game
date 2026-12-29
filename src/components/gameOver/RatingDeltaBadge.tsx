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
    <div className="game-over-rating flex flex-col gap-0.5 min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
        {label}
      </span>
      <div className="flex items-baseline gap-1.5 font-mono text-sm sm:text-base font-bold text-white tabular-nums">
        <span>{rating}</span>
        {ratingDelta !== undefined && (
          <span className={`text-xs font-bold tabular-nums ${ratingDelta >= 0 ? 'text-blue-400' : 'text-rose-400'}`}>
            ({ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta})
          </span>
        )}
      </div>
    </div>
  );
};
