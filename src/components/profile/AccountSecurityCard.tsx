import React from 'react';
import { Button } from '../ui/Button';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useTranslation } from '../../i18n/context';

export interface AccountSecurityCardProps {
  isAnonymous: boolean;
  isAccountProtectedSuccess: boolean;
  onOpenAuthModal?: () => void;
  onOpenLoginModal?: () => void;
  onOpenCreateProfile?: () => void;
  translations?: {
    accountSecured?: string;
    saveProgress?: string;
    saveProgressDesc?: string;
    localSyncNotice?: string;
    createOrSignIn?: string;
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
  const { t } = useTranslation();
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

  return (
    <div className="neo-card rounded-neo-panel p-2.5 sm:p-3.5 flex flex-col gap-1.5 sm:gap-2 text-left shrink-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-black tracking-wider uppercase text-white">
          {p.saveProgress || t.profile.saveProgress}
        </h3>
      </div>

      <p className="text-[11px] sm:text-xs font-sans text-zinc-300 leading-snug">
        {p.saveProgressDesc || t.profile.saveProgressDesc}
      </p>

      {!isSupabaseConfigured && (
        <p className="hidden sm:block text-[11px] font-sans text-zinc-400 leading-snug">
          {p.localSyncNotice || t.profile.localSyncNotice}
        </p>
      )}

      <Button
        variant="primary"
        fullWidth
        onClick={handleOpenModal}
        className="w-full min-h-[44px] text-xs font-bold uppercase tracking-wider mt-0.5"
      >
        {p.createOrSignIn || t.profile.createOrSignIn}
      </Button>
    </div>
  );
};
