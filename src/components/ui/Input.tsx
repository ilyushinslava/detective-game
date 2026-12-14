import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = '', hasError = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`w-full neo-control bg-background-surface border ${
          hasError
            ? 'border-accent-danger/60 focus:border-accent-danger'
            : 'border-border-subtle focus:border-accent-primary/60'
        } px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition ${className}`}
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
        className={`w-full neo-control bg-background-surface border ${
          hasError
            ? 'border-accent-danger/60 focus:border-accent-danger'
            : 'border-border-subtle focus:border-accent-primary/60'
        } px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition ${className}`}
        {...props}
      />
    );
  }
);

Textarea.displayName = 'Textarea';
