import React, { useState, useEffect } from 'react';
import type { UserProfile } from '../types/profile';
import { useTranslation } from '../i18n/context';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { getCharacterPortraitPath } from '../constants/characterImages';
import { CANONICAL_GAME_MODE_NAMES } from '../constants/gameMeta';
import { validatePlayerName } from '../utils/nameFilter';
import { localizeGuestCallsign } from '../utils/guestManager';
import { localizeRank } from '../utils/matchRewards';
import { useAuthSafe } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { AuthModal } from './auth';
import { Modal } from './ui/Modal';
import { Toast } from './Toast';
import { claimGuestMatch, listClaimableMatches, subscribeToRecoveredMatches } from '../utils/matchRecovery';
import {
  ProfileIcons,
  AvatarPickerModal,
  AccountSecurityCard,
  ProfileStatsGrid,
  MatchHistorySection,
  ModeStatsSection,
  AchievementsSection,
  AGENT_AVATARS,
} from './profile';

export { AGENT_AVATARS };

export interface ProfileScreenProps {
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onOpenSettings?: () => void;
  onBack?: () => void;
}

const PROFILE_TABS_META = [
  { id: "overview", defaultLabel: "Сводка", Icon: ProfileIcons.User },
  { id: "modes", defaultLabel: "Режимы", Icon: ProfileIcons.Activity },
  { id: "achievements", defaultLabel: "Награды", Icon: ProfileIcons.Award },
] as const;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  onUpdateProfile,
  onOpenSettings,
  onBack,
}) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  const p = t.profile || {
    title: 'ПРОФИЛЬ',
    back: 'Назад',
    level: 'УРОВЕНЬ',
    online: 'В сети',
    statsTab: 'Статистика',
    historyTab: 'История матчей',
    save: 'Сохранить',
    editCallsign: 'Изменить позывной',
    viewCallsign: 'Полный позывной',
    changeAvatar: 'Сменить аватар',
    rating: 'РЕЙТИНГ',
    winrate: 'ВИНРЕЙТ',
    totalGames: 'ВСЕГО ИГР',
    gamesUnit: 'ИГР',
    wins: 'ПОБЕД:',
    losses: 'ПОРАЖЕНИЙ:',
    sideBalance: 'БАЛАНС СТОРОН',
    detective: 'СЫЩИК',
    maniac: 'МАНЬЯК',
    recentMatches: 'ПОСЛЕДНИЕ МАТЧИ',
    emptyHistory: 'История игр пуста. Сыграйте матч, чтобы увидеть результаты здесь.',
    win: 'ПОБЕДА',
    loss: 'ПОРАЖЕНИЕ',
    draw: 'НИЧЬЯ',
    claimGuestMatch: 'Привязать гостевой матч',
    claimGuestMatchError: 'Не удалось привязать матч. Попробуйте ещё раз.',
    rolePrefix: 'Роль:',
    selectAvatar: 'ВЫБЕРИТЕ АВАТАР',
    close: 'Закрыть',
    accountSecured: 'АККАУНТ ЗАЩИЩЕН',
    saveProgress: 'СОХРАНЕНИЕ ПРОГРЕССА',
    loginLink: 'Войти в аккаунт →',
    saveWarning: 'Внимание: мы не собираем вашу почту. Если вы забудете пароль, восстановить аккаунт будет невозможно. Запомните ваши данные!',
    uniqueLogin: 'Уникальный Логин (только латиница и цифры)',
    password: 'Пароль',
    protectAccount: 'Защитить аккаунт',
    saving: 'Сохранение...',
    tabs: {
      overview: 'Сводка',
      modes: 'Режимы',
      achievements: 'Награды',
    },
    defaultCallsign: 'Агент',
    idCopied: 'ID скопирован в буфер обмена',
    invalidCallsign: 'Недопустимый позывной',
    levelShort: 'УР.',
    cloudProfile: 'Облачный профиль',
    localProfile: 'Локальный профиль',
    copyIdTitle: 'Скопировать ID в буфер обмена',
    copy: 'Копировать',
    coins: 'МОНЕТЫ',
    deleteData: 'Удалить данные',
    deleteAccountTitle: 'Удаление аккаунта',
    deleteAccountConfirm: 'Вы уверены? Аккаунт, рейтинг, статистика и все локальные ключи будут безвозвратно удалены.',
    cancel: 'Отмена',
    deleting: 'Удаление...',
    delete: 'Удалить',
    accountDeleted: 'Аккаунт и локальные данные удалены',
    deleteAccountError: 'Не удалось удалить аккаунт',
    modes: {
      MANIAC_VS_OPERATIVE: CANONICAL_GAME_MODE_NAMES.MANIAC_VS_OPERATIVE,
      THIEF_HUNT: CANONICAL_GAME_MODE_NAMES.THIEF_HUNT,
      SECRET_SERVICE: CANONICAL_GAME_MODE_NAMES.SECRET_SERVICE,
      LINE_UP: CANONICAL_GAME_MODE_NAMES.LINE_UP,
    },
  };
  const profileTabs = PROFILE_TABS_META.map((tab) => ({
    ...tab,
    label: p.tabs?.[tab.id] || tab.defaultLabel,
  }));

  const [isEditing, setIsEditing] = useState(false);
  const [isCallsignOpen, setIsCallsignOpen] = useState(false);
  const rawCallsign = profile.agentName || profile.nickname || p.defaultCallsign || (lang === 'en' ? 'Agent' : 'Агент');
  const callsign = localizeGuestCallsign(rawCallsign, lang);
  const [nicknameInput, setNicknameInput] = useState(profile.agentName || profile.nickname || '');
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  const [isMatchHistoryOpen, setIsMatchHistoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'modes' | 'achievements'>('overview');

  // Логика аутентификации и защиты аккаунта
  const { isAnonymous, session, deleteAccount } = useAuthSafe();
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [claimable, setClaimable] = useState<Awaited<ReturnType<typeof listClaimableMatches>>>([]);
  const [claiming, setClaiming] = useState(false);
  const [claimFailed, setClaimFailed] = useState(false);

  useEffect(() => {
    if (!isMatchHistoryOpen || isAnonymous || !session) return;
    let active = true;
    const refresh = () => {
      void listClaimableMatches().then(matches => {
        if (active) setClaimable(matches);
      }).catch(() => {});
    };
    refresh();
    const unsubscribe = subscribeToRecoveredMatches(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [isMatchHistoryOpen, isAnonymous, session]);

  const claimMatch = async (matchId: string, seatNo: number) => {
    if (isAnonymous || !session || claiming) return;
    setClaiming(true);
    setClaimFailed(false);
    try {
      setClaimFailed(!await claimGuestMatch(matchId, seatNo, session.access_token));
    } catch {
      setClaimFailed(true);
    } finally {
      setClaiming(false);
    }
  };
  const [isAccountProtectedSuccess, setIsAccountProtectedSuccess] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"CREATE_PROFILE" | "SIGN_IN">("CREATE_PROFILE");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleCopyUserId = async (userId?: string) => {
    if (!userId) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(userId);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = userId;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      soundManager.play("click");
      triggerHaptic("success");
      setToastMessage(p.idCopied || "ID скопирован в буфер обмена");
    } catch (err) {
      console.error("Ошибка при копировании ID:", err);
    }
  };

  // Расчет статистики
  const totalGames = profile.matchesPlayed || (profile.stats?.wins || 0) + (profile.stats?.losses || 0);
  const totalWins = (profile.winsDetective || 0) + (profile.winsManiac || 0) || (profile.stats?.wins || 0);
  const winRate = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : 0;
  const currentMmr = profile.mmr ?? 1000;
  const winsDet = profile.winsDetective ?? profile.stats?.wins ?? 0;
  const winsMan = profile.winsManiac ?? 0;
  const lawVsSyndicateTotal = winsDet + winsMan;
  const lawRatio = lawVsSyndicateTotal > 0 ? Math.round((winsDet / lawVsSyndicateTotal) * 100) : 50;

  const currentAvatarId = profile.avatarId || (profile.avatar?.startsWith('c') ? profile.avatar : 'c1');
  const avatarPortraitUrl = getCharacterPortraitPath(currentAvatarId);

  const handleSaveNickname = () => {
    // Защита от XSS и инъекций разметки: санитизация спецсимволов и ограничение длины
    const sanitized = nicknameInput.replace(/[<>'"&]/g, '').trim().slice(0, 20);
    const validation = validatePlayerName(sanitized, lang);
    if (!validation.isValid) {
      soundManager.play('deny');
      triggerHaptic('error');
      setNicknameError(validation.error || p.invalidCallsign || (lang === 'en' ? 'Invalid callsign' : 'Недопустимый позывной'));
      return;
    }
    setNicknameError(null);
    soundManager.play('click');
    triggerHaptic('success');
    onUpdateProfile({ nickname: sanitized, agentName: sanitized });
    setIsEditing(false);
  };

  const handleSelectAvatar = (avatarId: string) => {
    soundManager.play('click');
    triggerHaptic('light');
    onUpdateProfile({ avatarId, avatar: avatarId });
    setIsAvatarPickerOpen(false);
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getModeLabel = (mode?: string) => {
    if (!mode) return p.modes?.MANIAC_VS_OPERATIVE || 'Матч';
    const modeKey = mode as keyof typeof p.modes;
    return p.modes?.[modeKey] || mode;
  };

  // Горячая клавиша Escape для удобного возврата в главное меню на десктопе
  useEffect(() => {
    if (!onBack) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !isAvatarPickerOpen &&
        !isLoginModalOpen &&
        !isMatchHistoryOpen &&
        !isEditing
      ) {
        soundManager.play('tapMenu');
        triggerHaptic('light');
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack, isAvatarPickerOpen, isLoginModalOpen, isMatchHistoryOpen, isEditing]);

  return (
    <div className="h-full w-full max-h-[100dvh] bg-transparent text-zinc-100 flex flex-col font-sans select-none overflow-hidden relative">
      {/* Шапка экрана */}
      <header className="relative z-20 shrink-0 bg-background-main/95 border-b border-border-subtle px-3.5 sm:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onBack && (
            <button
              onClick={() => {
                soundManager.play('tapMenu');
                triggerHaptic('light');
                onBack();
              }}
              aria-label={p.back || "Назад"}
              title={p.back || "Назад"}
              className="hidden md:inline-flex w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control bg-neo-glass/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.08] active:scale-95 items-center justify-center text-zinc-300 hover:text-white transition-[transform,background-color,border-color,color] cursor-pointer touch-manipulation"
            >
              <ProfileIcons.ChevronLeft />
            </button>
          )}
          <h1 className="text-base sm:text-lg font-display font-black tracking-widest uppercase text-white leading-tight">
            {p.title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {onOpenSettings && (
            <button
              onClick={() => {
                soundManager.play('tapMenu');
                triggerHaptic('light');
                onOpenSettings();
              }}
              aria-label={t.settings?.title || "Настройки"}
              title={t.settings?.title || "Настройки"}
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control bg-neo-glass/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.08] active:scale-95 flex items-center justify-center text-zinc-300 hover:text-white transition-[transform,background-color,border-color,color] cursor-pointer touch-manipulation"
            >
              <ProfileIcons.Settings className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* Основной контент: строго помещается в 100dvh на сводке без скролла страницы */}
      <div className="flex-1 min-h-0 max-w-4xl w-full mx-auto px-3 py-2 sm:p-5 flex flex-col gap-2 sm:gap-3.5 overflow-hidden">
        
        {/* Карточка агента (компактная, без лишних вложенных рамок и шума) */}
        <div className="neo-card rounded-neo-panel flex flex-col shrink-0 overflow-hidden">
          <div className="flex items-center gap-3 sm:gap-4 p-2.5 sm:p-4">
            {/* Портрет */}
            <div className="relative group shrink-0">
              <div className="w-16 h-[74px] sm:w-20 sm:h-24 rounded-neo-card overflow-hidden bg-background-surface border border-white/15 relative">
                <img
                  src={avatarPortraitUrl}
                  alt="Avatar"
                  className="w-full h-full object-cover filter contrast-110"
                />
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play('click');
                    triggerHaptic('light');
                    setIsAvatarPickerOpen(true);
                  }}
                  className="absolute inset-0 bg-neo-scrim/60 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 flex flex-col items-center justify-center gap-1 text-white transition-opacity cursor-pointer touch-manipulation"
                  title={p.changeAvatar}
                >
                  <ProfileIcons.Camera className="w-4 h-4" />
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider">
                    {p.changeAvatar}
                  </span>
                </button>
              </div>
              <span className="neo-agent-sticker absolute -bottom-1.5 -right-1.5 z-20">
                {p.levelShort || 'УР.'} {profile.level || 1}
              </span>
            </div>

            {/* Позывной, ранг и статусы */}
            <div className="flex flex-col items-start gap-1 sm:gap-1.5 min-w-0 flex-1 text-left">
              <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap text-[11px] font-mono">
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  {p.online}
                </span>
                <span
                  data-testid="profile-storage-mode-badge"
                  className="inline-flex items-center gap-1 font-bold uppercase text-blue-300"
                >
                  {isSupabaseConfigured ? (p.cloudProfile || 'Облачный профиль') : (p.localProfile || 'Локальный профиль')}
                </span>
              </div>

              {isEditing ? (
                <div className="flex flex-col gap-1 w-full max-w-xs items-start">
                  <div className="flex items-center gap-1.5 w-full">
                    <input
                      type="text"
                      value={nicknameInput}
                      onChange={(e) => {
                        setNicknameInput(e.target.value);
                        setNicknameError(null);
                      }}
                      maxLength={20}
                      className={`flex-1 min-w-0 min-h-[44px] bg-background-surface border ${nicknameError ? 'border-accent-danger' : 'border-white/20'} rounded-lg px-2.5 py-1.5 text-base [@media(hover:hover)_and_(pointer:fine)]:text-sm font-black font-mono text-white focus:outline-none`}
                      autoFocus
                    />
                    <Button
                      variant="primary"
                      onClick={handleSaveNickname}
                      className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-wider !rounded-lg shrink-0"
                    >
                      {p.save}
                    </Button>
                  </div>
                  {nicknameError && (
                    <span className="text-[11px] font-mono text-rose-400 leading-tight">
                      {nicknameError}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex w-full min-w-0 max-w-full items-center gap-1">
                  <h2 className="min-w-0 flex-1 max-w-xs sm:max-w-md text-lg sm:text-2xl font-display font-black uppercase tracking-wider text-white">
                    <button
                      type="button"
                      className="block w-full min-h-[44px] min-w-[44px] py-1.5 whitespace-normal break-words [overflow-wrap:anywhere] leading-tight rounded-lg underline decoration-dotted decoration-zinc-500 underline-offset-4 cursor-pointer touch-manipulation focus-visible:ring-2 focus-visible:ring-accent-primary text-left"
                      title={p.viewCallsign}
                      onClick={() => setIsCallsignOpen(true)}
                    >
                      {callsign}
                    </button>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.play('click');
                      triggerHaptic('light');
                      setIsEditing(true);
                    }}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 grid place-items-center rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer touch-manipulation"
                    title={p.editCallsign}
                    aria-label={p.editCallsign}
                  >
                    <ProfileIcons.Edit className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {profile.rank && (
                <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                    {localizeRank(profile.rank, lang)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Строка полного ID игрока на всю ширину без разрыва UUID */}
          <div className="border-t border-white/10 px-2.5 sm:px-4 py-1 bg-background-main/30">
            <button
              type="button"
              disabled={!profile.id}
              onClick={() => handleCopyUserId(profile.id)}
              title={p.copyIdTitle || "Скопировать ID в буфер обмена"}
              className="w-full min-h-[44px] inline-flex items-center justify-between gap-2 px-2 py-1.5 rounded-neo-control hover:bg-white/[0.06] active:scale-[0.99] text-zinc-400 hover:text-white transition-colors cursor-pointer touch-manipulation select-none"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                <span className="text-zinc-400 text-[11px] font-mono shrink-0">ID:</span>
                <span className="text-zinc-200 text-[11px] sm:text-xs font-mono font-medium whitespace-nowrap overflow-x-auto custom-scrollbar">
                  {profile.id || "—"}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold uppercase tracking-wider text-blue-300 shrink-0">
                <ProfileIcons.Copy className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="hidden xs:inline">{p.copy || 'Копировать'}</span>
              </span>
            </button>
          </div>

          {/* Полоса ключевых метрик */}
          <div className="border-t border-white/10 grid grid-cols-3 bg-background-main/50">
            <div className="px-2.5 py-2 sm:px-4 border-r border-white/10">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                {p.rating}
              </div>
              <div className="text-base sm:text-xl font-display font-black text-blue-200 leading-tight mt-0.5 tabular-nums">
                {currentMmr}
              </div>
            </div>
            <div className="px-2.5 py-2 sm:px-4 border-r border-white/10">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                {p.coins || 'МОНЕТЫ'}
              </div>
              <div className="text-base sm:text-xl font-display font-black text-amber-400 leading-tight mt-0.5 flex items-center gap-1 tabular-nums">
                <ProfileIcons.Coin className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{profile.cash?.toLocaleString(locale) || 0}</span>
              </div>
            </div>
            <div className="px-2.5 py-2 sm:px-4">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                {p.winrate}
              </div>
              <div className="text-base sm:text-xl font-display font-black text-white leading-tight mt-0.5 tabular-nums">
                {winRate}%
              </div>
            </div>
          </div>
        </div>

        {/* Переключатель разделов профиля */}
        <div className="bg-background-surface border border-border-subtle rounded-neo-panel p-1 grid grid-cols-3 gap-1 shrink-0">
          {profileTabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => {
                soundManager.play('tapMenu');
                triggerHaptic('light');
                setActiveTab(id);
              }}
              className="neo-tab min-h-[44px] min-w-[44px] py-2 flex items-center justify-center gap-1.5 rounded-neo-control text-xs font-mono font-black uppercase tracking-wider touch-manipulation cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-3 overflow-hidden">
            {/* Защита аккаунта / Сохранение прогресса */}
            <AccountSecurityCard
              isAnonymous={isAnonymous}
              isAccountProtectedSuccess={isAccountProtectedSuccess}
              onOpenAuthModal={() => {
                setAuthModalTab("CREATE_PROFILE");
                setIsLoginModalOpen(true);
              }}
              onOpenLoginModal={() => {
                setAuthModalTab("SIGN_IN");
                setIsLoginModalOpen(true);
              }}
              translations={p}
            />

            {/* Статистика */}
            <ProfileStatsGrid
              currentMmr={currentMmr}
              winRate={winRate}
              totalWins={totalWins}
              totalGames={totalGames}
              winsDet={winsDet}
              winsMan={winsMan}
              lawRatio={lawRatio}
              translations={p}
            />

            {/* Компактные действия профиля: история матчей и удаление аккаунта */}
            <div className="flex items-center gap-2 shrink-0">
              <Card
                as="button"
                variant="interactive"
                onClick={() => {
                  soundManager.play('tapMenu');
                  triggerHaptic('light');
                  setIsMatchHistoryOpen(true);
                }}
                className="flex-1 min-h-[44px] px-3 py-2 flex items-center justify-between cursor-pointer group touch-manipulation"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ProfileIcons.Activity className="w-4 h-4 text-zinc-400 group-hover:text-white shrink-0" />
                  <span className="text-xs font-black uppercase tracking-wider text-white text-left leading-tight">
                    {p.recentMatches} {profile.recentMatches && profile.recentMatches.length > 0 ? `(${profile.recentMatches.length})` : ''}
                  </span>
                </div>
                <ProfileIcons.ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-white shrink-0" />
              </Card>

              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  soundManager.play('tapMenu');
                  setDeleteError(null);
                  setIsDeleteConfirmOpen(true);
                }}
                className="min-h-[44px] px-3 text-[11px] font-bold uppercase tracking-wider text-rose-400 border border-rose-500/25 bg-rose-950/15 hover:bg-rose-950/30 shrink-0"
              >
                {p.deleteData || 'Удалить данные'}
              </Button>
            </div>
          </div>
        )}

        {activeTab === 'modes' && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pb-2">
            <ModeStatsSection stats={profile.detailedStats} />
          </div>
        )}

        {activeTab === 'achievements' && (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain custom-scrollbar pb-2">
            <AchievementsSection
              unlockedAchievements={profile.unlockedAchievements}
              achievementProgress={profile.achievementProgress}
            />
          </div>
        )}

      </div>

      {/* Модальное окно подтверждения удаления аккаунта (152-ФЗ / Google Play / RuStore) */}
      <Modal
        isOpen={isDeleteConfirmOpen}
        onClose={() => {
          if (!isDeletingAccount) {
            setIsDeleteConfirmOpen(false);
            setDeleteError(null);
          }
        }}
        title={p.deleteAccountTitle || "Удаление аккаунта"}
        variant="danger"
        maxWidth="max-w-sm"
      >
        <div className="flex flex-col gap-3 text-left">
          <p className="text-xs font-sans text-rose-200 leading-relaxed">
            {p.deleteAccountConfirm || "Вы уверены? Аккаунт, рейтинг, статистика и все локальные ключи будут безвозвратно удалены."}
          </p>
          {deleteError && (
            <p className="text-xs font-mono text-rose-400">{deleteError}</p>
          )}
          <div className="flex gap-2 pt-1">
            <Button
              variant="secondary"
              type="button"
              disabled={isDeletingAccount}
              onClick={() => {
                soundManager.play('tapMenu');
                setIsDeleteConfirmOpen(false);
                setDeleteError(null);
              }}
              className="flex-1 min-h-[44px] text-xs font-bold uppercase tracking-wider"
            >
              {p.cancel || 'Отмена'}
            </Button>
            <Button
              variant="danger"
              type="button"
              disabled={isDeletingAccount}
              onClick={async () => {
                setIsDeletingAccount(true);
                setDeleteError(null);
                const res = await deleteAccount();
                setIsDeletingAccount(false);
                if (res.success) {
                  soundManager.play('confirm');
                  triggerHaptic('success');
                  setIsDeleteConfirmOpen(false);
                  setToastMessage(p.accountDeleted || "Аккаунт и локальные данные удалены");
                } else {
                  soundManager.play('error');
                  triggerHaptic('error');
                  setDeleteError(res.error || p.deleteAccountError || "Не удалось удалить аккаунт");
                }
              }}
              className="flex-1 min-h-[44px] text-xs font-bold uppercase tracking-wider"
            >
              {isDeletingAccount ? (p.deleting || "Удаление...") : (p.delete || "Удалить")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Модальное окно истории матчей */}
      <Modal
        isOpen={isMatchHistoryOpen}
        onClose={() => setIsMatchHistoryOpen(false)}
        title={p.recentMatches || "ПОСЛЕДНИЕ МАТЧИ"}
        maxWidth="max-w-2xl"
        showCloseButton
        scrollable
      >
        <div className="flex flex-col min-h-0 gap-3 text-left">
          <MatchHistorySection
            recentMatches={profile.recentMatches}
            getModeLabel={getModeLabel}
            formatDuration={formatDuration}
            translations={p}
          />
          {!isAnonymous && session && claimable.length > 0 && (
            <div className="flex flex-col gap-2 overflow-y-auto">
              {claimable.map(match => (
                <Button
                  key={match.matchId + ":" + match.seat.seatNo}
                  disabled={claiming}
                  onClick={() => void claimMatch(match.matchId, match.seat.seatNo)}
                >
                  {p.claimGuestMatch} · {getModeLabel(match.mode)} · {new Date(match.finishedAt).toLocaleString(locale)}
                </Button>
              ))}
              {claimFailed && <p role="status">{p.claimGuestMatchError}</p>}
            </div>
          )}
        </div>
      </Modal>

      {/* Модальное окно выбора аватара */}
      <Modal
        isOpen={isCallsignOpen}
        onClose={() => setIsCallsignOpen(false)}
        title={p.viewCallsign}
        showCloseButton
        className="gap-2"
      >
        <p className="text-lg font-bold text-zinc-100 [overflow-wrap:anywhere]">{callsign}</p>
      </Modal>

      <AvatarPickerModal
        isOpen={isAvatarPickerOpen}
        currentAvatarId={currentAvatarId}
        onSelectAvatar={handleSelectAvatar}
        onClose={() => setIsAvatarPickerOpen(false)}
        title={p.selectAvatar}
        closeLabel={p.close}
      />

      {/* Модальное окно авторизации и привязки профиля */}
      <AuthModal
        isOpen={isLoginModalOpen}
        initialTab={authModalTab}
        currentCallsign={profile.agentName || profile.nickname}
        onClose={() => setIsLoginModalOpen(false)}
        onSuccess={() => {
          setIsAccountProtectedSuccess(true);
        }}
      />
      {/* Всплывающее уведомление о копировании */}
      <Toast
        message={toastMessage}
        type="info"
        onClose={() => setToastMessage(null)}
        duration={1500}
      />
    </div>
  );
};
