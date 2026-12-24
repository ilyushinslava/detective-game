import { useEffect, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { DAILY_BONUS, DAILY_TARGET, readDailyResult, utcDate } from "../../utils/dailyCase";
import { Icons } from "../ui/Icons";

function today() {
  return readDailyResult(utcDate());
}

export function DailyCaseCard({ onStart, disabled }: { onStart: () => void; disabled: boolean }) {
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
      className="flex items-center justify-between gap-2 w-full min-h-11 px-3 py-1 text-left rounded-neo-card border border-blue-500/45 bg-blue-950/50 hover:border-blue-400 disabled:opacity-50">
      <Icons.Shield className="w-5 h-5 text-blue-400 shrink-0" />
      <span className="flex flex-col flex-1 leading-tight">
        <span className="font-display font-bold uppercase text-sm text-zinc-100">{dailyCase.title}</span>
        <span className="text-xs text-zinc-300">{detail}</span>
      </span>
      <span className="font-mono font-bold text-xs text-amber-400">
        {result?.completed ? "✓ " : "+"}{DAILY_BONUS}
        <span className="sr-only"> {dailyCase.coins}</span>
      </span>
      <Icons.ArrowRight className="w-4 h-4 text-blue-300 shrink-0" />
    </button>
  );
}
