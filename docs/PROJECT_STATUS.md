# Сводный статус проекта: что сделано / что впереди

> Проект: **«Под подозрением» (Prime Suspect)**
> Актуальная ветка: **`feature/local-development`**
> Дата обновления: **2026-12-08**
> Полная история предыдущих этапов (до 2026-12-08): [PROJECT_STATUS_HISTORY.md](archive/PROJECT_STATUS_HISTORY.md)

## Продолжение работы

В новом чате откройте рабочее дерево `C:/Projects/detective-game-local-development` и напишите «Продолжаем работу». Сверьте ветку и рабочую копию через Git. Читайте только профильные документы из [AGENTS.md](../AGENTS.md). Обновляйте этот блок после завершения задачи и перед переносом.

### Полное стилистическое обновление Neo-Noir + Механика штампов (Этап 1: Токены, Меню, Лобби и Пульт) — 2026-12-08

- **Палитра и кириллические шрифты (`src/styles/neo-noir.css`, `src/index.css`, `tailwind.config.js`, `index.html`):** удалены фиолетовые/индиговые токены (`--neo-accent-purple`, `--neo-accent-secondary`) и синеватый `slate` (`#0f172a` / `#1e293b`), заменены на угольные оттенки (`#07080B`, `#0E1117`, `#151922`) с объёмным верхним бликом и многослойными тенями; подключены полные кириллические начертания `Inter` (400–900) и `Oswald` (400–700), убран некириллический `Rajdhani`, обновлён `--neo-font-mono` с приоритетом `IBM Plex Mono`.
- **Главное меню и лобби (`MainMenu.tsx`, `LobbyHomeView.tsx`, `LobbyWaitingModal.tsx`, `ModeShowcase.tsx`, `LobbyHeader.tsx`, `LobbyBottomNav.tsx`, `LobbyGrid.tsx`, `NetworkSidebar.tsx`, `TablesScreen.tsx`, `App.tsx`):** убраны фиолетовые фоновые пятна (`bg-accent-purple/*`), микрокегли `text-[8px]`–`text-[10px]` подняты до `text-xs`, выровнены радиусы и применены рельефные карточки/кнопки Neo-Noir.
- **Карточка роли и мобильный пульт (`RoleCards.tsx`, `MobileControllerView.tsx`, `ControllerWaitingView.tsx`):** карточка роли приведена к тактильному виду «СОВЕРШЕННО СЕКРЕТНО» с полосатой рубашкой `.classified-stripes`, верхним бликом и раскрытием с портретом при удержании; на пульте убраны `truncate` на именах персонажей и конфликтующие классы `font-mono` + `font-display`.
- **Механика №1 на пульте — Личный штамп досье (`MobileControllerView.tsx`, `ControllerWaitingView.tsx`):** добавлен локальный чернильный штамп на карточки других игроков с циклом `Без метки` → `ПОДОЗРЕВАЕМЫЙ` (`#E11D48`) → `АЛИБИ` (строго синий `#2563EB`) → `Без метки`, наклоном `-6deg`, двойной рамкой и анимацией `dossierStampSlam` без изменения серверного протокола.
- **Следующий шаг:** Этап 2 стилистического обновления Neo-Noir (ТВ-доска, экран матча, конверт улики / атмосфера накала по согласованию владельца).

### UI/UX-улучшения (Пакеты 2 и 3: ТВ-читаемость, мобильный HUD, Thumb Zone и реконнект) — 2026-12-08

