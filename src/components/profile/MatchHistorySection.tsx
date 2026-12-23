import React from 'react';
import type { MatchHistoryEntry } from '../../types/profile';
import { getRoleName } from '../../constants/gameMeta';
import { Badge } from '../ui/Badge';
import { ArchiveState } from '../ui/ArchiveState';
import { ProfileIcons } from './ProfileIcons';
import { useTranslation } from '../../i18n/context';

export interface MatchHistorySectionProps {
  recentMatches?: MatchHistoryEntry[];
  getModeLabel: (mode?: string) => string;
  formatDuration: (seconds: number) => string;
  translations: {
    recentMatches: string;
    gamesUnit: string;
    emptyHistory: string;
    rolePrefix: string;
    detective: string;
    maniac: string;
    win: string;
    loss: string;
    draw?: string;
  };
}

export const MatchHistorySection: React.FC<MatchHistorySectionProps> = ({
  recentMatches,
  getModeLabel,
  formatDuration,
  translations: p,
}) => {
  const { t, lang } = useTranslation();

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {recentMatches && recentMatches.length > 0 && (
        <div className="flex items-center justify-end border-b border-white/10 pb-2 shrink-0">
          <span className="text-[11px] font-mono text-zinc-400 uppercase">
            {recentMatches.length} {p.gamesUnit}
          </span>
        </div>
      )}

      {recentMatches && recentMatches.length > 0 ? (
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2 overflow-y-auto pr-1 custom-scrollbar">
          {recentMatches.slice(0, 10).map((match: MatchHistoryEntry, idx: number) => {
            const isWin = match.isWinner;
            const isDraw = match.outcome === "draw";
            const roleLabel = match.mode
              ? getRoleName(match.mode, match.role === 'DETECTIVE' ? 'DETECTIVE' : 'KILLER', lang)
              : match.role === 'DETECTIVE'
                ? p.detective
                : p.maniac;
            return (
              <div
                key={match.id || `match_${idx}`}
                className={`neo-dossier-folder items-center justify-between p-2 sm:p-2.5 shrink-0 ${
                  isDraw
                    ? ''
                    : isWin
                    ? 'neo-dossier-folder--law'
                    : 'neo-dossier-folder--threat'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-1.5 h-6 rounded-full shrink-0 ${
                      isDraw ? 'bg-zinc-500' : isWin ? 'bg-blue-600' : 'bg-rose-600'
                    }`}
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-black uppercase tracking-wide text-zinc-200 leading-tight">
                      {getModeLabel(match.mode)}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                      <span>{p.rolePrefix} {roleLabel}</span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <ProfileIcons.Clock />
                        {formatDuration(match.durationSeconds || 120)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-mono font-black ${isWin ? 'text-blue-300' : 'text-zinc-400'}`}>
                    {match.mmrDelta > 0 ? `+${match.mmrDelta}` : match.mmrDelta}
                  </span>
                  <Badge variant={isDraw ? "neutral" : isWin ? "success" : "threat"}>
                    {isDraw ? p.draw : isWin ? p.win : p.loss}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <ArchiveState
          compact
          variant="empty"
          title={t.profile.emptyHistoryTitle}
          description={p.emptyHistory}
          icon={<ProfileIcons.Shield />}
          className="flex-1 min-h-[140px]"
        />
      )}
    </div>
  );
};
