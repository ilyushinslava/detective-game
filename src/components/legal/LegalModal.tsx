import React, { useState, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { soundManager } from "../../utils/audio";

export type LegalTab = "terms" | "privacy" | "licenses";

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: LegalTab;
  zIndexClass?: string;
}

const LEGAL_TABS: { id: LegalTab; label: string }[] = [
  { id: "terms", label: "Соглашение" },
  { id: "privacy", label: "Приватность" },
  { id: "licenses", label: "Лицензии" },
];

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  onClose,
  initialTab = "terms",
  zIndexClass = "z-[75]",
}) => {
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
                Правовая информация
              </h2>
              <span
                aria-label="Возрастное ограничение 16+"
                className="px-1.5 py-0.5 rounded-neo-badge bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-black tracking-wider shrink-0"
              >
                16+
              </span>
            </div>
            <p className="text-xs font-sans text-zinc-300 leading-snug">
              Пользовательское соглашение, приватность и лицензии
            </p>
          </div>
        </div>
      </div>

      {/* Вкладки документов */}
      <div
        role="tablist"
        aria-label="Разделы правовой информации"
        className="grid grid-cols-3 gap-1 p-1 mt-3 rounded-neo-control bg-background-surface/60 border border-white/10 shrink-0"
      >
        {LEGAL_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                soundManager.play("click");
                setActiveTab(tab.id);
              }}
              className={`min-h-[44px] py-2 px-2 rounded-neo-card-compact text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                isActive
                  ? "bg-background-panel text-white border border-white/15 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200 border border-transparent"
              }`}
            >
              {tab.label}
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
                Пользовательское соглашение (Terms)
              </h3>
              <p className="text-zinc-200">
                Игра «Под подозрением» (Prime Suspect) предназначена для пользователей в возрасте{" "}
                <strong className="text-white">16 лет и старше (16+)</strong>. Сюжет и механики выполнены в жанре детективного нуар-триллера без сцен натуралистического насилия.
              </p>
            </div>

            {/* 1. Вымышленность */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                1. Вымышленность событий и персонажей
              </h3>
              <p>
                Игра «Под подозрением» (Prime Suspect) является художественным интерактивным произведением в жанре детективной стратегии в стиле Neo-Noir. Все имена персонажей, позывные, портреты, диалоги, биографии и события являются полностью вымышленными.
              </p>
              <p>
                Любые совпадения с реальными людьми (живущими или умершими), сотрудниками правоохранительных органов, организациями или реальными инцидентами носят случайный характер.
              </p>
            </div>

            {/* 2. Статус игровой валюты */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                2. Внутриигровая валюта и статус проекта
              </h3>
              <p>
                Виртуальные ресурсы игры (монеты и рейтинг) представляют собой исключительно внутриигровые очки прогресса.
              </p>
              <p>
                Внутриигровая валюта не имеет реальной финансовой стоимости, не подлежит обмену на фиатные средства, криптовалюту или материальные ценности. Игра не является азартной игрой, не содержит механик тотализатора, ставок или игры на реальные деньги.
              </p>
            </div>

            {/* 3. Ограничение ответственности */}
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                3. Ограничение ответственности
              </h3>
              <p>
                Программное обеспечение предоставляется по принципу «как есть» (AS IS). Разработчики не несут ответственности за перебои в работе сторонних каналов связи, облачных сервисов или задержки синхронизации при игре в мультиплеере.
              </p>
            </div>
          </>
        )}

        {activeTab === "privacy" && (
          <>
            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                1. Политика конфиденциальности и минимизация данных
              </h3>
              <p>
                Мы не собираем реальные адреса электронной почты, номера телефонов, геолокацию или платёжные реквизиты. При создании профиля логин преобразуется во внутренний технический идентификатор (<code className="text-xs font-mono text-blue-300">@noir.local</code>).
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                2. Локальное хранилище (localStorage и IndexedDB)
              </h3>
              <p>
                На вашем устройстве локально сохраняются настройки звука, тактильного отклика, выбранный язык, кэш профиля и сессии (<code className="text-xs font-mono text-zinc-300">noir_*</code>, <code className="text-xs font-mono text-zinc-300">crime_city_*</code>), а также офлайн-кэш приложения (IndexedDB / PWA). Вы можете в любой момент очистить эти данные в Настройках («Сбросить локальные данные»).
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                3. Данные при отправке отзыва
              </h3>
              <p>
                Технические данные устройства — идентификатор пользователя (<code className="text-xs font-mono text-zinc-300">user_id</code>), строка браузера (<code className="text-xs font-mono text-zinc-300">userAgent</code>) и разрешение экрана — передаются на сервер{" "}
                <strong className="text-white">только при добровольной отправке отзыва</strong> через форму обратной связи для диагностики ошибок.
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                4. Удаление аккаунта и данных
              </h3>
              <p>
                В соответствии с 152-ФЗ и требованиями площадок распространения вы можете полностью удалить свой аккаунт и связанные с ним данные в разделе «Профиль» с помощью кнопки «Удалить аккаунт и данные».
              </p>
            </div>
          </>
        )}

        {activeTab === "licenses" && (
          <div className="space-y-1.5 p-3 rounded-neo-card bg-white/[0.02] border border-white/5">
            <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              Лицензии ассетов и шрифтов
            </h3>
            <ul className="space-y-2 pt-1">
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">Аудиоматериалы:</strong> Звуковые эффекты и фоновый амбиент получены по лицензии Pixabay Content License (свободное коммерческое и некоммерческое использование).
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">Портреты персонажей:</strong> Графические изображения подозреваемых и агентов созданы с использованием технологий генеративных нейросетей (AI-генерация) и адаптированы под стилистику Neo-Noir.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-blue-400 font-bold">•</span>
                <span>
                  <strong className="text-zinc-200">Шрифты:</strong> В проекте используются шрифты Inter, Oswald и IBM Plex Mono, распространяемые по открытой лицензии SIL Open Font License, Version 1.1, без обращения к внешним CDN-серверам шрифтов.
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
          Понятно
        </Button>
      </div>
    </Modal>
  );
};