- **ТВ 1920×1080:** увеличены кегли панели действий, хроники (`TvBoardView.tsx`), описаний режимов и подсказок (`TvLobbyView.tsx`); на экране победы (`TvVictoryScreen.tsx`) добавлен выбор режима реванша (`SWAP` / `RANDOM` / `SAME`).
- **Мобильный HUD и контроллер (360×800):** таймер хода отображается на всех ширинах (`GameTopHeader.tsx`), добавлена кнопка `?` для быстрого вызова `RulesModal` из HUD и пульта, звук + вибрация при смене хода/фазы, bottom-sheet подтверждения действия в Thumb Zone (`MobileControllerView.tsx`).
- **Лобби и реконнект:** fallback копирования через `textarea` + `execCommand`, кликабельный адаптивный код Морзе (`LobbyWaitingModal.tsx`), быстрый возврат в последнюю комнату с TTL 5 мин (`App.tsx`, `ControllerConnectView.tsx`), полировка `LobbyHeader.tsx` и `maxLength={18}` для позывного.

### Релизный аудит и локальные релизные задачи — 2026-12-08

- **Завершены все 5 этапов релизного аудита:**
  1. **Security / RLS:** аудит политик Supabase и миграция `20261208_security_hardening.sql`, серверная валидация и CSP (`cspPolicy.ts`).
  2. **Performance / GPU ТВ:** оптимизация рендеринга и GPU-слоёв для Android TV и слабых устройств.
  3. **Network Chaos / Edge-Cases:** стабилизация переподключений, множественных обрывов на ТВ и граничных состояний.
  4. **UX Copy / Терминология:** выверка текстов, подсказок и единой игровой терминологии.
  5. **A11y / D-Pad навигация:** доработка фокуса, ролей и навигации с пульта Android TV.
- **Юридический комплаенс и очистка тестовой базы:** добавлены документы `Terms` / `Privacy` / `16+`, сценарий удаления аккаунта, выполнена очистка тестовых записей в БД.
- **Локальные релизные хвосты:** подключены локальные шрифты `@fontsource/inter`, `@fontsource/oswald`, `@fontsource/rajdhani` в `src/index.css` (совместимы с `font-src 'self' data:` в `cspPolicy.ts`); в `TvErrorBoundary.tsx` добавлена безопасная фоновая отправка крашей в таблицу `feedback` Supabase (с ограничением 1 отчёт за сессию через `sessionStorage`); сжатие MP3 пропущено (в локальном окружении отсутствует `ffmpeg`).

### Рефакторинг дизайн-системы Neo-Noir (Пакет 1) — 2026-12-08

- **Единые фоны и атмосферные градиенты.** Сырые фоны `#080a0f` / `#07080c` / `#0b0e14` / `#0b0e17` переведены на токены `bg-background-main` и `bg-background-surface`. В `TvHomeView.tsx` подключён `--neo-tv-atmosphere`; повторяющиеся тройные `radial-gradient` мобильных пультов объединены в утилиту `.neo-controller-atmosphere` (`-law` / `-threat`) в `src/index.css`.
- **Каноническая палитра и тени.** Сырые `red-*`, `slate-*`, `sky-*` и `indigo-*` в `src/components/` переведены на `rose-*`, `zinc-*` / `bg-background-surface` и `blue-*`; захардкоженные тени уведомлений заменены на `shadow-neo-notice` и `shadow-neo-card`.
- **Семантическая шкала `z-index` и запрет `animate-pulse` на рамках.** В `tailwind.config.js` добавлена шкала `base`–`critical`, исправлен `z-25` -> `z-board-overlay`, разрозненные `z-[60]`–`z-[99999]` приведены к строгой иерархии слоёв, убран `animate-pulse` с рамок, контейнеров и заголовков.

### Очистка и структурирование репозитория — 2026-12-08

- **Корень и `.gitignore`.** Удалены неотслеживаемые временные скриншоты (`*.png`), `tv-lobby-acceptance-2026-12-02.zip`, `node-compile-cache/`, `f4dfa4a638c353e4367d58c2f3d196a6/`, `tmp-*` и `.match-audit-run.log`; правила добавлены в [.gitignore](../.gitignore).
- **Рудименты и зависимости.** Удалены `patch.json`, `party-server/main.ts` и сломанные скрипты `patch:check` / `patch:run`. В [package.json](../package.json) удалены неиспользуемые `@testing-library/jest-dom` и `esbuild`; `@capacitor/cli` и `@capacitor/android` перенесены в `devDependencies`.
- **Документация.** Устаревшие дубликаты (`PROJECT_CONTEXT.md`, `WORKLOG.md`, `AI_WORKLOG.md`, `ROADMAP.md`) и подробная история до 2026-12-08 перенесены в `docs/archive/`.

