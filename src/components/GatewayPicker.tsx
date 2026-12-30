import { ru } from "../i18n/ru";
import { useTranslation } from "../i18n/context";
import { supportsNativeDialog } from "../hooks/useModalAccessibility";
import { Modal } from "./ui/Modal";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { activeGateway, checkGateways, gatewayOptions, gatewayPings, selectGateway, subscribeGateway } from "../config/gatewaySession";

function label(origins: string[], origin: string, lang: "ru" | "en") {
  const index = origins.indexOf(origin);
  if (index === 0) return lang === "en" ? "Primary" : "Основной";
  if (index === 1) return lang === "en" ? "Backup" : "Резервный";
  if (index > 1) return lang === "en" ? `Backup ${index}` : `Резервный ${index}`;
  return lang === "en" ? "Custom" : "Свой";
}

function status(ms: number | null | undefined, g = ru.gameplay) {
  if (ms === undefined) return g.checking;
  return ms === null ? g.offline : ms + g.ms;
}

export function GatewayPicker() {
  const { t: { gameplay: g }, lang } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const active = useSyncExternalStore(subscribeGateway, activeGateway);
  const pings = useSyncExternalStore(subscribeGateway, gatewayPings);
  useEffect(() => {
    if (active) void checkGateways();
  }, [active]);
  if (!active) return null;
  const origins = gatewayOptions();
  const activeLabel = label(origins, active, lang);
  const close = () => {
    dialog.current?.close?.();
    setFallbackOpen(false);
  };
  const content = (
    <>
      <h2 className="font-display text-xl uppercase">{g.gameServer}</h2>
      <p className="my-2 text-sm text-zinc-300">{g.toJoinTheRoomSelectTheSame}</p>
      {origins.map(origin => (
        <button type="button" key={origin} aria-pressed={active === origin}
          className="neo-control my-2 flex w-full min-h-11 items-center justify-between gap-2 p-2.5 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-600/20"
          onClick={() => {
            if (selectGateway(origin)) {
              const url = new URL(window.location.href);
              url.searchParams.delete("gateway");
              history.replaceState(history.state, "", url);
              close();
            }
          }}>
          <span className="min-w-0 text-sm font-bold">{label(origins, origin, lang)}{active === origin && g.selected}</span>
          <span className="shrink-0 font-mono text-xs">{status(pings[origin], g)}</span>
        </button>
      ))}
      <div className="flex justify-between gap-2">
        <button type="button" className="neo-control min-h-11 px-3 text-sm" onClick={() => void checkGateways()}>{g.check}</button>
        <button type="button" className="neo-control min-h-11 px-3 text-sm" onClick={close}>{g.close}</button>
      </div>
    </>
  );
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={g.serverStatus(activeLabel, status(pings[active], g))}
        className="neo-control min-h-11 min-w-11 max-w-24 shrink-0 mx-1 px-1.5 text-[11px] leading-tight"
        onClick={() => {
          if (typeof dialog.current?.showModal === "function") dialog.current.showModal();
          else setFallbackOpen(true);
        }}>
        <span className="block font-bold break-words">{activeLabel}</span>
        <span className={pings[active] === null ? "text-rose-400" : "font-mono text-zinc-300"}>{status(pings[active], g)}</span>
      </button>
      {supportsNativeDialog() ? (
        <dialog ref={dialog} aria-label={g.selectServer}
          className="m-auto w-[min(90vw,24rem)] max-h-[85dvh] overflow-y-auto rounded-neo-panel border border-white/10 bg-background-surface p-4 text-zinc-100 backdrop:bg-black/80">
          {content}
        </dialog>
      ) : (
        <Modal isOpen={fallbackOpen} onClose={close} ariaLabel={g.selectServer} portal scrollable>{content}</Modal>
      )}
    </>
  );
}
