import { useRef } from "react";
import { useAppUpdater } from "../hooks/useAppUpdater";
import { useTranslation } from "../i18n/context";
import { Modal } from "./ui/Modal";

export function AppUpdateModal({ visible = true }: { visible?: boolean }) {
  const { release, status, update, dismiss } = useAppUpdater();
  const { lang } = useTranslation();
  const primary = useRef<HTMLButtonElement>(null);
  const later = useRef<HTMLButtonElement>(null);
  if (!release || !visible) return null;

  const ru = lang === "ru";
  const busy = status === "loading";
  const title = release.mandatory
    ? (ru ? "Требуется обновление" : "Update required")
    : (ru ? "Доступно обновление" : "Update available");
  const button = "rounded-neo-control min-h-[48px] px-5 font-bold text-white outline-none focus:ring-4 focus:ring-white";
  return (
    <Modal isOpen title={title + " v" + release.versionName} zIndexClass="z-[9999]"
      onClose={busy || release.mandatory ? () => {} : dismiss} closeOnBackdrop={false}>
      <p className="text-center text-zinc-300" role="status">
        {status === "permission" ? (ru
          ? "Разрешите установку из этого источника и снова нажмите «Обновить»."
          : "Allow installs from this source, then select Update again.")
          : status === "error" ? (ru
            ? "Не удалось запустить обновление. Повторите попытку позже."
            : "Could not start the update. Please try again later.")
          : release.changelog[lang]}
      </p>
      <div className="mt-5 flex justify-center gap-4 p-1" onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!busy) {
          if (release.mandatory) {
            primary.current?.focus();
          } else {
            (event.key === "ArrowRight" || event.key === "ArrowDown" ? later : primary).current?.focus();
          }
        }
      }}>
        <button ref={primary} className={button + " bg-blue-600"} aria-disabled={busy} onClick={update}>
          {busy ? (ru ? "Загрузка…" : "Downloading…") : (ru ? "Обновить" : "Update")}
        </button>
        {!release.mandatory && (
          <button ref={later} className={button + " bg-background-surface border border-white/30"}
            disabled={busy} onClick={dismiss}>
            {ru ? "Позже" : "Later"}
          </button>
        )}
      </div>
    </Modal>
  );
}