### Стабилизация TV Party, Safe Area и строгий TypeScript — 2026-12-08

- **Множественные отключения на ТВ (`56f887d`).** Состояние отключённых игроков на общем экране переведено на словарь активных обрывов в `src/utils/tvDisconnectState.ts`, `App.tsx` и `TvBoardView.tsx` с синхронизацией по `ROOM_STATUS`. Оверлей удерживается до возврата всех игроков.
- **Safe Area экрана ожидания TV Party на 320×568 (`79074e5`).** В `ControllerWaitingView.tsx` корневой контейнер переведён на `overflow-hidden`, центральный блок зафиксирован (`flex-1 min-h-0 overflow-hidden`), а блок соседей ограничен по высоте для внутренней прокрутки длинных имён без выхода подсказки за Safe Area.
- **Строгий TypeScript `tsconfig.app.json` (`05f04e6`).** Закрыты оставшиеся ошибки `npx tsc --noEmit -p tsconfig.app.json` в `types/game.ts`, `App.tsx`, `TutorialScreen.tsx`, `AchievementToast.tsx` и `src/server/index.ts`.

---

## Что впереди / Открытые решения

### 1. Приёмка и продуктовые решения
- **Локальная приёмка владельцем:** визуальная приёмка правок Neo-Noir (Морзе, вкладки, меню ПК, планшеты/ПК/ТВ) и мобильной адаптивности по сравнительным кадрам в `screenshots/`.
- **`DEBT-01` / `LINE_UP` (заморожен):** режим скрыт до отдельной задачи (`CRIT-02` split-brain `duelReducer`/`gameReducer`, `CRIT-03` `questionId` в ТВ-контроллере, `ARC-LU-02`, `ARC-LU-05`).
- **`hostToken` на клиенте:** серверная ротация реализована, клиентское сохранение `hostToken` требует решения владельца.

### 2. Реальные устройства, деплой и инфраструктура
- **Боевой Supabase:** применить миграцию `supabase/migrations/20261208_security_hardening.sql`.
- **Сервер мультиплеера:** обновить и выкатить сервер мультиплеера (проверить актуальный `VITE_WS_GATEWAY` и настройки сервера Render / PartyKit).
- **Физические устройства:** проверка на живом Android TV (1280×720 / 1920×1080, D-Pad, стресс-тест `DEBT-02`), смартфоне (375×667, сканирование QR камерой, `SESSION_SUPERSEDED`), а также адрес QR-входа для нативного Android TV WebView.
- **Слияние в `main`:** после финальной проверки на живых устройствах и зелёного CI выполнить merge в `main`.
- **Хостинг и публикация:** GitHub Pages не поддерживает `frame-ancestors` / `X-Frame-Options` (риск кликджекинга принят владельцем 2026-11-30).
- **Независимые SQL-проверки:** проверка гонки двух независимых PostgreSQL-сессий и реального Supabase Auth/RPC.

---

## Как проверить локально

```bash
npx tsc --noEmit
npx tsc --noEmit -p tsconfig.app.json
npx vitest run
npm run build
```

## Правила фиксации изменений

1. Работа в отдельной ветке (`feature/*`, `fix/*`, `docs/*`), прямой коммит в `main` запрещён.
2. Слияние в `main` через Pull Request после успешного удалённого CI и согласования согласно [AGENTS.md](../AGENTS.md).
3. Если слияние автоматически публикует игру или сервер, требуется отдельное согласование публикации.
4. После слияния ветку удалить (`git branch -d`).
