import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Textarea } from "../ui/Input";
import { Icons } from "../ui/Icons";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";
import { useAuthSafe } from "../../contexts/AuthContext";
import { GAME_CONFIG } from "../../config/gameConfig";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";
import { buildBugReportText, copyTextToClipboard, type BugReportExtra } from "../../utils/bugReport";

const DIRECT_CONTACT_EMAIL = "sambody003@mail.ru";

export type FeedbackCategory = "bug" | "idea" | "other";

interface FeedbackModalProps {
  bugReportContext?: BugReportExtra;
  isOpen: boolean;
  onClose: () => void;
  zIndexClass?: string;
}

const CATEGORIES: { id: FeedbackCategory; icon: React.FC<{ className?: string }> }[] = [
  { id: "bug", icon: Icons.AlertCircle },
  { id: "idea", icon: Icons.Lightbulb },
  { id: "other", icon: Icons.MessageSquare },
];

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  isOpen,
  onClose,
  bugReportContext,
  zIndexClass = "z-[70]",
}) => {
  const { t } = useTranslation();
  const fb = t?.feedback ?? ru.feedback;
  const { user } = useAuthSafe();
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [bugCopyState, setBugCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const resetForm = () => {
    setMessage("");
    setCategory("bug");
    setIsSubmitted(false);
    setErrorMessage(null);
    setIsSubmitting(false);
    setCopyState("idle");
    setBugCopyState("idle");
  };

  const handleClose = () => {
    soundManager.play("tapMenu");
    resetForm();
    onClose();
  };

  const handleCategorySelect = (cat: FeedbackCategory) => {
    soundManager.play("tapMenu");
    triggerHaptic("light");
    setCategory(cat);
  };

  const buildFormattedMessage = (trimmed: string) => {
    const screenSize =
      typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "unknown";
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "unknown";
    return [
      `[${fb.categories[category]}]`,
      trimmed,
      "",
      `Version: ${GAME_CONFIG.VERSION}`,
      `Profile ID: ${user?.id ?? "guest"}`,
      `Screen: ${screenSize}`,
      `UA: ${ua}`,
    ].join("\n");
  };

  const handleCopyMessage = async () => {
    const trimmed = message.trim();
    if (trimmed.length < 3) return;
    setErrorMessage(null);
    const copied = await copyTextToClipboard(buildFormattedMessage(trimmed));
    if (copied) {
      soundManager.play("confirm");
      triggerHaptic("success");
      setCopyState("copied");
    } else {
      setCopyState("failed");
      setErrorMessage(fb.copyFailed);
    }
  };

  const handleCopyBugReport = async () => {
    soundManager.play("tapMenu");
    setErrorMessage(null);
    const copied = await copyTextToClipboard(buildBugReportText(bugReportContext || { screen: "FEEDBACK" }));
    if (copied) {
      triggerHaptic("success");
      setBugCopyState("copied");
    } else {
      setBugCopyState("failed");
      setErrorMessage(fb.copyFailed);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3 || isSubmitting) return;

    if (!isSupabaseConfigured) {
      await handleCopyMessage();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const { error } = await supabase.from("feedback").insert({
        user_id: user?.id ?? null,
        category,
        message: trimmed,
        app_version: GAME_CONFIG.VERSION,
        metadata: {
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
          screenWidth: typeof window !== "undefined" ? window.innerWidth : 0,
          screenHeight: typeof window !== "undefined" ? window.innerHeight : 0,
        },
      });

      if (error) {
        throw error;
      }

      soundManager.play("confirm");
      triggerHaptic("success");
      setIsSubmitted(true);
    } catch (err: any) {
      console.error("[FeedbackModal] Submit error:", err);
      setErrorMessage(fb.submitError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = message.trim().length >= 3 && message.length <= 1000;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      showCloseButton={true}
      scrollable={true}
      portal={true}
      zIndexClass={zIndexClass}
      maxWidth="max-w-md"
      className="text-left"
    >
      {isSubmitted ? (
        <div className="py-6 flex flex-col items-center text-center space-y-4">
          <div className="w-14 h-14 rounded-neo-panel bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Icons.Check className="w-7 h-7 text-blue-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black uppercase tracking-wider text-white">
              {fb.sentTitle}
            </h3>
            <p className="text-xs font-mono text-zinc-400 max-w-xs leading-relaxed">
              {fb.sentDesc}
            </p>
          </div>
          <Button
            variant="primary"
            onClick={handleClose}
            className="w-full mt-2"
          >
            {fb.sentButton}
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="flex items-center gap-2 pr-10">
            <div className="w-8 h-8 rounded-neo-control bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Icons.MessageSquare className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                {fb.title}
              </h2>
              <p className="text-[11px] font-mono text-zinc-400">
                {fb.subtitle}
              </p>
            </div>
          </div>

          {/* Выбор темы (монохромные иконки, 0 эмодзи) */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
              {fb.topicLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => {
                const IconComponent = cat.icon;
                const isSelected = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleCategorySelect(cat.id)}
                    className={`min-h-[44px] p-2 rounded-neo-control border flex flex-col items-center justify-center gap-1.5 transition-colors text-xs font-mono font-bold uppercase tracking-wider cursor-pointer touch-manipulation select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                      isSelected
                        ? "bg-blue-600/20 border-blue-500/50 text-white shadow-sm"
                        : "bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.06]"
                    }`}
                  >
                    <IconComponent className={`w-4 h-4 ${isSelected ? "text-blue-400" : "text-zinc-400"}`} />
                    <span className="text-[11px]">{fb.categories[cat.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Текстовое поле */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="feedback-message" className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                {fb.messageLabel}
              </label>
              <span className="text-[11px] font-mono text-zinc-400">
                {message.length} / 1000
              </span>
            </div>
            <Textarea
              id="feedback-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={fb.placeholder}
              maxLength={1000}
              rows={4}
              className="p-3 placeholder:text-zinc-500 focus:ring-1 focus:ring-blue-500/40 custom-scrollbar resize-none touch-manipulation"
            />
          </div>

          {!isSupabaseConfigured && (
            <div className="p-3 rounded-neo-control bg-blue-500/10 border border-blue-500/30 text-xs font-mono text-zinc-200 leading-relaxed whitespace-normal break-words">
              {fb.directNotice}{" "}
              <a
                href={`mailto:${DIRECT_CONTACT_EMAIL}`}
                className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
              >
                {DIRECT_CONTACT_EMAIL}
              </a>
            </div>
          )}

          {/* Ошибка валидации или отправки (без truncate) */}
          {errorMessage && (
            <div className="p-2.5 rounded-neo-control bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-mono leading-relaxed whitespace-normal break-words">
              {errorMessage}
            </div>
          )}

          {/* Кнопки */}
          {isSupabaseConfigured ? (
            <div className="flex gap-2 pt-1">
              <Button
                variant="secondary"
                type="button"
                onClick={handleClose}
                className="flex-1"
              >
                {fb.cancel}
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={!isFormValid || isSubmitting}
                className="flex-1"
              >
                {isSubmitting ? fb.submitting : fb.submit}
              </Button>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={handleClose}
                  className="flex-1"
                >
                  {fb.cancel}
                </Button>
                <Button
                  variant="primary"
                  type="submit"
                  disabled={!isFormValid}
                  className="flex-1"
                >
                  {copyState === "copied" ? fb.copied : fb.copyMessage}
                </Button>
              </div>
              <Button
                variant="secondary"
                type="button"
                onClick={handleCopyBugReport}
                className="w-full"
              >
                {bugCopyState === "copied" ? fb.reportBugCopied : fb.reportBug}
              </Button>
            </div>
          )}

          <p className="text-[11px] font-mono text-zinc-500 text-center leading-relaxed">
            {isSupabaseConfigured ? fb.techNotice : fb.directTechNotice}
          </p>
        </form>
      )}
    </Modal>
  );
};
