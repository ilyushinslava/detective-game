import React, { useState, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { soundManager } from "../../utils/audio";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";

export type LegalTab = "terms" | "privacy" | "licenses";

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: LegalTab;
  zIndexClass?: string;
}

const LEGAL_TAB_IDS: LegalTab[] = ["terms", "privacy", "licenses"];

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  onClose,
  initialTab = "terms",
  zIndexClass = "z-[75]",
}) => {
  const { t, lang } = useTranslation();
  const l = t?.legal ?? ru.legal;
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const handleClose = () => {
    soundManager.play("tapMenu");
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel={l.title}
      showCloseButton={true}
      maxWidth="max-w-lg"
      portal={true}
      zIndexClass={zIndexClass}
      className="!text-left max-h-[85dvh] flex flex-col"
    >
      <div className="flex items-center justify-between gap-2.5 pb-3 pr-10 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-neo-control bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <Icons.Scale className="w-4 h-4 text-blue-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-black uppercase tracking-wider text-white leading-tight">
                {l.title}
              </h2>
              <span
                aria-label={l.ageRatingAria}
                className="px-1.5 py-0.5 rounded-neo-badge bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-black tracking-wider shrink-0"
              >
                16+
              </span>
            </div>
            <p className="text-xs font-sans text-zinc-300 leading-snug">
              {l.subtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Вкладки документов */}
      <div
        role="tablist"
        aria-label={l.tabsAriaLabel}
        className="grid grid-cols-3 gap-1 p-1 mt-3 rounded-neo-control bg-background-surface/60 border border-white/10 shrink-0"
      >
        {LEGAL_TAB_IDS.map((tabId) => {
          const isActive = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                soundManager.play("click");
                setActiveTab(tabId);
              }}
              className={`min-h-[44px] py-2 px-2 rounded-neo-card-compact text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                isActive
                  ? "bg-background-panel text-white border border-white/15 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
            >
              {l.tabs[tabId]}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 overflow-y-auto overscroll-contain modal-content-scrollable custom-scrollbar pr-1 my-3 space-y-3 text-sm font-sans text-zinc-100 leading-relaxed">
        {activeTab === "terms" && (
          <>
            {/* Возрастная маркировка 16+ */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-amber-500/[0.05] border border-amber-500/20">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-200 flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded-neo-badge bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-mono">
                  16+
                </span>
                {l.terms.header}
              </h3>
              <p className="text-zinc-200">
                {l.terms.ageIntroBefore}
                <strong className="text-white">{l.terms.ageStrong}</strong>
                {l.terms.ageIntroAfter}
              </p>
            </div>

            {/* 1. Вымышленность */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.terms.fictionTitle}
              </h3>
              <p>{l.terms.fictionP1}</p>
              <p>{l.terms.fictionP2}</p>
            </div>

            {/* 2. Статус игровой валюты */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.terms.currencyTitle}
              </h3>
              <p>{l.terms.currencyP1}</p>
              <p>{l.terms.currencyP2}</p>
            </div>

            {/* 3. Ограничение ответственности */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.terms.liabilityTitle}
              </h3>
              <p>{l.terms.liabilityP1}</p>
            </div>
          </>
        )}

        {activeTab === "privacy" && (
          <>
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.privacy.minimizationTitle}
              </h3>
              <p>
                {l.privacy.minimizationP1Before}
                <code className="text-xs font-mono text-blue-300">@noir.local</code>
                {l.privacy.minimizationP1After}
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.privacy.infraTitle}
              </h3>
              <p>{l.privacy.infraP1}</p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.privacy.localStorageTitle}
              </h3>
              <p>
                {l.privacy.localStorageP1Before}
                <code className="text-xs font-mono text-zinc-300">noir_*</code>,{" "}
                <code className="text-xs font-mono text-zinc-300">crime_city_*</code>,{" "}
                <code className="text-xs font-mono text-zinc-300">requiem_*, prime_suspect_*, tv_*, ws_*</code>
                {l.privacy.localStorageP1After}
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.privacy.feedbackTitle}
              </h3>
              <p>
                {l.privacy.feedbackP1Before}
                <code className="text-xs font-mono text-zinc-300">user_id</code>
                {l.privacy.feedbackP1Version}
                <code className="text-xs font-mono text-zinc-300">app_version</code>
                {l.privacy.feedbackP1Ua}
                <code className="text-xs font-mono text-zinc-300">userAgent</code>
                {l.privacy.feedbackP1After}
                <strong className="text-white">{l.privacy.feedbackP1Strong}</strong>
                {l.privacy.feedbackP1End}
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                {l.privacy.deletionTitle}
              </h3>
              <p>{l.privacy.deletionP1}</p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                {l.privacy.operatorTitle}
              </h3>
              <p>{l.privacy.operatorContact}</p>
              <p>{l.privacy.retention}</p>
            </div>

            <div className="space-y-2 p-3 rounded-neo-card bg-white/[0.02] border border-white/10">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                {l.privacy.publicLinksTitle}
              </h3>
              <div className="flex flex-col gap-2">
                <a
                  href={`${(import.meta.env.BASE_URL || "/detective-game/").replace(/\/?$/, "/")}privacy.html${lang === "en" ? "#en" : ""}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="legal-privacy-page-link"
                  className="inline-flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-neo-control bg-background-surface/80 border border-blue-500/35 hover:border-blue-400/70 text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/75"
                >
                  <span>{l.privacy.privacyPageLink}</span>
                  <span aria-hidden="true" className="font-mono text-[11px] shrink-0">↗</span>
                </a>
                <a
                  href={`${(import.meta.env.BASE_URL || "/detective-game/").replace(/\/?$/, "/")}delete-account.html${lang === "en" ? "#en" : ""}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="legal-delete-account-page-link"
                  className="inline-flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-neo-control bg-background-surface/80 border border-rose-500/35 hover:border-rose-400/70 text-xs font-medium text-rose-300 hover:text-rose-200 transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/75"
                >
                  <span>{l.privacy.deleteAccountPageLink}</span>
                  <span aria-hidden="true" className="font-mono text-[11px] shrink-0">↗</span>
                </a>
              </div>
            </div>
          </>
        )}

        {activeTab === "licenses" && (
          <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
            <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              {l.licenses.title}
            </h3>
            <ul className="space-y-2 pt-1">
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">{l.licenses.audioLabel}</strong> {l.licenses.audioDesc}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">{l.licenses.portraitsLabel}</strong> {l.licenses.portraitsDesc}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">{l.licenses.fontsLabel}</strong> {l.licenses.fontsDesc}
                </span>
              </li>
            </ul>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-white/10 shrink-0">
        <Button
          variant="primary"
          onClick={handleClose}
          className="w-full"
        >
          {l.acknowledge}
        </Button>
      </div>
    </Modal>
  );
};
