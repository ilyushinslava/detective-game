import React, { useState, useEffect } from 'react';
import type { UserProfile } from '../types/profile';
import { useTranslation } from '../i18n/context';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';
import { getCharacterPortraitPath } from '../constants/characterImages';
import { CANONICAL_GAME_MODE_NAMES } from '../constants/gameMeta';
import { validatePlayerName } from '../utils/nameFilter';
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

const profileTabs = [
  { id: "overview", label: "Сводка", Icon: ProfileIcons.User },
  { id: "modes", label: "Режимы", Icon: ProfileIcons.Activity },
  { id: "achievements", label: "Награды", Icon: ProfileIcons.Award },
] as const;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  onUpdateProfile,
  onOpenSettings,
  onBack,
}) => {
  const { t } = useTranslation();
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
    modes: {
      MANIAC_VS_OPERATIVE: CANONICAL_GAME_MODE_NAMES.MANIAC_VS_OPERATIVE,
      THIEF_HUNT: CANONICAL_GAME_MODE_NAMES.THIEF_HUNT,
      SECRET_SERVICE: CANONICAL_GAME_MODE_NAMES.SECRET_SERVICE,
      LINE_UP: CANONICAL_GAME_MODE_NAMES.LINE_UP,
    },
  };

  const [isEditing, setIsEditing] = useState(false);
  const [isCallsignOpen, setIsCallsignOpen] = useState(false);
  const callsign = profile.agentName || profile.nickname || 'Агент';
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
      setToastMessage("ID скопирован в буфер обмена");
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
    const validation = validatePlayerName(sanitized);
    if (!validation.isValid) {
      soundManager.play('deny');
      triggerHaptic('error');
      setNicknameError(validation.error || 'Недопустимый позывной');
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
      <header className="sticky top-0 z-20 shrink-0 bg-background-main/80 backdrop-blur-xl border-b border-border-subtle px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 sm:pb-3 flex items-center justify-between shadow-md">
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
              className="hidden md:inline-flex w-10 h-10 sm:w-11 sm:h-11 min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-neo-control bg-neo-glass/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.08] active:scale-95 items-center justify-center text-zinc-300 hover:text-white transition-all cursor-pointer touch-manipulation"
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
              aria-label="Settings"
              title="Settings"
              className="w-10 h-10 min-w-[40px] min-h-[40px] sm:w-11 sm:h-11 sm:min-w-[44px] sm:min-h-[44px] rounded-neo-control bg-neo-glass/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.08] active:scale-95 flex items-center justify-center text-zinc-300 hover:text-white transition-all cursor-pointer touch-manipulation"
            >
              <ProfileIcons.Settings className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* Основной контент */}
      <div className="flex-1 min-h-0 max-w-4xl w-full mx-auto p-3 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3 sm:gap-4 overflow-y-auto custom-scrollbar">
        
        {/* Карточка агента (Тактильное досье) */}
        <div className="neo-dossier-folder neo-dossier-folder--law flex-col shrink-0">
          <div className="relative z-10 flex items-center gap-3 sm:gap-4 p-3.5 sm:p-5">
            {/* Портрет в рамке видоискателя */}
            <div className="relative group shrink-0">
              <div
                className="relative p-1 rounded bg-background-main border border-white/20 shadow-xl"
                style={{ ['--neo-vf-color' as string]: 'var(--neo-viewfinder-law)' }}
              >
                <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                <div className="w-20 h-24 sm:w-24 sm:h-28 rounded-sm overflow-hidden bg-zinc-900 relative z-10">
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
                    className="absolute inset-0 bg-neo-scrim/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-1 text-white transition-opacity cursor-pointer"
                    title={p.changeAvatar}
                  >
                    <ProfileIcons.Camera className="w-4 h-4" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider">
                      {p.changeAvatar}
                    </span>
                  </button>
                </div>
                <span className="neo-agent-sticker absolute -bottom-2 -right-2 z-20">
                  УР. {profile.level || 1}
                </span>
              </div>
            </div>

            {/* Позывной, ранг-штамп и статусы */}
            <div className="flex flex-col items-start gap-2 min-w-0 flex-1 text-left">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="neutral" className="text-zinc-300 inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  {p.online}
                </Badge>
                <span
                  data-testid="profile-storage-mode-badge"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 border font-mono text-[11px] font-bold uppercase sm:tracking-wider rounded-neo-card-compact bg-blue-950/40 text-blue-300 border-blue-500/30"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                  {isSupabaseConfigured ? 'Облако Supabase' : 'Локальный серверный архив'}
                </span>
              </div>

              {isEditing ? (
                <div className="flex flex-col gap-1 mt-1 w-full max-w-xs items-center sm:items-start">
                  <div className="flex items-center gap-2 w-full">
                    <input
                      type="text"
                      value={nicknameInput}
                      onChange={(e) => {
                        setNicknameInput(e.target.value);
                        setNicknameError(null);
                      }}
                      maxLength={20}
                      className={`flex-1 bg-zinc-900 border ${nicknameError ? 'border-accent-danger' : 'border-white/20'} rounded-lg px-2.5 py-1 text-sm font-black font-mono text-white focus:outline-none`}
                      autoFocus
                    />
                    <Button
                      variant="primary"
                      onClick={handleSaveNickname}
                      className="h-8 px-3 text-xs font-bold uppercase tracking-wider !rounded-lg"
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
                <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-2">
                  <h2 className="min-w-0 max-w-xs sm:max-w-md text-xl sm:text-2xl font-display font-black uppercase tracking-wider text-white">
                    <button
                      type="button"
                      className="block w-full min-h-11 leading-tight [overflow-wrap:anywhere] rounded-lg underline decoration-dotted decoration-zinc-500 underline-offset-4 cursor-pointer touch-manipulation focus-visible:ring-2 focus-visible:ring-accent-primary"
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
                    className="w-11 h-11 shrink-0 grid place-items-center rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer touch-manipulation"
                    title={p.editCallsign}
                    aria-label={p.editCallsign}
                  >
                    <ProfileIcons.Edit className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 sm:gap-3 text-xs font-mono text-zinc-400 flex-wrap">
                {profile.rank && (
                  <span className="neo-dossier-stamp">
                    {profile.rank}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyUserId(profile.id)}
                  title="Скопировать ID в буфер обмена"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-neo-glass/[0.04] hover:bg-white/[0.08] active:scale-95 border border-white/10 hover:border-white/20 text-zinc-400 hover:text-white transition-all cursor-pointer touch-manipulation group select-none"
                >
                  <span className="text-zinc-500 text-[11px] font-mono">ID:</span>
                  <span className="text-zinc-300 group-hover:text-zinc-100 text-[11px] font-mono font-medium">
                    {profile.id ? `${profile.id.slice(0, 8)}...` : "—"}
                  </span>
                  <ProfileIcons.Copy className="w-3 h-3 text-zinc-500 group-hover:text-blue-400 transition-colors" />
                </button>
              </div>
            </div>
          </div>

          {/* Перфорированная полоса метрик */}
          <div className="neo-dossier-perforation relative z-10 grid grid-cols-3 bg-background-main/65">
            <div className="px-3 py-2.5 sm:px-4 border-r border-dashed border-white/15">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-500">
                {p.rating}
              </div>
              <div className="text-lg sm:text-xl font-display font-black text-blue-200 leading-tight mt-0.5 tabular-nums">
                {currentMmr}
              </div>
            </div>
            <div className="px-3 py-2.5 sm:px-4 border-r border-dashed border-white/15">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-500">
                МОНЕТЫ
              </div>
              <div className="text-lg sm:text-xl font-display font-black text-amber-400 leading-tight mt-0.5 flex items-center gap-1.5 tabular-nums">
                <ProfileIcons.Coin className="w-4 h-4 shrink-0" />
                <span>{profile.cash?.toLocaleString() || 0}</span>
              </div>
            </div>
            <div className="px-3 py-2.5 sm:px-4">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-500">
                {p.winrate}
              </div>
              <div className="text-lg sm:text-xl font-display font-black text-white leading-tight mt-0.5 tabular-nums">
                {winRate}%
              </div>
            </div>
          </div>
        </div>

        {/* Переключатель разделов профиля (Neo-Noir Segmented Control) */}
        <div className="bg-zinc-900/90 border border-border-subtle rounded-neo-panel p-1 grid grid-cols-3 gap-1 shrink-0 h-11 min-h-[44px]">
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
              className="neo-tab flex items-center justify-center gap-1.5 rounded-neo-control text-xs font-mono font-black uppercase tracking-wider"
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <>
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

            {/* Статистика (4 карточки 2x2) */}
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

            {/* Кнопка-строка «Последние матчи» для открытия модального окна */}
            <Card
              as="button"
              variant="interactive"
              onClick={() => {
                soundManager.play('tapMenu');
                triggerHaptic('light');
                setIsMatchHistoryOpen(true);
              }}
              className="border-t-white/20 p-3 sm:p-3.5 flex items-center justify-between shadow-lg hover:border-t-white/40 active:scale-[0.99] cursor-pointer group shrink-0"
            >
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-lg bg-zinc-900 border border-white/10 text-zinc-400 group-hover:text-white transition-colors">
                  <ProfileIcons.Activity className="w-4 h-4" />
                </span>
                <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  {p.recentMatches} {profile.recentMatches && profile.recentMatches.length > 0 ? `(${profile.recentMatches.length})` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-zinc-400 group-hover:text-white transition-colors">
                <span className="text-[11px] font-mono uppercase tracking-wider hidden xs:inline">Смотреть</span>
                <ProfileIcons.ChevronRight className="w-4 h-4" />
              </div>
            </Card>

            {/* Опасная зона: удаление аккаунта и данных (152-ФЗ / Google Play / RuStore) */}
            <div className="rounded-2xl border border-rose-500/25 bg-rose-950/15 p-3.5 sm:p-4 flex flex-col gap-2.5 text-left shrink-0">
              <div className="flex items-center justify-between border-b border-rose-500/20 pb-2">
                <h3 className="text-xs sm:text-sm font-black tracking-wider uppercase text-rose-300">
                  Опасная зона
                </h3>
              </div>

              {!isDeleteConfirmOpen ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs font-sans text-zinc-400 leading-relaxed">
                    Полное удаление профиля, прогресса и локальных данных с устройства.
                  </p>
                  <Button
                    variant="danger"
                    type="button"
                    onClick={() => {
                      soundManager.play('tapMenu');
                      setDeleteError(null);
                      setIsDeleteConfirmOpen(true);
                    }}
                    className="min-h-[44px] px-3.5 text-xs font-bold uppercase tracking-wider shrink-0"
                  >
                    Удалить аккаунт и данные
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs font-sans text-rose-200 leading-relaxed">
                    Вы уверены? Аккаунт, рейтинг, статистика и все локальные ключи будут безвозвратно удалены.
                  </p>
                  {deleteError && (
                    <p className="text-xs font-mono text-rose-400">{deleteError}</p>
                  )}
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={() => {
                        soundManager.play('tapMenu');
                        setIsDeleteConfirmOpen(false);
                        setDeleteError(null);
                      }}
                      className="flex-1 h-9 text-xs font-bold uppercase tracking-wider"
                    >
                      Отмена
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
                          setToastMessage("Аккаунт и локальные данные удалены");
                        } else {
                          soundManager.play('error');
                          triggerHaptic('error');
                          setDeleteError(res.error || "Не удалось удалить аккаунт");
                        }
                      }}
                      className="flex-1 h-9 text-xs font-bold uppercase tracking-wider"
                    >
                      {isDeletingAccount ? "Удаление..." : "Подтвердить удаление"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'modes' && (
          <ModeStatsSection stats={profile.detailedStats} />
        )}

        {activeTab === 'achievements' && (
          <AchievementsSection
            unlockedAchievements={profile.unlockedAchievements}
            achievementProgress={profile.achievementProgress}
          />
        )}

      </div>

      {/* Модальное окно истории матчей */}
      <Modal
        isOpen={isMatchHistoryOpen}
        onClose={() => setIsMatchHistoryOpen(false)}
        title={p.recentMatches || "ПОСЛЕДНИЕ МАТЧИ"}
        maxWidth="max-w-2xl"
      >
        <div className="max-h-[68vh] flex flex-col min-h-0">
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
                  {p.claimGuestMatch} · {getModeLabel(match.mode)} · {new Date(match.finishedAt).toLocaleString()}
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
