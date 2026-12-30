import { useEffect } from "react";

interface ToastProps {
  message: string | null;
  type?: "info" | "error" | "success";
  onClose: () => void;
  duration?: number;
}

export const Toast = ({
  message,
  type = "info",
  onClose,
  duration = 1500,
}: ToastProps) => {
  const effectiveDuration =
    message && (message.length > 60 || type === "error")
      ? Math.max(duration, 3500)
      : duration;

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, effectiveDuration);
    return () => clearTimeout(timer);
  }, [message, effectiveDuration, onClose]);

  if (!message) return null;

  const borderAccent =
    type === "error"
      ? "border-rose-500/40 text-rose-200"
      : type === "success"
        ? "border-blue-500/40 text-blue-200"
        : "border-white/15 text-zinc-200";

  return (
    <div className="fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] left-1/2 -translate-x-1/2 z-toast max-w-xs sm:max-w-sm w-auto px-4 pointer-events-none transition-opacity">
      <div
        onClick={onClose}
        className={`cursor-pointer active:scale-95 transition-transform sm:backdrop-blur-md bg-zinc-950/95 sm:bg-zinc-950/80 border text-zinc-200 shadow-neo-notice px-4 py-2 rounded-2xl text-xs font-mono font-medium flex items-center justify-center pointer-events-auto select-none ${borderAccent}`}
      >
        <span className="leading-tight text-center break-words min-w-0">{message}</span>
      </div>
    </div>
  );
};
