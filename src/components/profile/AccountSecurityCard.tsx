import React from 'react';
import { Button } from '../ui/Button';
import { isSupabaseConfigured } from '../../lib/supabase';

export interface AccountSecurityCardProps {
  isAnonymous: boolean;
  isAccountProtectedSuccess: boolean;
  onOpenAuthModal?: () => void;
  onOpenLoginModal?: () => void;
  onOpenCreateProfile?: () => void;
  translations?: {
    accountSecured?: string;
    saveProgress?: string;
    loginLink?: string;
    saveWarning?: string;
    uniqueLogin?: string;
    password?: string;
    protectAccount?: string;
    saving?: string;
  };
  // Для обратной совместимости (устаревшие пропсы, игнорируются)
  accountLogin?: string;
  setAccountLogin?: (val: string) => void;
  accountPassword?: string;
  setAccountPassword?: (val: string) => void;
  accountError?: string | null;
  setAccountError?: (err: string | null) => void;
  isAccountLinking?: boolean;
  onLinkAccount?: () => void;
}

export const AccountSecurityCard: React.FC<AccountSecurityCardProps> = ({
  isAnonymous,
  isAccountProtectedSuccess,
  onOpenAuthModal,
  onOpenLoginModal,
  onOpenCreateProfile,
  translations: p = {},
}) => {
  const handleOpenModal = () => {
    if (onOpenAuthModal) {
      onOpenAuthModal();
    } else if (onOpenCreateProfile) {
      onOpenCreateProfile();
    } else if (onOpenLoginModal) {
      onOpenLoginModal();
    }
  };

  // Если аккаунт уже защищен или привязка прошла успешно — ничего не отображаем (убираем лишний визуальный шум)
  if (!isAnonymous || isAccountProtectedSuccess) {
    return null;
  }

  const archiveBadgeLabel = isSupabaseConfigured
    ? "Облако Supabase"
    : "Локальный серверный архив";

  return (
    <div className="neo-card rounded-neo-panel p-2.5 sm:p-3.5 flex flex-col gap-1.5 sm:gap-2 text-left shrink-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-black tracking-wider uppercase text-white">
          {p.saveProgress || "СОХРАНЕНИЕ ПРОГРЕССА"}
        </h3>
        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold uppercase tracking-wider text-blue-300">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
          {archiveBadgeLabel}
        </span>
      </div>

      <p className="text-[11px] sm:text-xs font-sans text-zinc-300 leading-snug">
        Создайте профиль, чтобы навсегда сохранить текущий рейтинг, статистику и монеты.
      </p>

      {!isSupabaseConfigured && (
        <p className="hidden sm:block text-[11px] font-mono text-zinc-400 leading-snug">
          Автономный архив: прогресс, достижения и история матчей хранятся в локальной базе SQLite сервера с резервной копией на устройстве.
        </p>
      )}

      <Button
        variant="primary"
        fullWidth
        onClick={handleOpenModal}
        className="w-full min-h-[44px] text-xs font-bold uppercase tracking-wider mt-0.5"
      >
        СОЗДАТЬ ПРОФИЛЬ / ВОЙТИ
      </Button>
    </div>
  );
};
