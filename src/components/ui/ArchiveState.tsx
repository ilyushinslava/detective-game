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
      ? 'text-[color:var(--neo-archive-threat)]'
      : resolvedTone === 'law'
        ? 'text-[color:var(--neo-archive-law)]'
        : 'text-[color:var(--neo-text-muted)]';

  const iconSize = compact ? 'w-4 h-4' : 'w-6 h-6';
  const renderedGlyph = variant === 'loading' ? (
    <span className={`${iconSize} rounded-full border-2 border-border-medium border-t-current animate-spin shrink-0`} />
  ) : (
    icon ?? (variant === 'error'
      ? <DefaultErrorIcon className={iconSize} />
      : <DefaultEmptyIcon className={iconSize} />)
  );

  return (
    <div
      role={role}
      aria-live={ariaLive}
      className={`flex flex-col items-center justify-center text-center ${
        compact
          ? 'px-4 py-5 gap-1.5'
          : 'py-10 [@media(min-height:621px)_and_(max-height:700px)]:py-4 h-compact:py-2.5 px-6 max-w-lg mx-auto w-full'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className={`flex items-center justify-center shrink-0 ${iconColorClass} ${
          compact ? 'size-9' : 'size-16 sm:size-20 h-compact:size-12 mb-4 h-compact:mb-2'
        } ${!compact && hideIconOnShortViewport ? '[@media(max-height:700px)]:hidden' : ''}`}
      >
        {renderedGlyph}
      </div>
      <span className={`text-xs font-display font-bold uppercase text-[color:var(--neo-text-primary)] ${
        compact ? 'tracking-wider leading-snug' : 'sm:text-sm tracking-widest mb-1.5 leading-snug'
      }`}>
        {title}
      </span>
      {description && (
        <p className={`text-[11px] text-[color:var(--neo-text-muted)] max-w-xs mx-auto leading-relaxed font-sans ${compact ? '' : 'sm:text-xs'}`}>
          {description}
        </p>
      )}
      {action && <div className={compact ? 'mt-2' : 'mt-5 [@media(max-height:700px)]:mt-2.5 flex flex-col items-center gap-2.5'}>{action}</div>}
    </div>
  );
};
