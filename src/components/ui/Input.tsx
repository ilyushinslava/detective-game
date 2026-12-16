import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = '', hasError = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`w-full min-h-[44px] neo-control rounded-neo-control bg-background-surface border ${
          hasError
            ? 'border-accent-danger/60 focus:border-accent-danger focus-visible:ring-accent-danger/70'
            : 'border-border-subtle focus:border-accent-primary/60 focus-visible:ring-blue-500/70'
        } px-3.5 py-2.5 text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 touch-manipulation transition ${className}`}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = '', hasError = false, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={`w-full min-h-[44px] neo-control rounded-neo-control bg-background-surface border ${
          hasError
            ? 'border-accent-danger/60 focus:border-accent-danger focus-visible:ring-accent-danger/70'
            : 'border-border-subtle focus:border-accent-primary/60 focus-visible:ring-blue-500/70'
        } px-3.5 py-2.5 text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 touch-manipulation transition ${className}`}
        {...props}
      />
    );
  }
);

Textarea.displayName = 'Textarea';
