import React from "react";
import { Icons } from "../ui/Icons";

export interface ModeCardProps {
  title: string;
  description: string;
  actionText: string;
  icon: React.ReactNode;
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
    textHover: "group-hover:text-white",
  },
  pvp: {
    folder: "neo-dossier-folder--law",
    borderHover: "hover:border-blue-500/65",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-blue-300 group-hover:text-blue-200",
    textHover: "group-hover:text-white",
  },
  tv: {
    folder: "neo-dossier-folder--neutral",
    borderHover: "hover:border-blue-500/50",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-zinc-300 group-hover:text-blue-200",
    textHover: "group-hover:text-white",
  },
  online: {
    folder: "neo-dossier-folder--law",
    borderHover: "hover:border-blue-500/65",
    focusRing: "focus-visible:ring-blue-400/90 focus-visible:border-blue-400/80",
    iconColor: "text-blue-300 group-hover:text-blue-200",
    textHover: "group-hover:text-white",
  },
};

export const ModeCard: React.FC<ModeCardProps> = ({
  title,
  description,
  actionText,
  icon,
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
        <div className="relative z-10 flex-1 min-w-0 px-3.5 py-3 xl:px-4 xl:py-3.5 flex items-center justify-between gap-4">
          <div className="flex flex-col min-w-0">
            <h3 className={`font-display font-black text-base xl:text-lg text-white uppercase tracking-tight whitespace-normal leading-tight ${styles.textHover} transition`}>
              {title}
            </h3>
            <p className="text-[11px] xl:text-xs text-zinc-400 mt-0.5 leading-snug whitespace-normal">
              {description}
            </p>
          </div>

          <div className={`flex items-center gap-2 text-[11px] xl:text-xs font-sans font-bold uppercase tracking-wider text-zinc-300 ${styles.textHover} transition shrink-0 pl-3 border-l border-dashed border-white/15`}>
            <span>{actionText}</span>
            <Icons.ArrowRight className="w-3.5 h-3.5 xl:w-4 xl:h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-w-0 p-3.5 xl:p-4 flex flex-col justify-between">
          <div className="flex flex-col min-w-0">
            <h3 className={`font-display font-black text-base xl:text-lg text-white uppercase tracking-tight whitespace-normal leading-tight ${styles.textHover} transition`}>
              {title}
            </h3>
            <p className="text-[11px] xl:text-xs text-zinc-400 mt-1 leading-snug whitespace-normal">
              {description}
            </p>
          </div>

          <div className={`pt-2.5 xl:pt-3 border-t border-dashed border-white/15 mt-3 xl:mt-4 flex items-center justify-between text-[11px] xl:text-xs font-sans font-bold uppercase tracking-wider text-zinc-400 ${styles.textHover} transition shrink-0 w-full`}>
            <span>{actionText}</span>
            <Icons.ArrowRight className="w-3.5 h-3.5 xl:w-4 xl:h-4 group-hover:translate-x-1.5 transition-transform" />
          </div>
        </div>
      )}
    </button>
  );
};
