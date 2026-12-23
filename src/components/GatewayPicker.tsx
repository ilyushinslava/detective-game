import { ru } from "../i18n/ru";
import { useTranslation } from "../i18n/context";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { activeGateway, checkGateways, gatewayOptions, gatewayPings, selectGateway, subscribeGateway } from "../config/gatewaySession";

function label(origin: string) {
  const { hostname } = new URL(origin);
  if (hostname.endsWith(".workers.dev")) return "Cloudflare";
  if (hostname.endsWith(".onrender.com")) return "Render";
  if (hostname.endsWith(".amvera.io")) return "Amvera";
  return hostname.split(".")[0];
}

function status(ms: number | null | undefined, g = ru.gameplay) {
  if (ms === undefined) return g.checking;
  return ms === null ? g.offline : ms + g.ms;
}

export function GatewayPicker() {
  const { t: { gameplay: g } } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useSyncExternalStore(subscribeGateway, activeGateway);
  const pings = useSyncExternalStore(subscribeGateway, gatewayPings);
  useEffect(() => {
    if (active) void checkGateways();
  }, [active]);
  if (!active) return null;
  const origins = gatewayOptions();
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={g.serverStatus(label(active), status(pings[active], g))}
        className="neo-control min-h-11 min-w-11 max-w-20 shrink-0 mx-1 px-1 text-[11px] leading-tight"
        onClick={() => dialog.current?.showModal()}>
        <span className="block font-bold break-all">{label(active)}</span>
        <span className={pings[active] === null ? "text-rose-400" : "font-mono text-zinc-300"}>{status(pings[active], g)}</span>
      </button>
      <dialog ref={dialog} aria-label={g.selectServer}
        className="m-auto w-[min(90vw,24rem)] max-h-[85dvh] overflow-y-auto rounded-neo-panel border border-white/10 bg-background-surface p-4 text-zinc-100 backdrop:bg-black/80">
        <h2 className="font-display text-xl uppercase">{g.gameServer}</h2>
        <p className="my-2 text-sm text-zinc-300">{g.toJoinTheRoomSelectTheSame}</p>
        {origins.map(origin => (
          <button type="button" key={origin} aria-pressed={active === origin}
            className="neo-control my-2 flex w-full min-h-11 items-center justify-between gap-2 p-2 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-600/20"
            onClick={() => {
              if (selectGateway(origin)) {
                const url = new URL(window.location.href);
                url.searchParams.delete("gateway");
                history.replaceState(history.state, "", url);
                dialog.current?.close();
              }
            }}>
            <span className="min-w-0 text-sm font-bold">{label(origin)}{active === origin && g.selected}
              <span className="block break-all text-xs font-normal text-zinc-300">{new URL(origin).host}</span>
            </span>
            <span className="shrink-0 font-mono text-xs">{status(pings[origin], g)}</span>
          </button>
        ))}
        <div className="flex justify-between gap-2">
          <button type="button" className="neo-control min-h-11 px-3 text-sm" onClick={() => void checkGateways()}>{g.check}</button>
          <button type="button" className="neo-control min-h-11 px-3 text-sm" onClick={() => dialog.current?.close()}>{g.close}</button>
        </div>
      </dialog>
    </>
  );
}
