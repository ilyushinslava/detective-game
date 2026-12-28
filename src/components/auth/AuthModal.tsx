import { RECOVERY_KEY_EXAMPLE } from "../../config/brand";
import React, { useState, useEffect, useMemo } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { useAuthSafe, validateLogin, validatePassword } from "../../contexts/AuthContext";
import { ProfileStorageNotice } from "./ProfileStorageNotice";
import { useTranslation } from "../../i18n/context";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";
import { safeLocalStorage } from "../../utils/storage";
import { LegalModal, type LegalTab } from "../legal/LegalModal";
import { RecoveryKeyView } from "./RecoveryKeyView";

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialTab?: "CREATE_PROFILE" | "SIGN_IN";
  currentCallsign?: string;
  zIndexClass?: string;
}

type AuthErrorField = "login" | "password" | "recoveryKey" | "general";

interface AuthFormError {
  field: AuthErrorField;
  message: string;
}

const Icons = {
  Eye: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  EyeOff: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ),
  Shield: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
};

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialTab = "SIGN_IN",
  currentCallsign,
  zIndexClass = "z-[70]",
}) => {
  const { user, isAnonymous, signIn, linkAccount, recoverAccount } = useAuthSafe();
  const { t, lang } = useTranslation();

  const a = t?.auth || {
    signInTitle: "ВХОД В АККАУНТ",
    signInDesc: "Введите логин и пароль, чтобы загрузить профиль и рейтинг.",
    login: "Логин",
    password: "Пароль",
    signInBtn: "Войти",
    checking: "Проверка...",
    cancel: "Отмена",
    createProfileTitle: "СОЗДАНИЕ ПРОФИЛЯ",
    recoveryFormTitle: "СЕКРЕТНЫЙ ФОРМУЛЯР",
    createProfileTab: "Создать профиль",
    signInTab: "Вход",
    createProfileDescAnon: "Привяжите логин и пароль к текущему досье: весь рейтинг, монеты и аватар перенесутся без потерь.",
    createProfileDescAuth: "Задайте логин и пароль для доступа к профилю на любых устройствах.",
    callsignLabel: "ПОЗЫВНОЙ / ИМЯ",
    currentIdentity: "Текущая личность",
    recoveryLoginLabel: "ЛОГИН, ПОЗЫВНОЙ ИЛИ ID",
    recoveryKeyLabel: "РЕЗЕРВНЫЙ КЛЮЧ ДОСТУПА",
    newPasswordOptional: "НОВЫЙ ПАРОЛЬ (НЕОБЯЗАТЕЛЬНО)",
    hidePassword: "Скрыть пароль",
    showPassword: "Показать пароль",
    backToPasswordLogin: "← Войти по паролю",
    recoverByKey: "Восстановить по резервному ключу",
    consentPrefix: "Я согласен с",
    termsOfUse: "Пользовательским соглашением",
    and: "и",
    privacyPolicy: "Политикой конфиденциальности",
    saveAndActivate: "СОХРАНИТЬ И АКТИВИРОВАТЬ",
    restoreAccess: "ВОССТАНОВИТЬ ДОСТУП",
    defaultAgent: "Агент",
    errors: {
      enterLogin: "Введите логин",
      cyrillic: "Логин не должен содержать кириллицу (только латиница и цифры)",
      spaces: "Логин не должен содержать пробелы",
      invalidChars: "Логин может содержать только латинские буквы, цифры и знак подчеркивания (от 3 до 20 символов)",
      enterPassword: "Введите пароль",
      passwordLength: "Пароль должен содержать не менее 6 символов",
      invalidCredentials: "Неверный логин или пароль",
      networkError: "Ошибка подключения",
      enterRecoveryIdentifier: "Укажите логин, позывной или ID агента",
      enterRecoveryKey: `Введите резервный ключ доступа (${RECOVERY_KEY_EXAMPLE})`,
      recoveryUnavailable: "Функция восстановления недоступна",
      invalidRecoveryKey: "Неверный идентификатор или резервный ключ доступа",
      acceptConsent: "Примите Пользовательское соглашение и Политику конфиденциальности",
      linkAccountError: "Ошибка привязки аккаунта",
    },
  };

  const [tab, setTab] = useState<"CREATE_PROFILE" | "SIGN_IN">(initialTab);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<AuthFormError | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isConsentAccepted, setIsConsentAccepted] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);

  // Шаг модального окна: AUTH (форма) или RECOVERY_KEY (финальный ключ)
  const [step, setStep] = useState<"AUTH" | "RECOVERY_KEY">("AUTH");
  const [generatedKey, setGeneratedKey] = useState<string>("");
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");

  // Вычисление текущего позывного игрока для отображения в форме
  const callsign = useMemo(() => {
    if (currentCallsign) return currentCallsign;
    try {
      const saved = safeLocalStorage.getItem("crime_city_callsign");
      if (saved) return saved;
      if (user?.user_metadata?.agent_name || user?.user_metadata?.login) {
        return user.user_metadata.agent_name || user.user_metadata.login;
      }
    } catch {}
    return a.defaultAgent || "Агент";
  }, [currentCallsign, user, a.defaultAgent]);

  useEffect(() => {
    setGeneratedKey("");
    setRecoveryKeyInput("");
    if (isOpen) {
      setTab(initialTab);
      setError(null);
      setStep("AUTH");
      setIsRecoveryMode(false);
      setShowPassword(false);
      setIsConsentAccepted(false);
      setLegalTab(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (tab === "SIGN_IN" && isRecoveryMode) {
      if (!login.trim()) {
        setError({
          field: "login",
          message: a.errors.enterRecoveryIdentifier || "Укажите логин, позывной или ID агента",
        });
        soundManager.play("error");
        triggerHaptic("error");
        return;
      }
      if (!recoveryKeyInput.trim()) {
        setError({
          field: "recoveryKey",
          message: a.errors.enterRecoveryKey || `Введите резервный ключ доступа (${RECOVERY_KEY_EXAMPLE})`,
        });
        soundManager.play("error");
        triggerHaptic("error");
        return;
      }
      if (password && password.length < 6) {
        setError({ field: "password", message: a.errors.passwordLength });
        soundManager.play("error");
        triggerHaptic("error");
        return;
      }

      setIsLoading(true);
      try {
        const res = recoverAccount
          ? await recoverAccount(login.trim(), recoveryKeyInput.trim(), password || undefined)
          : { success: false, recoveryKey: undefined, error: a.errors.recoveryUnavailable || "Функция восстановления недоступна" };
        if (res.success) {
          soundManager.play("confirm");
          triggerHaptic("success");
          setRecoveryKeyInput("");
          if (res.recoveryKey) {
            setGeneratedKey(res.recoveryKey);
            setStep("RECOVERY_KEY");
          } else {
            onSuccess?.();
            onClose();
          }
        } else {
          setError({
            field: "general",
            message: res.error || a.errors.invalidRecoveryKey || "Неверный идентификатор или резервный ключ доступа",
          });
          soundManager.play("error");
          triggerHaptic("error");
        }
      } catch {
        setError({ field: "general", message: a.errors.networkError });
        soundManager.play("error");
        triggerHaptic("error");
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const loginErr = validateLogin(login, lang);
    if (loginErr) {
      const msg = !login.trim()
        ? a.errors.enterLogin
        : /[а-яА-ЯёЁ]/.test(login)
        ? a.errors.cyrillic
        : /\s/.test(login)
        ? a.errors.spaces
        : a.errors.invalidChars;
      setError({ field: "login", message: msg });
      soundManager.play("error");
      triggerHaptic("error");
      return;
    }

    const passErr = validatePassword(password, lang);
    if (passErr) {
      const msg = !password ? a.errors.enterPassword : a.errors.passwordLength;
      setError({ field: "password", message: msg });
      soundManager.play("error");
      triggerHaptic("error");
      return;
    }

    if (!isConsentAccepted) {
      setError({
        field: "general",
        message: a.errors.acceptConsent || "Примите Пользовательское соглашение и Политику конфиденциальности",
      });
      soundManager.play("error");
      triggerHaptic("error");
      return;
    }

    setIsLoading(true);
    try {
      if (tab === "CREATE_PROFILE") {
        // Ленивая регистрация: привязка текущего гостя к логину и паролю
        const res = await linkAccount(login, password);
        if (res.success) {
          soundManager.play("confirm");
          triggerHaptic("success");
          if (res.recoveryKey) {
            setGeneratedKey(res.recoveryKey);
            setStep("RECOVERY_KEY");
          } else {
            onSuccess?.();
            onClose();
          }
        } else {
          setError({
            field: res.error === a.errors.networkError ? "general" : "login",
            message: res.error || a.errors.linkAccountError || "Ошибка привязки аккаунта",
          });
          soundManager.play("error");
          triggerHaptic("error");
        }
      } else {
        // Вход в существующий аккаунт
        const res = await signIn(login, password);
        if (res.success) {
          soundManager.play("confirm");
          triggerHaptic("success");
          onSuccess?.();
          onClose();
        } else {
          setError({ field: "general", message: res.error || a.errors.invalidCredentials });
          soundManager.play("error");
          triggerHaptic("error");
        }
      }
    } catch (err: any) {
      console.error("[AuthModal] Auth error:", err);
      setError({ field: "general", message: a.errors.networkError });
      soundManager.play("error");
      triggerHaptic("error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecoveryKeyComplete = () => {
    setGeneratedKey("");
    onSuccess?.();
    onClose();
  };

  // Точечная классификация ошибок по структурированному полю (без языковых регулярок)
  const isLoginError = error?.field === "login";
  const isPasswordError = error?.field === "password";
  const isRecoveryKeyError = error?.field === "recoveryKey";
  const isGeneralError = error?.field === "general";

  const loginBorderClass = isLoginError
    ? "border-accent-danger focus:border-accent-danger focus:ring-1 focus:ring-accent-danger/40"
    : "border-white/10 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40";

  const recoveryKeyBorderClass = isRecoveryKeyError
    ? "border-accent-danger focus:border-accent-danger focus:ring-1 focus:ring-accent-danger/40"
    : "border-white/10 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40";

  const passwordBorderClass = isPasswordError
    ? "border-accent-danger focus:border-accent-danger focus:ring-1 focus:ring-accent-danger/40"
    : "border-white/10 focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40";

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={step === "RECOVERY_KEY" ? handleRecoveryKeyComplete : onClose}
        title={
          step === "RECOVERY_KEY"
            ? (a.recoveryFormTitle || "СЕКРЕТНЫЙ ФОРМУЛЯР")
            : tab === "CREATE_PROFILE"
            ? (a.createProfileTitle || "СОЗДАНИЕ ПРОФИЛЯ")
            : a.signInTitle
        }
        maxWidth="max-w-md"
        showCloseButton={true}
        scrollable={true}
        portal={true}
        zIndexClass={zIndexClass}
        className={`p-5 sm:p-6 text-left ${isRecoveryMode ? "auth-recovery" : ""}`}
      >
      {step === "RECOVERY_KEY" ? (
        <RecoveryKeyView
          recoveryKey={generatedKey}
          login={login}
          onComplete={handleRecoveryKeyComplete}
        />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 mb-1 mt-1">
          {/* Статичный и элегантный переключатель режима (без мерцаний и пульсаций) */}
          <div className="flex p-1 rounded-neo-control bg-background-surface/85 sm:bg-background-surface/50 border border-white/5 sm:backdrop-blur-md gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTab("CREATE_PROFILE");
                setIsRecoveryMode(false);
                setError(null);
                soundManager.play("click");
              }}
              className={`flex-1 min-h-[44px] py-2 px-3 rounded-neo-card-compact text-xs font-bold uppercase tracking-wider transition-colors duration-200 cursor-pointer touch-manipulation select-none flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                tab === "CREATE_PROFILE"
                  ? "bg-background-panel text-white border border-white/10 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200 bg-transparent border border-transparent"
              }`}
            >
              <Icons.Shield />
              <span>{a.createProfileTab || "Создать профиль"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab("SIGN_IN");
                setError(null);
                soundManager.play("click");
              }}
              className={`flex-1 min-h-[44px] py-2 px-3 rounded-neo-card-compact text-xs font-bold uppercase tracking-wider transition-colors duration-200 cursor-pointer touch-manipulation select-none flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                tab === "SIGN_IN"
                  ? "bg-background-panel text-white border border-white/10 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200 bg-transparent border border-transparent"
              }`}
            >
              <span>{a.signInTab || "Вход"}</span>
            </button>
          </div>

          {/* Контейнер с фиксированной минимальной высотой для предотвращения скачков интерфейса (Layout Shift) */}
          <div className="auth-fields min-h-[350px] sm:min-h-[360px] flex flex-col justify-between">
            <div className="flex flex-col gap-2.5">
              {error?.message !== a.errors.networkError && <ProfileStorageNotice />}
              {/* Информационный текст */}
              <p className="text-[11px] font-sans text-zinc-400 leading-relaxed">
                {tab === "CREATE_PROFILE"
                  ? isAnonymous
                    ? (a.createProfileDescAnon || "Привяжите логин и пароль к текущему досье: весь рейтинг, монеты и аватар перенесутся без потерь.")
                    : (a.createProfileDescAuth || "Задайте логин и пароль для доступа к профилю на любых устройствах.")
                  : a.signInDesc}
              </p>

              {/* На вкладке «Создать профиль»: предзаполненное поле текущей личности игрока */}
              {tab === "CREATE_PROFILE" && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-callsign" className="text-[11px] font-sans font-bold uppercase text-zinc-400">
                      {a.callsignLabel || "ПОЗЫВНОЙ / ИМЯ"}
                    </label>
                    <span className="text-[11px] font-sans text-blue-400 uppercase tracking-wider">
                      {a.currentIdentity || "Текущая личность"}
                    </span>
                  </div>
                  <Input
                    id="auth-callsign"
                    type="text"
                    value={callsign}
                    readOnly
                    disabled
                    aria-label={a.callsignLabel || "ПОЗЫВНОЙ / ИМЯ"}
                    className="bg-black/40 border-white/5 text-base font-mono text-zinc-300 opacity-70 cursor-not-allowed select-none"
                  />
                </div>
              )}

              {/* Стеклянное поле ввода Логина с резервированием места под ошибку */}
              <div className="auth-field relative pb-9">
                <label htmlFor="auth-login" className="text-[11px] font-sans font-bold uppercase text-zinc-400 block mb-1">
                  {tab === "SIGN_IN" && isRecoveryMode ? (a.recoveryLoginLabel || "ЛОГИН, ПОЗЫВНОЙ ИЛИ ID") : a.login}
                </label>
                <Input
                  id="auth-login"
                  type="text"
                  value={login}
                  onChange={(e) => {
                    setLogin(e.target.value);
                    setError(null);
                  }}
                  placeholder="agent_77"
                  autoCapitalize="none"
                  autoCorrect="off"
                  maxLength={64}
                  hasError={isLoginError}
                  className={`bg-black/30 ${loginBorderClass} text-base font-mono text-white placeholder:text-zinc-500 transition-colors duration-200`}
                  autoFocus
                />
                {isLoginError && (
                  <p className="absolute left-0 bottom-0 text-accent-danger text-xs font-sans whitespace-normal break-words leading-tight w-full">
                    {error.message}
                  </p>
                )}
              </div>

              {tab === "SIGN_IN" && isRecoveryMode && (
                <div className="auth-field relative pb-9">
                  <label htmlFor="auth-recovery-key" className="text-[11px] font-sans font-bold uppercase text-zinc-400 block mb-1">
                    {a.recoveryKeyLabel || "РЕЗЕРВНЫЙ КЛЮЧ ДОСТУПА"}
                  </label>
                  <Input
                    id="auth-recovery-key"
                    type="text"
                    value={recoveryKeyInput}
                    onChange={(e) => {
                      setRecoveryKeyInput(e.target.value.toUpperCase());
                      setError(null);
                    }}
                    placeholder={RECOVERY_KEY_EXAMPLE}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    maxLength={24}
                    hasError={isRecoveryKeyError}
                    className={`bg-black/30 ${recoveryKeyBorderClass} text-base font-mono text-white placeholder:text-zinc-500 transition-colors duration-200`}
                  />
                  {isRecoveryKeyError && (
                    <p className="absolute left-0 bottom-0 text-accent-danger text-xs font-sans whitespace-normal break-words leading-tight w-full">
                      {error.message}
                    </p>
                  )}
                </div>
              )}

              {/* Стеклянное поле ввода Пароля с кнопкой-глазом и резервированием места под ошибку */}
              <div className="auth-field relative pb-9">
                <label htmlFor="auth-password" className="text-[11px] font-sans font-bold uppercase text-zinc-400 block mb-1">
                  {tab === "SIGN_IN" && isRecoveryMode ? (a.newPasswordOptional || "НОВЫЙ ПАРОЛЬ (НЕОБЯЗАТЕЛЬНО)") : a.password}
                </label>
                <div className="relative">
                  <Input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="••••••••"
                    maxLength={32}
                    hasError={isPasswordError}
                    className={`bg-black/30 ${passwordBorderClass} pr-12 text-base font-mono text-white placeholder:text-zinc-500 transition-colors duration-200`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? (a.hidePassword || "Скрыть пароль") : (a.showPassword || "Показать пароль")}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-neo-card-compact text-zinc-400 hover:text-white transition-colors cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
                    title={showPassword ? (a.hidePassword || "Скрыть пароль") : (a.showPassword || "Показать пароль")}
                  >
                    {showPassword ? <Icons.EyeOff /> : <Icons.Eye />}
                  </button>
                </div>
                {isPasswordError && (
                  <p className="absolute left-0 bottom-0 text-accent-danger text-xs font-sans whitespace-normal break-words leading-tight w-full">
                    {error.message}
                  </p>
                )}
              </div>

              {/* Общая ошибка, если она не относится к конкретному полю */}
              {isGeneralError && (
                <p className="text-accent-danger text-xs font-sans whitespace-normal break-words leading-tight text-center -mt-1">
                  {error.message}
                </p>
              )}

              {tab === "SIGN_IN" && (
                <div className="flex justify-end -mt-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      soundManager.play("click");
                      const scroller = e.currentTarget.closest(".modal-content-scrollable");
                      setIsRecoveryMode((prev) => !prev);
                      setError(null);
                      scroller?.scrollTo?.({ top: 0 });
                    }}
                    className="min-h-[44px] inline-flex items-center px-1 rounded-neo-card-compact text-[11px] font-mono text-blue-400 hover:text-blue-300 underline underline-offset-2 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
                  >
                    {isRecoveryMode ? (a.backToPasswordLogin || "← Войти по паролю") : (a.recoverByKey || "Восстановить по резервному ключу")}
                  </button>
                </div>
              )}
            </div>

            {/* Согласие с Пользовательским соглашением и Политикой конфиденциальности */}
            <label className="flex items-start gap-2 pt-2 text-[11px] font-sans text-zinc-400 leading-snug cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isConsentAccepted}
                onChange={(e) => {
                  setIsConsentAccepted(e.target.checked);
                  setError(null);
                }}
                className="mt-0.5 h-4 w-4 rounded border-white/20 bg-black/40 text-accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 shrink-0 cursor-pointer"
              />
              <span>
                {a.consentPrefix || "Я согласен с"}{" "}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    soundManager.play("tapMenu");
                    setLegalTab("terms");
                  }}
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2 cursor-pointer rounded-neo-card-compact focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
                >
                  {a.termsOfUse || "Пользовательским соглашением"}
                </button>{" "}
                {a.and || "и"}{" "}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    soundManager.play("tapMenu");
                    setLegalTab("privacy");
                  }}
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2 cursor-pointer rounded-neo-card-compact focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
                >
                  {a.privacyPolicy || "Политикой конфиденциальности"}
                </button>{" "}
                (16+)
              </span>
            </label>

            {/* Кнопки формы: строго w-full */}
            <div className="auth-actions flex flex-col gap-2 mt-auto pt-3">
              <Button
                variant="primary"
                fullWidth
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] text-xs font-bold uppercase tracking-wider active:scale-95 cursor-pointer bg-accent-primary hover:bg-blue-600 text-white rounded-neo-control shadow-none"
              >
                {isLoading
                  ? a.checking
                  : tab === "CREATE_PROFILE"
                  ? (a.saveAndActivate || "СОХРАНИТЬ И АКТИВИРОВАТЬ")
                  : isRecoveryMode
                  ? (a.restoreAccess || "ВОССТАНОВИТЬ ДОСТУП")
                  : a.signInBtn}
              </Button>

              <Button
                variant="secondary"
                fullWidth
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] text-[11px] font-black uppercase tracking-widest cursor-pointer bg-background-surface/40 hover:bg-background-surface/70 border border-white/5 text-zinc-400 hover:text-white rounded-neo-control"
              >
                {a.cancel}
              </Button>
            </div>
          </div>
        </form>
      )}

      </Modal>

      <LegalModal
        isOpen={legalTab !== null}
        initialTab={legalTab ?? "terms"}
        onClose={() => setLegalTab(null)}
        zIndexClass="z-[75]"
      />
    </>
  );
};
