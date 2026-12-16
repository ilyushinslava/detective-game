import React from 'react';

export type BadgeVariant = 'neutral' | 'law' | 'threat' | 'reward' | 'success';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  pill?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-background-surface/90 text-zinc-300 border-white/15',
  law: 'bg-blue-500/15 text-blue-200 border-blue-500/30',
  threat: 'bg-rose-500/15 text-rose-200 border-rose-500/30',
  reward: 'bg-amber-500/15 text-amber-200 border-amber-500/30',
  success: 'bg-blue-600/20 text-blue-200 border-blue-500/40',
};

/**
 * Единый примитив статусной плашки (бейджа) дизайн-системы Neo-Noir.
 */
export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  pill = false,
  className = '',
  children,
  ...props
}) => {
  const radiusClass = pill ? 'rounded-neo-pill' : 'rounded-neo-card-compact';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 border font-mono text-neo-badge font-bold uppercase tracking-wider ${radiusClass} ${variantClasses[variant]} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  );
};

export default Badge;
