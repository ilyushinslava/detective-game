import React from 'react';

export type ArchiveStateVariant = 'empty' | 'loading' | 'error';
export type ArchiveStateTone = 'neutral' | 'law' | 'threat';

export interface ArchiveStateProps {
  variant?: ArchiveStateVariant;
  tone?: ArchiveStateTone;
  compact?: boolean;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  hideIconOnShortViewport?: boolean;
}

const DefaultEmptyIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" />
    <line x1="9" y1="13" x2="15" y2="13" opacity="0.65" />
  </svg>
);

const DefaultErrorIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="8" x2="12" y2="12.5" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

export const ArchiveState: React.FC<ArchiveStateProps> = ({
  variant = 'empty',
  tone,
  compact = false,
  title,
  description,
  icon,
  action,
  className = '',
  hideIconOnShortViewport = false,
}) => {
  const resolvedTone: ArchiveStateTone =
    tone ?? (variant === 'error' ? 'threat' : variant === 'loading' ? 'law' : 'neutral');

  const role = variant === 'error' ? 'alert' : variant === 'loading' ? 'status' : undefined;
  const ariaLive = variant === 'loading' ? 'polite' : undefined;

  const iconColorClass =
    resolvedTone === 'threat'
      ? 'text-rose-400'
      : resolvedTone === 'law'
        ? 'text-blue-400'
        : 'text-zinc-400';

  const renderedGlyph =
    variant === 'loading' ? (
      <span
        aria-hidden="true"
        className={`${
          compact ? 'w-4 h-4' : 'w-6 h-6'
        } rounded-full border-2 border-white/15 border-t-blue-500 animate-spin shrink-0`}
      />
    ) : (
      icon ??
      (variant === 'error' ? (
        <DefaultErrorIcon className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} ${iconColorClass}`} />
      ) : (
        <DefaultEmptyIcon className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} ${iconColorClass}`} />
      ))
    );

  if (compact) {
    const borderToneClass =
      resolvedTone === 'threat'
        ? 'border-rose-500/25'
        : resolvedTone === 'law'
          ? 'border-blue-500/25'
          : 'border-white/12';

    return (
      <div
        role={role}
        aria-live={ariaLive}
        className={`rounded-neo-card border border-dashed ${borderToneClass} bg-background-main/60 px-4 py-5 flex flex-col items-center justify-center text-center gap-1.5 ${className}`}
      >
        <div
          className="w-9 h-9 rounded-neo-card-compact bg-background-surface/90 border border-white/10 flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          {renderedGlyph}
        </div>
        <span className="text-xs font-display font-bold uppercase tracking-wider text-zinc-200 leading-snug">
          {title}
        </span>
        {description && (
          <p className="text-[11px] font-sans text-zinc-400 max-w-xs mx-auto leading-relaxed">
            {description}
          </p>
        )}
        {action && <div className="mt-2">{action}</div>}
      </div>
    );
  }

  const folderModifier =
    resolvedTone === 'threat'
      ? 'neo-dossier-folder--threat'
      : resolvedTone === 'law'
        ? 'neo-dossier-folder--law'
        : '';

  return (
    <div
      className={`neo-dossier-folder ${folderModifier} flex-col !items-center justify-center py-10 [@media(min-height:621px)_and_(max-height:700px)]:py-4 h-compact:py-2.5 px-6 text-center max-w-lg mx-auto w-full ${className}`}
    >
      <div className="neo-modal-spine" aria-hidden="true" />

      <div
        className={`relative mb-4 h-compact:mb-2 flex items-center justify-center ${
          hideIconOnShortViewport ? '[@media(max-height:700px)]:hidden' : ''
        }`}
      >
        <div className="size-16 sm:size-20 h-compact:size-12 rounded-neo-panel border border-white/10 bg-background-main/90 p-3 flex items-center justify-center relative shadow-[inset_0_2px_16px_rgba(0,0,0,0.85)]">
          <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
          {renderedGlyph}
        </div>
      </div>

      <span
        role={role}
        aria-live={ariaLive}
        className="text-xs sm:text-sm font-display font-bold tracking-widest text-zinc-200 uppercase mb-1.5 leading-snug"
      >
        {title}
      </span>

      {description && (
        <p className="text-[11px] sm:text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed font-sans">
          {description}
        </p>
      )}

      {action && <div className="mt-5 [@media(max-height:700px)]:mt-2.5 flex flex-col items-center gap-2.5">{action}</div>}
    </div>
  );
};
