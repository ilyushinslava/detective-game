import React from "react";
import { Icons } from "../ui/Icons";

export interface ModeCardProps {
  title: string;
  description: string;
  actionText: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  onClick: () => void;
  variant?: "pve" | "pvp" | "tv" | "online";
  wide?: boolean;
  className?: string;
}

const VARIANT_STYLES = {
  pve: {
    folder: "neo-dossier-folder--law",
    borderHover: "hover:border-blue-500/65",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-blue-300 group-hover:text-blue-200",
    actionHover: "group-hover:border-blue-400/45 group-hover:bg-blue-600/15",
    textHover: "group-hover:text-white",
  },
  pvp: {
    folder: "neo-dossier-folder--law",
    borderHover: "hover:border-blue-500/65",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-blue-300 group-hover:text-blue-200",
    actionHover: "group-hover:border-blue-400/45 group-hover:bg-blue-600/15",
    textHover: "group-hover:text-white",
  },
  tv: {
    folder: "neo-dossier-folder--neutral",
    borderHover: "hover:border-zinc-400/50",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-zinc-300 group-hover:text-white",
    actionHover: "group-hover:border-white/25 group-hover:bg-white/[0.08]",
    textHover: "group-hover:text-white",
  },
  online: {
    folder: "neo-dossier-folder--law",
    borderHover: "hover:border-blue-500/65",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-blue-300 group-hover:text-blue-200",
    actionHover: "group-hover:border-blue-400/45 group-hover:bg-blue-600/15",
    textHover: "group-hover:text-white",
  },
};

export const ModeCard: React.FC<ModeCardProps> = ({
  title,
  description,
  actionText,
  icon,
  badge,
  onClick,
  variant = "pve",
  wide = false,
  className = "",
}) => {
  const styles = VARIANT_STYLES[variant];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`${wide ? "w-full" : ""} neo-dossier-folder ${styles.folder} ${styles.borderHover} hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main ${styles.focusRing} ${className}`}
    >
      <div aria-hidden="true" className="neo-dossier-folder-spine" />
      <div className="neo-dossier-stub w-11 xl:w-12 px-1">
        <div className={`flex items-center justify-center ${styles.iconColor} transition-colors`}>
          {icon}
        </div>
      </div>

      {wide ? (
        <div className="relative z-10 flex-1 min-w-0 px-3.5 py-3 xl:px-4 xl:py-3.5 flex items-center justify-between gap-3">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className={`font-display font-black text-base xl:text-lg text-white uppercase tracking-tight whitespace-normal leading-tight ${styles.textHover} transition`}>
                {title}
              </h3>
              {badge}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 leading-snug whitespace-normal">
              {description}
            </p>
          </div>

          <div className={`min-h-[40px] px-3.5 rounded-neo-control bg-white/[0.04] border border-white/10 ${styles.actionHover} flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-zinc-200 ${styles.textHover} transition-colors shrink-0`}>
            <span>{actionText}</span>
            <Icons.ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-w-0 p-4 flex flex-col justify-between gap-4">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className={`font-display font-black text-base xl:text-lg text-white uppercase tracking-tight whitespace-normal leading-tight ${styles.textHover} transition`}>
                {title}
              </h3>
              {badge}
            </div>
            <p className="text-xs text-zinc-400 mt-1 leading-snug whitespace-normal">
              {description}
            </p>
          </div>

          <div className={`h-11 xl:h-12 px-3.5 rounded-neo-control bg-white/[0.04] border border-white/10 ${styles.actionHover} flex items-center justify-between text-xs font-display font-bold uppercase tracking-wider text-zinc-200 ${styles.textHover} transition-colors shrink-0 w-full`}>
            <span>{actionText}</span>
            <Icons.ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      )}
    </button>
  );
};
