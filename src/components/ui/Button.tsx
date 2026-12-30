import React from 'react';

export type ButtonVariant = 'primary' | 'primary-info' | 'primary-danger' | 'danger' | 'secondary' | 'ghost' | 'law' | 'reward';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  icon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({
  variant = 'secondary',
  fullWidth = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}, ref) => {
  const baseClasses =
    'neo-control touch-manipulation h-12 min-h-[44px] min-w-[44px] font-semibold flex items-center justify-center px-4 select-none cursor-pointer enabled:active:scale-[0.98] disabled:cursor-not-allowed focus:ring-2 focus:ring-blue-400/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main';

  const hasCustomTextColor = /\btext-(?:rose|red|blue|amber|emerald|white|zinc)-/.test(className);
  const variantClasses: Record<ButtonVariant, string> = {
    'primary': 'neo-button-primary',
    'primary-info': 'neo-button-primary',
    'primary-danger': 'neo-button-danger',
    'danger': 'neo-button-danger',
    'secondary': 'neo-button-secondary',
    'law': 'neo-button-law',
    'reward': 'neo-button-reward',
    'ghost': hasCustomTextColor
      ? 'bg-transparent hover:bg-white/[0.04]'
      : 'bg-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]',
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={`${baseClasses} ${variantClasses[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {icon && <span className="mr-2 shrink-0 flex items-center justify-center">{icon}</span>}
      {children}
    </button>
  );
});

Button.displayName = 'Button';

export default Button;

