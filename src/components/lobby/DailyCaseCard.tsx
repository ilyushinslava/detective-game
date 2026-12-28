import { useEffect, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { DAILY_BONUS, DAILY_TARGET, readDailyResult, utcDate } from "../../utils/dailyCase";
import { Icons } from "../ui/Icons";

function today() {
  return readDailyResult(utcDate());
}

export function DailyCaseCard({ onStart, disabled, className = "" }: { onStart: () => void; disabled: boolean; className?: string }) {
  const { t: { dailyCase } } = useTranslation();
  const [result, setResult] = useState(today);
  useEffect(() => {
    let timer: number;
    function refresh() {
      setResult(today());
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 86400000 - Date.now() % 86400000);
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const detail = result?.completed ? dailyCase.solved(result.turns) : dailyCase.shortGoal(DAILY_TARGET);
  return (
    <button type="button" disabled={disabled} onClick={onStart}
      className={`flex items-center justify-between gap-2 w-full min-h-11 px-3 py-1.5 text-left rounded-neo-card border border-blue-500/45 bg-blue-950/50 hover:border-blue-400 hover:bg-blue-950/65 active:scale-[0.99] transition-[border-color,background-color,transform] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75 ${className}`}>
      <Icons.Shield aria-hidden="true" className="w-5 h-5 text-blue-400 shrink-0" />
      <span className="flex flex-col flex-1 min-w-0 leading-tight">
        <span className="font-display font-bold uppercase text-sm text-zinc-100 whitespace-normal break-words">{dailyCase.title}</span>
        <span className="text-xs text-zinc-300 whitespace-normal break-words">{detail}</span>
      </span>
      <span className="font-mono font-bold text-xs text-amber-400 shrink-0 tabular-nums">
        {result?.completed ? "✓ " : "+"}{DAILY_BONUS}
        <span className="sr-only"> {dailyCase.coins}</span>
      </span>
      <Icons.ArrowRight aria-hidden="true" className="w-4 h-4 text-blue-300 shrink-0" />
    </button>
  );
}
