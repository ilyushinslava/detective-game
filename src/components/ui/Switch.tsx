import React from "react";

export interface SwitchProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={onChange}
    className="group min-w-[48px] min-h-[44px] -my-2 inline-flex items-center justify-end shrink-0 rounded-neo-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
  >
    <span
      data-checked={checked ? "true" : "false"}
      style={{
        backgroundColor: checked
          ? "rgb(var(--neo-law))"
          : "rgb(var(--neo-background-main) / 0.9)",
        borderColor: checked
          ? "rgb(var(--neo-accent-primary) / 0.75)"
          : "var(--neo-border-medium)",
        transform: "translateZ(0)",
      }}
      className="w-12 h-6 rounded-full px-1 flex items-center border transition-[background-color,border-color,filter,transform] duration-200 group-enabled:group-hover:brightness-115 group-enabled:group-active:scale-[0.96]"
    >
      <span
        style={{
          transform: checked ? "translate3d(24px, 0, 0)" : "translate3d(0, 0, 0)",
          backgroundColor: checked ? "var(--neo-text-white)" : "var(--neo-switch-thumb-off)",
        }}
        className="w-4 h-4 rounded-full shadow-md transition-transform duration-200 ease-[var(--neo-screen-ease)]"
      />
    </span>
  </button>
);
