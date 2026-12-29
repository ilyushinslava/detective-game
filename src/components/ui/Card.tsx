import React from 'react';

export type CardVariant = 'default' | 'surface' | 'panel' | 'flat' | 'row' | 'interactive' | 'accent';

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  variant?: CardVariant;
  as?: 'div' | 'button' | 'section';
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}

const variantClasses: Record<CardVariant, string> = {
  default: 'neo-card rounded-neo-panel',
  panel: 'neo-panel rounded-neo-panel',
  flat: 'neo-card-flat',
  row: 'neo-card-row',
  surface: 'bg-zinc-900/60 border border-border-subtle rounded-neo-panel',
  interactive: 'neo-card-interactive rounded-neo-panel',
  accent: 'neo-card rounded-neo-panel border-accent-primary/30 border-t-accent-primary/50',
};

/**
 * Единый примитив карточки дизайн-системы Neo-Noir.
 */
export const Card = React.forwardRef<HTMLElement, CardProps>(({
  variant = 'default',
  as = 'div',
  type = 'button',
  disabled,
  className = '',
  children,
  ...props
}, ref) => {
  const combinedClassName = `${variantClasses[variant]} ${className}`.trim();

  if (as === 'button') {
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type}
        disabled={disabled}
        className={combinedClassName}
        {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {children}
      </button>
    );
  }

  if (as === 'section') {
    return (
      <section
        ref={ref as React.Ref<HTMLElement>}
        className={combinedClassName}
        {...props}
      >
        {children}
      </section>
    );
  }

  return (
    <div
      ref={ref as React.Ref<HTMLDivElement>}
      className={combinedClassName}
      {...(props as React.HTMLAttributes<HTMLDivElement>)}
    >
      {children}
    </div>
  );
});

Card.displayName = 'Card';

export default Card;
