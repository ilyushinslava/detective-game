# Сводный статус проекта: что сделано / что впереди

> Проект: **«Под подозрением» (Under Inquiry)**
> Целевая ветка: **`main`**
> Дата обновления: **2026-12-30**
> Архив истории: [PROJECT_STATUS_HISTORY_2026_12.md](archive/PROJECT_STATUS_HISTORY_2026_12.md) (раунды 11–37 и декабрьские этапы) и [PROJECT_STATUS_HISTORY.md](archive/PROJECT_STATUS_HISTORY.md) (до 2026-12-08)

## Аудит завершён в три волны

- Волны 1 и 2 вошли в `main` (`8b54950`, `9525f55`). Исправлены интерфейс ТВ и совместимость с Chrome 79, TMA и PWA, улучшены звук, отклик интерфейса и производительность.
- Волна 3 закрыта локально в `fix/audit-wave3-tail` от `9525f55`. В «Секретной службе» при выходе последнего онлайн-агента двое и более отключённых получают общий срок возврата, один оставшийся офлайн означает сразу `DRAW_DISCONNECT`. Исправлены резервная запись при сбоях IndexedDB, очистка WebSocket, фокус пульта и отступы ТВ. В диагностике видны отказы протокола, закрытия матчмейкера и контекст игры. Отчёт можно скопировать из паузы.
- Прошли 245 тестов Vitest в 16 файлах, обе проверки TypeScript и production-сборка. В локальном Chromium проверены фокус и кнопки в `.tv-lite` при 1280×720 и пауза при 360×640. Физический Яндекс ТВ с Chrome 79 не проверялся.
- Следующий шаг — ревью волны 3 и проверка на устройстве. Слияния и публикации волны 3 не было.

## Закрытие важных пунктов аудита (`fix/audit-important-polish`)

От `main`. Выровнен возрастной рейтинг на `12+` в `public/delete-account.html` и `buildPwaManifest()` (`vite.config.ts`); в `public/delete-account.html` убраны flex-`gap` (Chrome 79), добавлен блок `@media (prefers-reduced-motion: reduce)` и ссылки на `./terms.html` с переключением RU/EN. В `src/utils/bugReport.ts` добавлена маскировка «голых» токенов `local_tok_[A-Za-z0-9_-]+`, буфер последних кодов закрытия WS (`recordWsCloseEvent`, подключён в `src/utils/partyPeer/reconnect.ts`) и вывод `GatewayPings` / `WS Closes` в отчёт. В `src/components/tv/TvBoardHeader.tsx` и `src/components/tv/TvBoardSidebar.tsx` все `flex gap-*` заменены на `space-x-*` / `space-y-*` (с сохранением `grid gap-*` там, где используется CSS Grid) для корректных отступов в Chrome 79. В `server/standalone/profileRoutes.mjs`, `server/standalone/matchRoutes.mjs` и `server-standalone.mjs` добавлен `SlidingWindowRateLimiter` на мутирующие маршруты (`PATCH /api/profile`, `POST /api/profile/economy`, `DELETE /api/profile`, `POST /api/match-result`). В `src/hooks/useGameActions.ts` добавлен debounce 300 мс на `handleShift`, `handleSelectDuelQuestion` и `handleConfirmDuelAccusation` в `ONLINE`-режиме против случайного двойного клика.

Прошли профильные Vitest (5 файлов, 98/98: `bugReport`, `useGameActions`, `TvBoardView`, `localProfileStore`, `matchResults`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — ревью и публикация `git push origin fix/audit-important-polish`.

## Закрытие 4 критичных блокеров аудита (`fix/audit-critical-blockers`)

От `main` (`b610e3d`). В `render.yaml` добавлен `TRUST_PROXY="1"`, а в `server/standalone/profileRoutes.mjs` проверен `getNodeClientIp()` (корректно берёт крайний правый IP из `X-Forwarded-For`, добавлен комментарий). Для холодного старта Render (`*.onrender.com`, 30–50 с) добавлен хелпер `isRenderHost()` в `src/config/gateway.ts`: `src/utils/partyPeer/reconnect.ts` пропускает 2,5-секундный pre-ping перед `openRoomSocket()`, чтобы работало ожидание `RENDER_CONNECT_TIMEOUT_MS`, а `src/lib/localProfileApi.ts` использует таймаут `45_000 мс` вместо `12_000 мс`. В `src/components/feedback/FeedbackModal.tsx` (с ключами `src/i18n/ru.ts`, `src/i18n/en.ts`) при `!isSupabaseConfigured` убрана фейковая отправка через мок-клиент: показывается прямой контакт `sambody003@mail.ru`, кнопка «Скопировать сообщение» и «Сообщить о баге». В `public/privacy.html` (RU/EN) честно указано временное хранение SQLite на Render Free с возможным сбросом при перезапуске (без «бэкапов на 14 дней»).

Прошли профильные Vitest 91/91 (`FeedbackModal.test.tsx`, `localProfileApi.test.ts`, `partyPeer.test.ts`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — `git push origin fix/audit-critical-blockers` и ревью/слияние.

## Сведение SFX и быстрый FTUE (`feat/audio-and-onboarding-polish`)

От `main`. В `src/utils/audio.ts` добавлен дифференцированный cooldown по типам звуков (`85 мс` для UI-кликов, `110 мс` для игровых/статусных SFX, `120 мс` для джинглов), лимит одновременных экземпляров одного эффекта (`1` для игровых/статусных/джинглов, `2` для быстрых UI-кликов, общий потолок `6`) с мягким fade-out вытеснением (`18 мс`) и мастер-шина с `DynamicsCompressorNode` (`0.92` headroom) для защиты от клиппинга (совместимо с Chrome 79+). В `src/utils/menuAmbient.ts` добавлено математическое отслеживание текущей амплитуды `fadeGain` для бесшовного переключения `меню ↔ игра` во время активного fade-in/fade-out без скачков в Chrome 79 и обнуление усиления перед остановкой осцилляторов. В главном меню (`DesktopLobbyView.tsx`, `ModeShowcase.tsx`, `LobbyHomeView.tsx`, `MainMenu.tsx`, `TablesScreen.tsx`, `ru.ts`, `en.ts`) прямо под «Быстрой игрой» выведены компактные действия «Создать комнату» и «Войти по коду» (без стен текста и без прокрутки), а `OnboardingTooltip.tsx` закрывается также по `Escape` без захвата фокуса пульта на ТВ.

Прошли профильные Vitest (`audioAndHaptics`, `menuAmbient`, `musicManager`, `tvAudio`, `onboardingTips` — 50/50; `SplashScreen`, `TablesScreen`, `TvLobbyView`, `tutorialFullFlow`, `tutorialLabels` — 38/38), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — прослушать сведение в браузере/на ТВ и согласовать слияние.

## Юридическая гигиена и базовая доступность (`feat/legal-and-accessibility`)

От `main`. Обновлена статичная страница `public/privacy.html` и создана `public/terms.html` в стиле Neo-Noir с поддержкой RU/EN, `prefers-reduced-motion` и совместимостью с Chrome 79 (без flex-`gap` зависимостей): честно описаны хранимые данные (позывной, хэш пароля `scrypt`, хэш резервного ключа, статистика, локальные настройки `localStorage` включая язык/звук/`.tv-lite`, `IndexedDB`, PWA-кэш), отсутствие рекламы/трекеров/передачи третьим лицам, возрастная рекомендация 12+, контакты для удаления аккаунта, правила использования, ссылка на `LICENSE` (All Rights Reserved) и отказ от гарантий. В `SettingsModal.tsx` (рядом с «Сообщить о баге») добавлены компактные ссылки «Конфиденциальность» и «Условия» (`target="_blank" rel="noopener noreferrer"`, ключи в `ru.ts`/`en.ts`). В `RulesModal.tsx` добавлен `aria-label` на кнопку закрытия; в `src/index.css` и `src/styles/neo-noir.css` усилена поддержка `prefers-reduced-motion: reduce` (отключение вспышек, трясок, зацикленных анимаций и обнуление токенов длительности без поломки вёрстки).

Прошли профильные Vitest 11/11 (`SettingsModal.test.tsx`, `LegalModal.test.tsx`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` (`dist/privacy.html`, `dist/terms.html` в сборке). Публикации не было. Следующий шаг — ревью ветки и публикация `git push origin feat/legal-and-accessibility`.

## Поддержка Telegram Mini App (`feat/telegram-mini-app`)

От `main`. Добавлен изолированный адаптер `src/utils/telegram.ts` с безопасной проверкой окружения `window.Telegram?.WebApp` (включая отсечение заглушки `platform: "unknown"` / пустого `initData` в обычном браузере и на ТВ — полный no-op вне TMA). При старте в TMA вызываются `ready()`, `expand()`, окрашиваются шапка и фон в `#07080B` (Neo-Noir); `enableClosingConfirmation()` включается только во время активного матча и снимается после выхода/завершения; кнопка «Назад» Telegram (`BackButton`) подключена в `src/App.tsx` без конфликта с `useHardwareBackButton`; добавлены хелперы `triggerTelegramHaptic()` и `getTelegramUser()` / `getTelegramCallsignHint()` (только как клиентская подсказка гостевого позывного в `src/hooks/useProfile.ts`, без изменения серверной авторизации `scrypt` и без доверия `initData` на сервере). В `index.html` подключён `https://telegram.org/js/telegram-web-app.js` с `defer`, в production CSP (`src/config/cspPolicy.ts`) разрешён точный URL этого скрипта, добавлена инструкция `docs/TELEGRAM_MINI_APP.md`.

Прошли профильные Vitest (`telegram.test.ts` 9/9, `cspPolicy.test.ts` 14/14, `useProfile.test.ts` 11/11), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — опубликовать ветку, настроить бота в `@BotFather` по `docs/TELEGRAM_MINI_APP.md` и проверить запуск в Telegram.

## Выравнивание prod URL и очистка (`chore/align-prod-url-and-cleanup`)

От `main`. В `.env.production` адреса `VITE_LOCAL_API_URL`, `VITE_WS_GATEWAY` и первый элемент `VITE_WS_GATEWAYS` переведены с `https://detective-game.fly.dev` на актуальный Render-сервер `https://detective-game-server.onrender.com` (резервный Cloudflare Worker сохранён). Удалён неиспользуемый корневой `amvera.yml`, в `src/server/cors.ts` обновлён комментарий для `PUBLIC_CLIENT_ORIGIN` на Render/Standalone, а в `README.md` и `docs/ARCHITECTURE.md` сняты устаревшие пометки о временном Fly.io в `.env.production`.

Проверены отсутствие мёртвых ссылок в рабочих конфигах и коде (`git grep`, остались только намеренный фильтр очистки очереди `amvera.tech` в `matchRecovery.ts`, поддержка хоста в `localProfileApi.ts` и профильные unit-тесты), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — `git push origin chore/align-prod-url-and-cleanup` и ревью/слияние ветки.
## Процедурный нео-нуар фон главного меню (`feature/menu-procedural-ambient`)

От `main`. Добавлен изолированный Web Audio API модуль `src/utils/menuAmbient.ts` (совместим с Chrome 79+, без внешних аудиофайлов и без изменения `soundManager`/`musicManager`): низкий тёплый дрон в ре миноре (два расстроенных `triangle`/`sine` осциллятора через `lowpass` с медленной LFO-модуляцией), редкие мягкие щипки/аккорды (`D, F, G, A, C`, ~68 BPM) с тёмным `delay/feedback`-хвостом и случайными паузами 4–9 с, а также отфильтрованный бесшовный розовый шум дождя/ленты. Подключён в `src/hooks/useMusicScene.ts` для сцены `menu` при отсутствии внешних треков: плавные fade-in (2.5 с) и fade-out (1.5 с), мгновенная синхронизация с громкостью и тумблером музыки `musicManager`, уважение политики autoplay (старт после первого клика/тапа) и подавление в режиме `CONTROLLER`. Игровая логика и сервер не затронуты.

Прошли профильные Vitest 17/17 (`menuAmbient.test.ts`, `musicManager.test.ts`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — прослушать в браузере, при необходимости подстроить баланс слоёв и согласовать слияние.

## Синхронизация документации с актуальным кодом (`docs/sync-with-current-code`)

От `main` (`af406fd`). Проведена полная сверка документации (`README.md`, `INVARIANTS.md`, `docs/*`, `.agents/rules/*`) с фактическим кодом, конфигами и инфраструктурой без изменения кода приложения. Удалены ссылки на удалённые файлы (`src/hooks/useHaptics.ts`, `src/hooks/useAchievements.ts`, `OfflineFallback.tsx`, `src/utils/__tests__/duelLogic.test.ts`), исправлены битые относительные ссылки в `docs/DECISIONS.md` и `.agents/rules/code-quality.md`. Актуализированы разделы по единой авторизации (позывной 3–20 символов `[a-zA-Z0-9_]`, пароль + резервный ключ `INQR-...`, асинхронный `scrypt`, поведение `storage.ts`), инфраструктуре (`gh-pages` + Render `https://detective-game-server.onrender.com`, сняты упоминания Amvera как активного прода), флагам (`TRUST_PROXY`, `VITE_LOCAL_API_URL`), PWA precache / `runtimeCaching` и совместимости с Chrome 79, `SECRET_SERVICE` до 9 агентов (`20261229_secret_service_9p.sql`), а также добавлен раздел о лицензии (`LICENSE`, All Rights Reserved) в `README.md`.

Прошли `git diff --check` и проверка всех относительных ссылок в markdown-документации. Публикации не было. Следующий шаг — ревью ветки `docs/sync-with-current-code` и при необходимости переключение `.env.production` с `detective-game.fly.dev` на `detective-game-server.onrender.com`.

## Единая авторизация, профиль и LICENSE (`fix/unified-auth-and-profile`)

В `.env.production` задан `VITE_LOCAL_API_URL=https://detective-game.fly.dev` для GitHub Pages. В `server/profileStore/*` и `server/standalone/profileRoutes.mjs` закреплены атомарная регистрация/привязка единого позывного (3–20 символов, латиница/цифры/`_`) и повторная проверка учётных данных после асинхронного `scrypt`. Обновлены `AuthModal.tsx`, `AuthContext.tsx`, `ProfileScreen.tsx`, `useProfile.ts`, `localProfileApi.ts`, словари локализации и исправлен `src/utils/storage.ts` (удалённый в браузере токен больше не возвращается из памяти). Добавлен корневой `LICENSE` (All Rights Reserved, 2026 Slava Ilyushin) и выполнен аудит отслеживаемых файлов на секреты — утечек нет.

Прошли профильные Vitest (8 файлов, 109/109: `AuthContext`, `localProfileStore`, `serverSecurityAuditFixes`, `ProfileScreen`, `AuthModal`, `RecoveryKeyView`, `useProfile`, `storage`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json`, `npm run build` и `npm run build:standalone`. Публикации не было. Следующий шаг — `git push origin fix/unified-auth-and-profile` и проверка авторизации на GitHub Pages + Fly.io.

## Плавность анимаций статусов и портрет прицела (`fix/status-animations-and-reticle-portrait`)

От `main` (`d28c9a36`). Увеличены длительности и смягчены кривые (`cubic-bezier(0.22, 1, 0.36, 1)`) анимаций статусных штампов (`АРЕСТОВАН`, `АЛИБИ`, `РАСКРЫТ`, `УБИТ`), вспышек, затемнения поля ТВ и прицела/наведения (`neo-noir.css`, `index.css`, `CharacterStamps.tsx`, `SuspenseOverlay.tsx`, `ControllerOverlays.tsx`, `TvBoardStageOverlays.tsx`, `TvCell.tsx`, `CharacterCard.tsx`, `tvDramaturgy.ts`); в `.tv-lite` отключены тяжёлые анимации статусных эффектов и переходы ячеек. В `getCharacterPortraitPath` убран сырой `new URL(...)`-фолбэк, генерировавший битые URL для синтетических `targetId` (`false-accusation`, `spy-miss-*`); в `SuspenseOverlay` и `ControllerOverlays` добавлены `onError`-фолбэк силуэта и рендер `<img>` без `loading="lazy"`.

Прошли профильные Vitest (47/47: `SuspenseOverlay`, `TvBoardView`, `TvDramaturgyAndPreview`, `CharacterCardLayers`, `CharacterCardMemo`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — ревью и визуальная проверка в браузере/на ТВ, затем согласование слияния.

## Запуск ТВ и клиентские ошибки (`fix/tv-chrome79-and-client-bugs`)

От `main` (`c6eb7777`). Исправлены несовместимые с Chrome 79 вызовы, диагностика запуска ТВ, диалоги без showModal, отмена подключения, Escape и фокус. Обработаны ошибки Supabase, IndexedDB, localStorage и копирования резервного ключа. В precache включены меню, его стартовые зависимости, домашний экран и лобби ТВ. Сервер и CSP не менялись.

Прошли Vitest (114/114), обе проверки TypeScript и production-сборка. После уточнения precache отдельно пересобран сервис-воркер (40 записей). Локальный Playwright в Chrome подтвердил работу диагностики и запуск меню без сети после очистки кэша ленивой загрузки. Обучение при первом открытии требует сети. Следующий шаг — проверка на Яндекс ТВ и iOS Safari, затем ревью.

## Очистка после аудита (`chore/audit-quick-wins`)

От `main` (`f30cab68`). Убраны неиспользуемые модули, экспорты, резервный словарь авторизации, старые CSS-селекторы и лишние моки. Объединены типы лобби, серверные тестовые функции для семи файлов и запуск матча ТВ, телефона и ПК в Playwright. Vitest исключает `logs/**`. Механика и интерфейс сохранены.

Прошли профильные Vitest (183/183), Playwright в Chrome (4/4), обе проверки TypeScript и production-сборка. Проверки шли в общей рабочей копии с параллельной работой над модалками и QR. Открытых вопросов нет. Следующий шаг — ревью ветки владельцем.

## Playwright CI #154 (`fix/ci-playwright-failures`)

От `main` (`fcaf8a2a`). Обновлены локаторы профиля, сетевых столов и портрета, проверка длинных позывных и статичного следа на ТВ. В тестах восстановления WebSocket и HTTP используют один доверенный шлюз. Проверка origin сохранена. После F5 тест ждёт историю обоих игроков. Исправлены меню на узких телефонах и сетка итогов на ТВ. Согласованные компактные итоги на телефонах сохраняют оба портрета, статистику и действия от 44 px без прокрутки.

Локально в Chrome прошли Acceptance 12/12 и все 31 профильных сценария Browser с учётом перепроверки истории после F5 (4/4 за два прогона). Отдельно прошёл standalone-match-recovery. Профильные Vitest, обе проверки TypeScript, standalone и production-сборки прошли. Следующий шаг — после публикации ветки владельцем проверить GitHub Actions на Chromium.

## Сервер Render Free (`feat/render-backend-config`)

Подготовлены `render.yaml` и [инструкция](DEPLOY_RENDER.md). Fly.io останавливается через 5 минут на пробном тарифе, резервный Worker недоступен на Яндекс ТВ. До получения URL настройки клиента оставлены прежними. Render Free теряет SQLite при засыпании, рестарте и деплое.

Локально без dist и ключей проверены PORT=10000, /health 200, local_sqlite и CORS GitHub Pages. Vitest в src 130/130, обе проверки TypeScript и сборка прошли. Docker недоступен. Следующий шаг — опубликовать ветку, создать Blueprint, проверить /health, обновить .env.production и после согласования публикации проверить игру на ТВ и телефоне дольше пяти минут.

## Основной шлюз Fly.io (`fix/fly-primary-gateway`)

От `main`. В `.env.production` первым шлюзом прописан `https://detective-game.fly.dev`, резервным в `VITE_WS_GATEWAYS` оставлен `https://detective-game-server.ilyushinslava.workers.dev` (без пересборки APK).

Проверены Vitest (`partyPeer.test.ts`, 80/80), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было. Следующий шаг — слить ветку в `main`, запушить и выполнить `npm run deploy`, затем очистить кэш приложения на Яндекс ТВ Станции и проверить пинг основного узла.

## Пульт и повторное подключение ТВ (`fix/tv-disconnect-focus-and-retry`)

От `main` (`08e59ab9`, основной шлюз Cloudflare Worker). После заставки сетевое окно получает фокус и обрабатывает стрелки, OK и Back без участия лобби. «Переподключиться» показывает «Подключаемся…», повторно выбирает шлюз и заменяет сокет. «Новая комната» очищает старую сессию и открывает `TV_HOME`. В окне видны код закрытия WS, таймаут или ошибка проверки шлюза.

Vitest 116/116, обе проверки TypeScript и production-сборка прошли. Локальный Playwright в Chromium 1280×720 с имитацией WS close 4002 подтвердил фокус без Back, один новый сокет и выход на чистый ТВ-экран. Следующий шаг — проверить на Яндекс ТВ Станции 43 с YaOS и записать фактическую причину ошибки при подключении к Worker. Публикации не было.

## Оптимизация ТВ-режима и блокировка выхода в меню (`fix/tv-perf-and-lock-mode`)

Ветка от `fix/android-tv-crash-and-name` (`7b6a5f38`). Для ТВ-режима (`isAndroidTv`, `clientType=TV_DISPLAY`, экраны `TV_*`) на `<html>` и корневой контейнер добавлены класс `.tv-lite` и атрибут `data-tv-perf="lite"`: в `src/index.css` отключены `backdrop-filter`, `blur-*`/`drop-shadow`, тяжёлые многослойные `box-shadow`, `mask-image` на баннерах режимов и бесконечные CSS-анимации (`animate-pulse`, `animate-liquid`, `.shift-trail-cell`), сохранены контрастные тёмные поверхности `#09090B` / `#121215` и чёткие рамки Neo-Noir; в `App.tsx` убраны фоновые `blur-3xl`-сферы и включён `MotionConfig reducedMotion="always"`. Зафиксирован ТВ-режим при ошибках и навигации: при `clientType=TV_DISPLAY` или `isAndroidTv` в `TvNetworkDisconnectModal` скрыта кнопка «В главное меню (Отмена)» (остаются «Переподключиться» и «Новая комната» с возвратом в `TV_HOME`), в `TvLobbyView`/`TvBoardView`/`TvPauseModal` скрыт выход в обычное меню, `MainMenu` не монтируется, а `handleEmergencyDisconnectCancel` / `handleExitToMenu` / `handleExitTvParty` и `ServerMessageModal` не переводят ТВ на `MENU`. Проверены Vitest 117/117 (профильные наборы), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build`. Публикации не было.

## CORS GitHub Pages и запуск ТВ-лобби (`fix/server-cors-gh-pages`)

В Amvera закреплён PUBLIC_CLIENT_ORIGIN=https://ilyushinslava.github.io в дополнение к ALLOWED_ORIGINS. Локально проверены OPTIONS и обычные запросы /health и /api/profile/init, включая отказ чужому домену. TV_DISPLAY пропускает инициализацию профиля, лобби открывается до завершения фоновой проверки /health. Vitest 176/176, обе проверки TypeScript и сборка прошли. После согласованного выпуска проверить ответы Amvera с GitHub Pages на ТВ. Причина отказа в действующем окружении не подтверждена.

## Исправление запуска и названия Android TV (`fix/android-tv-crash-and-name`)

Ветка от `main` (`0f23ce9a` / `f7858433`). Устранена точная причина вылета на Яндекс ТВ Станции 43 (YaOS, `com.yandex.webview` с `versionName` вида `"Chromium Version: 144.0.7559.240, Yandex Version: 26.11.0.0"`): в Capacitor 8 `SystemBars.getWebViewMajorVersion()` падал с `NumberFormatException` на `split("\\.")[0]`. В `capacitor.config.ts` задано `plugins.SystemBars.insetsHandling = 'disable'` (исключает вызов `initWindowInsetsListener()` и `getWebViewMajorVersion()` при старте, без правки `node_modules`). Ранее в этой же серии убрана тема `Theme.SplashScreen` и дефолтные `drawable*/splash.png` (обсидиановый `#09090B` фон окна и WebView), название в `strings.xml` и `capacitor.config.ts` переведено на **«Под подозрением»**. Выполнены `npm run android:sync`, `gradlew.bat assembleDebug`, `tsc --noEmit` и проверка `android/app/src/main/assets/capacitor.config.json`. Публикации не было.

## Архитектура фоновой музыки (`feat/audio-music-manager`)

Ветка от `main` (`1716c01`). Реализован независимый канал фоновой музыки `musicManager` (`src/utils/musicManager.ts`, конфиг `src/config/musicConfig.ts`, хук `src/hooks/useMusicScene.ts`) отдельно от `SFX`: независимые тумблер и громкость в `SettingsModal` (и тумблер в `PauseModal`) с сохранением в `localStorage` (`crime_city_music_enabled`, `crime_city_music_volume`), сцены `menu` / `match` с плавным кроссфейдом 1.8 сек, автоматический fade-out/ducking при проигрывании джинглов `splash`/`win`/`lose` в `soundManager` и возврат после их завершения, подавление автозапуска на `clientType === 'CONTROLLER'`, тихая обработка политики автозапуска браузера до первого жеста. В `vite.config.ts` добавлена автодетекция `.mp3`/`.ogg` в `public/audio/` (`__AVAILABLE_AUDIO_FILES__`), чтобы при отсутствии файлов не было 404 в консоли. `MobileControllerView.tsx` и `TvBoardView.tsx` не затрагивались. Проверены Vitest 44/44 (`musicManager`, `audioAndHaptics`, `tvAudio`, `SettingsModal`), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build`. Далее — положить треки в `public/audio/` и согласовать слияние.

## Брендинг Android TV (`feat/android-tv-branding`)

Ветка от `main` (`9b36a8b`) со влитой `feat/android-tv-cloud-shell` (`f8e5a89`). Заменён дефолтный синий крест Capacitor на квадратную/круглую/адаптивную иконку игры из `public/apple-touch-icon.png` (все `mipmap-*` и тёмный фон `#09090B` в `values/ic_launcher_background.xml` и `drawable/ic_launcher_background.xml`). Создан чистый Neo-Noir ТВ-баннер `tv_banner.png` (`drawable-xhdpi` 640×360 и `drawable` 320×180) с вырезанным светлым силуэтом логотипа (без белой рамки), рубиновым свечением и крупной кириллической типографикой **«ПОД ПОДОЗРЕНИЕМ»** (симметричные отступы 54px). В `AndroidManifest.xml` на `<application>` и `<activity>` явно указаны `android:banner="@drawable/tv_banner"` и `android:label="@string/app_name"` (`Under Inquiry`). Выполнены `npm run android:sync` и `./gradlew assembleDebug`, проверен `aapt2 dump badging`. Публикации не было.

## Облачная оболочка Android TV (`feat/android-tv-cloud-shell`)

От `674e07d`. Capacitor открывает GitHub Pages с параметром `clientType=TV_DISPLAY`. В APK остаётся локальная страница повтора, экран удерживает `FLAG_KEEP_SCREEN_ON`. Синхронизация и `assembleDebug` прошли. Проверены содержимое APK, фокус, Enter и клик в Chromium с имитацией Pages. Далее проверить на ТВ запуск без сети, повтор после подключения, Back и удержание экрана. Публикации не было.

## Веб-обновления для «вечной» Android TV APK (`feat/android-cloud-web-update`)

От `main` (`674e07d`). В `useAppUpdater.ts` отключена автопроверка скачивания APK при загрузке с `https://ilyushinslava.github.io/detective-game/` (оставлена для локальных сборок `dist-android` и под явным флагом `?forceApkUpdate=1` или `VITE_ENABLE_REMOTE_APK_UPDATER=true`); в `SettingsModal.tsx` ссылка на скачивание APK скрыта внутри удалённой Android-оболочки. В `AppGlobalOverlays.tsx` разрешено тихое автообновление Service Worker на стартовом экране `TV_HOME` (в простое без комнаты и модалок), в `PwaUpdateToast.tsx` добавлена проверка обновления SW по `Capacitor App appStateChange` без конфликтов с `useHardwareBackButton`. Файлы `android/` и `capacitor.config.ts` не затронуты.

Vitest 36/36 (`useAppUpdater`, `PwaUpdateToast`, `useHardwareBackButton`, `SettingsModal`), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build` прошли. Открытых вопросов нет. Далее — публикация ветки и совместная проверка с новой Android TV оболочкой.

## Тесты ядра и сервера (`chore/tests-core-server-cleanup`)

От `03b5fc1`. Убраны дубли, проверки ТВ-сессии и очистки комнат используют код приложения и сервера. Для «Директивы Ноль» проверены приватность 2–9 мест, отказ десятому игроку и повторное занятие места, отключения и возврат 5–9 агентов на границе таймера, соседство на 6×6 и 7×7. Продуктовый код не менялся.

Vitest 179/179 в 10 изменённых файлах, обе проверки TypeScript и сборка прошли. Открытых вопросов нет. Далее согласовать слияние с учётом отдельной ветки тестов интерфейса.

## ТВ-финал и резерв «Директивы Ноль» (`feat/ss-9p-victory-and-stress`)

От `d139185`. Для 6–9 агентов показаны имя и портрет победителя, остальные с трофеями в одну колонку при 6 и в две при 7–9. На 7×7 проверено 41 разоблачение с зачистками, исчерпанием колоды и выходом агента. Правки правил не понадобились.

Vitest 21/21, обе проверки TypeScript и сборка прошли. Playwright в Chrome при 1280×720 подтвердил отсутствие прокрутки для 6–9 мест. Открытых вопросов по задаче нет. Далее совместная проверка с мобильной веткой после согласования слияния.

## Директива «Ноль» — 2–9 агентов (feat/secret-service-9p-core)

База 87673c8, параллельный коммит интерфейса afe8a2c. С ИИ, в сети и TV Party доступны 2–9 мест, Pass & Play остаётся на двоих. Поле 5×5 для 2–4, 6×6 для 5–6, 7×7 для 7–9. Цель 4 для троих и 3 для остальных. Сохранены индекс победителя, исходные места при выходе и учёт результатов через SQLite и PartyKit.

Ядро готово. Vitest 383/383, обе проверки TypeScript и production-сборка прошли. Изолированная проверка лобби в Playwright остановилась при загрузке React. Далее проверить лобби в полном приложении и применить миграцию 20261229_secret_service_9p.sql на тестовой БД до выпуска. Слияние и публикация не выполнялись.

## ТВ-контроллер (`feat/controller-tokens-cleanup`)

От `main` (`a535dbc`). На подключении и в лобби убраны папки, секции лобби разделены линиями. Цвета и тени подключения, лобби и панели сдвига используют тему Neo-Noir. Логика, переводы и data-testid сохранены.

Vitest 91/91, обе проверки TypeScript и production-сборка прошли. Playwright проверил ввод Морзе и лобби хоста и гостя при 320×568 и 375×667 без прокрутки. Задача завершена, открытых вопросов нет. Следующий шаг — согласовать слияние.

## Общие стили модалок (`feat/ui-tokens-and-flat-modals`)

От `main` (`8b27fc9`). Оформление окна вынесено в токены. Убраны внутренняя рамка и вложенные поверхности обычных строк. Выбор, предупреждения и карточки с корешком сохраняют оформление. Обновлены Card, ArchiveState и Switch. Отдельные экраны не менялись.

Vitest 39/39, обе проверки TypeScript и production-сборка прошли. Playwright сравнил паузу до и после при 320×568, 375×667 и 1280×720. Задача завершена. Следующий шаг — сверить совместный вид с параллельной веткой `feat/portraits-and-flat-lists` перед слиянием. Открытых вопросов нет.

## ТВ-главная и лобби «Киноафиша» (`feat/tv-cinema-redesign`)

От `main` (`0540807`) перенесён концепт B. На главной сохранён фокус на создании комнаты, доступны звук и язык. В лобби по центру QR, код комнаты и Морзе, слева форматы и режимы, справа игроки и готовность. Правила старта не менялись.

Vitest — 18/18. Playwright проверил изолированные компоненты в RU и EN при 1280×720 и 1920×1080, включая навигацию стрелками, длинное имя и 0/2/4 игроков. Обе проверки TypeScript и сборка прошли в общей рабочей копии с параллельными изменениями итогов и столов. Следующий шаг — проверить пульт и сканирование QR на физическом ТВ перед слиянием. Открытых вопросов по макету нет.

## BiometricSlider в лобби и стандарт экранов (`feat/lobby-biometric-and-style-doc`)

В `DesktopLobbyView.tsx` и мобильном `ModeShowcase.tsx` возвращён `BiometricSlider` с отпечатком пальца и ставкой `250` в качестве главного рубинового CTA `БЫСТРАЯ ИГРА` (поддерживает клик мышью, клавиатуру и свайп; обновлён визуальный стиль слайдера под новый рубиновый hero-акцент без возврата к старым коробкам `ModeCard`). В `docs/ui-neo-noir.md` зафиксирован новый стандарт экранов Under Inquiry и список экранов для поэтапного приведения к нему. Проверены Vitest (`screensInteraction.test.tsx`, `componentsUI.test.tsx`, `BiometricSlider.test.tsx` — 17/17), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build`. Следующий шаг — ревью и публикация ветки `feat/lobby-biometric-and-style-doc`.

## Десктопная и мобильная раскладка главного меню / лобби (`feat/desktop-lobby-layout`)

Создан отдельный десктопный компонент `src/components/lobby/DesktopLobbyView.tsx` (подключён в `LobbyHomeView.tsx` для `lg+`) и пересобран мобильный `ModeShowcase.tsx` (`< lg`) в едином современном стиле Neo-Noir (ТВ-версия не затронута):
- **ПК (`lg+`):** единый Top Bar (`ПОД ПОДОЗРЕНИЕМ` | `СЕТЕВЫЕ СТОЛЫ` со счётчиком, `ОБУЧЕНИЕ`, `СПРАВОЧНИК` | `Дело дня (+50)`, монеты, профиль / `Войти`, настройки); 2-колоночный Hero-экран с рубиновой кнопкой `БЫСТРАЯ ИГРА` (`250`), чистым списком вторичных режимов и веером из 5 реальных карточек персонажей (только портреты, номера `#01`..`#07`, прицел и синий штамп `АЛИБИ`, без текстовых имён).
- **Мобилка (`< lg`):** компактная шапка, мини-веер из 3 карточек без имён, крупный заголовок и слоган, рубиновая кнопка `БЫСТРАЯ ИГРА` (`250`), чистый список режимов (`Одиночная игра`, `На одном экране`, `Сетевые столы`, `ТВ режим`) и нижняя компактная строка (`Дело дня +50`, `Обучение`, `Справочник`).
Проверены Playwright на `1280×720`, `1440×900`, `390×844` (переполнение `0px`), Vitest (`screensInteraction.test.tsx`, `componentsUI.test.tsx` — 13/13), `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json` и `npm run build`. Следующий шаг — ревью и публикация ветки `feat/desktop-lobby-layout`.

## Единый SSOT карточек и статусов для ТВ и пульта (`feat/tv-controller-card-ssot`)

Вынесен единый источник истины `src/components/character/cardVisuals.ts` и токен `--neo-card-name-plate-bg` в `src/styles/neo-noir.css`. `CharacterCard`, `GameBoard`, `TvCell`, `TvBoardView`, `ControllerLocatorGrid`, `ControllerWaitingView`, `DetectiveNotebookModal`, `ControllerActionsAndConfirm` и `useControllerTargetsAndActions` переведены на общие рамки статусов (`АЛИБИ`, `АРЕСТОВАН`, `РАСКРЫТ`, `УБИТ`, цель, подсветка зоны 3×3), общий фон плашки имени и единый движок штампов `CharacterStamps` (с `prefers-reduced-motion` и `ExcludedCharacters` для дуэли). Проверены 5 профильных наборов Vitest, обе проверки TypeScript и production-сборка. Следующий шаг — ревью и публикация ветки `feat/tv-controller-card-ssot`.

## Контакты оператора (`chore/legal-contacts`)

В игре и на страницах конфиденциальности и удаления аккаунта на RU/EN указаны ilyush_in и sambody003@mail.ru. Профиль и статистика хранятся до удаления аккаунта пользователем, логи — до 30 дней, резервные копии — до 14 дней. Срок обработки запросов отдельно не задан. Прошли 2 теста LegalModal, обе проверки TypeScript и сборка. Следующий шаг — ревью ветки.

## Состояние на main (`e953b60`)

- **Бренд и ключи:** завершён ребрендинг в **`Under Inquiry`**; ключи восстановления выдаются в формате `INQR-` с сохранением обратной совместимости для ранее выданных ключей `NOIR-`.
- **Новые механики и визуальная полировка:** добавлены режимы/модификаторы **«Блокпост»** (в «Оцеплении») и **«Радиоперехват»** (в «Почерке убийцы»), а также плавные драматичные анимации статусных штампов (`АЛИБИ`, `АРЕСТОВАН`, `РАСКРЫТ`, `УБИТ`) с уважением к `prefers-reduced-motion`.
- **PWA и сборка:** оптимизирован прекэш Workbox — ~3.85 МБ (129 записей, 0 MP3 в прекэше).
- **Тесты и контроль качества:** `140` тестовых файлов (`1 367` тестов Vitest), `58/58` Playwright Browser, `12/12` Acceptance, `tsc --noEmit`, `tsc --noEmit -p tsconfig.app.json`, `npm run check:worker` и `npm run build` проходят без ошибок.

## CI на main после fc060d5

В `fix/ci-main` локально воспроизведены 6 падений из 58 в Playwright browser.
Исправлены разъезд меток режимов на 8 px и прокрутка списка действий на 5 px
при выборе линии на ТВ 1280×720. Обновлены ожидания для стрелок Академии,
перехода фокуса на улику и обратно, шрифтов ТВ и ширины матча на ПК.
Тексты ребрендинга и формат INQR прошли проверку без изменений.
Итог — browser 58/58, acceptance 12/12, 32 профильных теста Vitest, обе проверки
TypeScript, check:worker, standalone и production-сборка прошли.
GitHub CLI недоступен. Следующий шаг — сверить результат Actions после публикации
ветки и открытия PR в main. Проверка обновления APK по-прежнему ожидает ТВ.

## Ребрендинг Under Inquiry

Ветка `feat/rebrand-under-inquiry` от `447e7bf`. Обновлены EN-бренд, SEO, PWA,
имя Android, тексты RU/EN, правила, обучение и документы об аккаунте.
SQLite выдаёт ключи INQR с четырьмя группами и возвращает виртуальный адрес
на underinquiry.local. Старые ключи проверяются целиком до замены при смене пароля.
Схема, логины, Supabase, ключи хранилища, сетевые команды, CSS, Android applicationId
и URL обновления сохранены. Прошли 214 тестов Vitest в 21 файле, обе проверки
TypeScript и production-сборка. Следующий шаг — проверить обновление установленного
APK на Android TV перед выпуском. Смена пакета и адреса обновлений отложена
до отдельного решения владельца.

## Авторизация на Amvera (2026-12-28)

В `fix/amvera-auth-api-url` от `024579b` исправлена блокировка HTTPS-адресов
`*.amvera.tech` до отправки запросов профиля. Сохранены приоритет `VITE_LOCAL_API_URL`,
LAN и standalone. Вход и профиль показывают место хранения и объясняют сбой 503 на RU/EN.
Сервер и настройки Supabase не менялись. Прошли 59 тестов Vitest, обе проверки TypeScript
и production-сборка. В Chromium с локальной SQLite вместо боевого API проверены F5 гостя,
регистрация, сессия после перезапуска, восстановление, вход и 503.
Следующий шаг — ревью и согласование публикации. Реальная Amvera не проверялась.

## Мобильная вёрстка и профиль (2026-12-28)

В `fix/layout-mobile-and-profile` от `8ae52b8` исправлены прокрутка профиля, шторки карт,
справочника и низких экранов, доступ к Морзе, размеры стрелок и кнопок пульта.
Игровая логика сохранена. На 320×568 сторона стрелки 29 px, на 375×667 — 42 px.
Проверены 55 тестов Vitest, обе проверки TypeScript и production-сборка.
Playwright на локальных компонентах прошёл 320×568, 375×667, 800×360, 1280×720,
для профиля также 1024×768 и 1366×768. Открытых вопросов по задаче нет.
Следующий шаг — ревью и согласование слияния. Предыдущий этап Android TV описан ниже.

## Обновление Android TV (2026-12-28)

В `feat/android-apk-auto-update` от `0d99fef` добавлены проверка GitHub Pages при запуске,
модалка с управлением пультом, загрузка APK через HTTPS и запуск системного установщика.
Версия 1.0.1 (1001). Инструкция по ключу подписи и публикации — в README.
Проверены Vitest (30 тестов), TypeScript, build, android:sync, debug APK (JDK 21)
и фокус пульта в Playwright с имитацией Android. Следующий шаг — подготовить подписанный
релиз, опубликовать по согласованию и проверить переход на больший versionCode на ТВ.

## Текущее состояние на 2026-12-25

**Компактная шапка действий пульта и обратный порядок хроники ТВ** влиты в `main` (`0d99fef`). В `ControllerActionsAndConfirm.tsx` ужата шапка панели действий мобильного контроллера, а в `TvBoardSidebar.tsx` последние записи хроники на экране ТВ отображаются первыми.

**Единый обработчик аппаратной кнопки «Назад» и баннер Android TV** влиты в `main` (`2ce25b7`). Добавлен хук `useHardwareBackButton.ts` (с тестами `useHardwareBackButton.test.tsx`), объединённый с `App.tsx`, `MainMenu.tsx`, `Modal.tsx`, `useTvBoardControls.ts` и локализацией RU/EN; в `AndroidManifest.xml` подключён баннер лаунчера `drawable-xhdpi/tv_banner.png`.

**Синхронизация 3 E2E-тестов с компактной шапкой и расширенным полем** в `fix/ci-3-e2e-after-round68` от `main`. После сжатия шапки `GameTopHeader` (`36×36` на `< 640px`) и `--board-edge` (`1.5rem / 1.375rem / 1.25rem / 1.05rem`) в `ab1fcd7` обновлены проверки геометрии в `e2e/academy-course.e2e.mjs`, `e2e/onboarding-tips.e2e.mjs` и `e2e/tv-reject.e2e.mjs` без ослабления проверок. Локально прошли все 3 Playwright-теста (`3/3`) и `npx tsc --noEmit`. Публикации не было.

**Синхронизация правил, документации и тестов (Раунд 68)** в `round68/docs-rules-and-tests-sync` от `main` (`ab1fcd7`). Исправлены расхождения во внутриигровых правилах (`rulesData.ts` RU/EN) и усилен `rulesAudit.test.ts`; добавлены юнит-тесты на серверное маскирование `disguisedNotification.targetRole`, паузу хода ИИ в `useAiTurn`, задержку `IdentityRevealModal` и шторку в `GameLifecycleModals`, анимацию переезда патруля (`patrolTransition`), предпросмотр карты на реальном поле (`handPreviewId`) и исход `exposed` в `SuspenseOverlay`; удалены мёртвый инлайн-тест `localStorage` в `tvSessionPersistence.test.ts` и дублирующая АТАКА 2 в `security.pentest.test.ts`; синхронизированы `PROJECT_STATUS.md`, `INVARIANTS.md`, `GAME_RULES.md`, `GAME_MODES.md`, `ARCHITECTURE.md`, `PROJECT_OVERVIEW.md` и `README.md`. Игровая логика и UI-поведение не менялись.

**Окно новой личности, кинематографика убийства и расширение игрового поля** влиты в `main` (`ab1fcd7`). При убийстве Оперативника с запасной картой прикрытия выставляется `disguisedNotification` с `targetRole: "DETECTIVE"` и корректно маскируется на сервере; `GameLifecycleModals` дожидается завершения кинематографики события перед показом `IdentityRevealModal`, `useAiTurn` не перезаписывает уведомление ходом ИИ, а `BlindfoldCurtain` не перекрывает кинематографику и смену личности в PVP. В `tvDramaturgy.ts`, `useSuspenseClimax.ts` и `SuspenseOverlay.tsx` добавлена короткая Neo-Noir кинематографика убийства (`outcome: 'killed'`, `1250 мс`). Шапка, статус-бар, `GameActionDock` (`94px/104px`) и `RoleCards` сжаты по высоте с сохранением фиксированных размеров слотов, чтобы `.match-board` со стрелками растягивался от края до края без скачков.

**UI-полировка и предпросмотр карт на реальном поле** влиты в `main` (`2d96300`). Удалён `CardPositionPreview` и кнопка «Выбрать»: в шторках «Досье» и «Маски вора» выбор карты переведён на двухшаговый поток (`handPreviewId`) — 1-й тап подсвечивает карточку прямо на реальном поле и блокирует сдвиги, 2-й тап подтверждает действие. В `SuspenseOverlay` разделены исходы `alibi` (синий штамп) и `caught`/`exposed` (рубиновый удар), в `THIEF_HUNT` добавлена анимация переезда патруля (`patrolTransition`), обновлены слоган (`tagline`), оверлей `ModeDetailView`, фиксированные футеры модалок и высота `GameActionDock`.

**Два сбоя browser в Linux CI** и **синхронизация Playwright с интерфейсом** влиты в `main` (`6d30041`, `af35746`). На пульте 5×5 уменьшен отступ и разрешён перенос длинных фамилий без обрезки; тест манёвра ждёт стабильной дорожки и события `LINE_PREVIEW`; локально прошли acceptance `12/12` и browser `58/58`.

**Раунд 67** завершён в round67/codex-ub-mode-splits от b606b82 (слияние обеих QA-веток поверх локального main). Выделены проверки действий, расчёт местных наград, сборка профиля, переход хода и поворот линии. Правила и API хука сохранены. Тест пульта учитывает существующий шаг подтверждения карты. В изолированной копии прошли npm run audit:all (1334 теста, TypeScript, Worker, сборка PWA) и git diff --check. На одинаковых данных совпали 58 320 результатов валидации, 120 переходов хода и 480 сдвигов. При интеграции с параллельной веткой сверить тест подтверждения на пульте. Публикации не было.

**Сетевой старт и выбор карт** завершены в `fix/qa-net-and-board-lock` от локального `main` (51bbc6b). Лобби ждёт серверную раздачу. При возврате участника сервер повторно проверяет готовность, а при старте отправляет обоим снимок PLAYING. В изолированной копии прошли обе проверки TypeScript, 933 теста сервера, хуков и утилит, 18 тестов компонентов, 3 сценария Playwright и сборка PWA. Перед интеграцией сверить main с GitHub (прокси вернул 502) и совместимость с параллельными правками поля. Публикации не было.

**Раунд 64a** завершён в `round64a/codex-hardening-and-perf` от `main` (`9a7ff70`). Стабилизированы обработчики и вычисления поля, действий и профиля, сокращены повторные обходы поля ИИ. Ссылка подключения к ТВ вынесена из game-core. Исправлен повторный поиск на том же сокете, усилены очистка комнат, обработка возвращения 2–4 игроков, журналирование ошибок и закрытие SQLite. Механики и интерфейс без изменений. В изолированной копии 64a прошёл `npm run audit:all` (1325 тестов в 134 файлах, TypeScript, Worker, PWA с 154 записями прекэша). Проверены повторные SIGINT и SIGTERM и `git diff --check`. Следующий шаг при интеграции с 64b — сверить тест LegalModal с языковым фрагментом ссылки. Публикации не было.

**Раунд 63a** в `round63a/codex-en-names-and-daily-case` от `main` (`d314fa1`). EN-05 — латинские имена всех 50 персонажей и 25 карточек дуэли в интерфейсе и хронике. Дело дня — оперативник против ИИ, поле 5×5 и ход ИИ зависят от даты UTC и действий игрока. Цель — задержать за 8 ходов оперативника. За выполнение даётся 50 локальных монет один раз на дату в браузере. Результат и бонус хранятся в localStorage, серверные ставки не менялись. Исправлена блокировка выбора цели после хода ИИ. Прошли обе проверки TypeScript, 1312 тестов Vitest в 133 файлах, сборка PWA и Playwright на 320×568 и 1280×720 в RU/EN, включая отдельную проверку повторной победы. Далее сверить с параллельной веткой 63b при интеграции. Публикации не было.

**Раунд 62a** в `round62a/codex-privacy-and-compliance` от `main` (`3a29975`). P01, P02, P03, P04, P08, P10, P13 — отчёт о сбое по кнопке, удаление привязанных отзывов и связей SQLite с заданиями доставки, сброс данных устройства, однократный показ серверного ключа, обновлённые тексты RU/EN. Старые локальные копии ключа удаляются при запуске. При восстановлении со сменой пароля выдаётся новый ключ. В `npm run audit:all` прошли 1291 тест, TypeScript, Worker и сборка PWA. После переноса проверок в AuthContext прошли все 11 тестов набора. Перед выпуском проверить и применить `20261224_feedback_cascade.sql`, заполнить контакты оператора и сроки хранения. Миграция не применялась, публикации не было.

**Раунд 61a** в `round61a/codex-meta-audit-fixes` от `main` (`9857768`). В коде закрыты META-01–12. В матче 3–4 агентов вышедшие пропускаются, номера мест сохраняются, последний активный побеждает. Доставка в Supabase учитывает все места после привязки профилей. Для локальных результатов добавлена очередь по владельцу, для обеих БД независимый поиск в `/data` и `/data/.match-data`. Для привилегированного ключа нужен серверный URL. В «Оцеплении» и «Почерке убийцы» лимит равен 16 парам ходов по умолчанию, таймаут расходует ход, при достижении лимита без победителя объявляется ничья. Маска расходует карту колоды. Исправлены учёт ложных обвинений, сдвигов и подсветка ТВ. В `npm run audit:all` прошли 1286 тестов, TypeScript, Worker и сборка Vite PWA. Следующий шаг — проверить миграцию `20261223_trusted_agent_result.sql` на тестовой БД до выпуска и сохранность раздельных БД на Amvera. Миграция не применялась, публикации не было.

**Раунд 60** завершён в `main` на `9857768` после объединения 59a и 59b. Вынесены общие элементы управления, сетевые сообщения и функции локализации счётчиков. Параллельная ветка 61b в 61a не включена.

## Предыдущие этапы

**Раунд 59a** в `round59a/codex-server-sec-and-pwa` от `00bd7ec`. Закрыты SEC-01–02, SRV-01–05, QA-01–03, OPS-01 и PWA-01. При смене хоста отзываются оба токена. Исправлены места ТВ, реванш, итоги отключений агентов, раздача, банк, часы и гостевые номера. Добавлены origin API в CSP, MP3 в precache и поиск БД в прежнем каталоге. До записи в журнал очередь хранит до 128 результатов в памяти, повторы через 30/60/120/240 с. При переполнении или исчерпании попыток незаписанный результат теряется с сообщением в журнале ошибок. На отдельном снимке без параллельных правок прошёл `npm run audit:all` (1275 тестов, TypeScript, Worker, Vite PWA). Открытых вопросов по коду нет. Следующий шаг — сверить с параллельной веткой перед слиянием. Публикации не было.

**Раунд 58a** в `round58a/codex-gameplay-and-ai-fixes` от `8d7fadc`. Исправлены QA-01–QA-09 и перевод подсказки LINE_UP. Сервер завершает дуэль после 8 минут игры без учёта серверных пауз и отклоняет подтверждение без запроса реванша. В локальной дуэли каждая передача хода закрывает поле. Шторка и локальная пауза останавливают часы и ИИ. Исправлены выбор места агента, сброс флага ИИ и учёт проверок после смены маски. Прошёл `npm run audit:all` (1262 теста, TypeScript, Worker, Vite PWA). Открытых вопросов по исправлениям нет. Следующий шаг — сверить с 58b перед согласованием слияния. Публикации не было.

**Раунд 57a** в `round57a/codex-prod-blockers` от `1678470`. Amvera запускает сервер с MATCH_DATA_DIR=/data на постоянном томе. После трёх повторов записи (1, 2, 4 с) комната завершается. До первой успешной записи фоновый повтор хранится в памяти процесса, после неё работает штатный журнал. Пароль и восстановление требуют подключения, старый локальный аккаунт можно удалить без API. Регистрация ограничена пятью попытками в минуту на IP, согласие при открытии снято. На отдельном снимке базы с правками 57a прошёл `npm run audit:all` (1254 теста, TypeScript, Worker, Vite PWA). Следующий шаг — проверить запись обеих БД и сохранность после пересоздания контейнера на Amvera. Публикации не было.

**Интеграция 56a и 56b в локальной `main`.** Сохранены переводы RU/EN и компактные отступы ТВ до 760 px включительно. Следующий шаг — проверить длинные английские подписи на устройствах. Публикация отложена.

**Раунд 56b — сборка и I18N-04/05** в `round56b/ag-chunks-and-full-en` от `main` (`4cdfc74`). Rollup выделяет общие модули ТВ и пульта автоматически. LegalModal подключён статически. Игровые экраны, дуэль, ТВ, пульт и отказы сервера используют RU/EN. Журнал переводится при показе, неизвестные записи сохраняют исходный текст. Серверные коды, баланс, GAME_RULES и workflows не менялись. Обе проверки TypeScript, Vitest по components/hooks/utils (920/920) и Vite с PWA прошли без предупреждений Rollup. Открытых вопросов по коду нет. Следующий шаг — проверить длинные английские подписи на устройствах перед интеграцией. Публикации не было.

**Раунд 56a — исправление падений CI (`Playwright (browser)`)** в `round56a/codex-fix-ci` от `main` (`4cdfc74`). Воспроизведён 8.7-минутный провал джобы `Playwright (browser)` (10/57 упавших тестов, при зелёных `validate-and-build` и `Playwright (acceptance)` 12/12). Исправлены 3 бага приложения: в `Modal.tsx` — откат `history.back()` больше не сбрасывает сменённый URL (вход ТВ-хоста из `TvPartyModal`) и фокус не застревает на контейнере `<motion.div tabIndex={-1}>` внутри `<dialog>.showModal()` (`CreateRoomModal`); в `TvBoardSidebar.tsx` — ужаты вертикальные отступы при `max-height: 760px` для устранения переполнения списка действий на 1280×720 без потери стабильной геометрии. Синхронизированы 5 устаревших E2E-спеков с уже принятым поведением (`matchPot: 0` без резервов ставок, мгновенная отправка `DUEL_ACCUSE`, единая панель дорожек «МАНЁВР», освобождение места второго телефона перед Pass & Play и текст ошибки «Шлюз недоступен»). Проверено: 15/15 затронутых E2E-тестов, `npm run audit:all` (Vitest, TypeScript app/worker, Vite PWA), `build:standalone` и acceptance-тест модалок. Из-за параллельной работы в основной папке над `round56b/ag-chunks-and-full-en` проверка и коммит выполнены в изолированном worktree (удалён после фиксации). Следующий шаг — пуш `round56a/codex-fix-ci` и проверка CI на GitHub Actions.

**Раунд 55a — QA-01…05 и тест вибрации** в `round55a/codex-qa-e2e-and-tv-test` от `main` (`f4c7173`). Проверены два одновременных повтора записи результата, баланс и статистика, прототип в процессе сервера, форма входа и ход после офлайн-перезагрузки PWA. Полные ТВ-партии с F5 прошли для 3 и 4 игроков с переходом хода к первому и победой при 4 и 3 трофеях соответственно. В тесте браузерной вибрации отключён плагин Capacitor. Игровой код не менялся. Vitest 4/4 точечно и 1247/1247 в общем прогоне, TypeScript, сборка PWA и пять сценариев Playwright прошли. Из-за одновременной работы над 55b аудит выполнен в отдельной копии с явным путём к setupJsdomMedia.ts. Следующий шаг — согласовать объединение с 55b.

**Раунд 54a — PERF-01…08 и A11Y-01…05** в `round54a/codex-perf-audio-a11y` от `main` (`8aaa9fe`). Восстановление звука, безопасная остановка, оптимизация ТВ и мобильных эффектов, настройки вибрации и движения, управление с клавиатуры и пульта, доступность выбора. Точечно 24/24, обе проверки TypeScript, Vite и PWA прошли. В Chromium позиции блоков ТВ при смене состояния стабильны на 1280×720 и 1920×1080 (резервные шрифты). В изолированной копии общий Vitest выполнил 220 тестов, 39 файлов не загрузили setupJsdomMedia.ts из-за пути к родительскому проекту. Следующий шаг — проверить общий набор в основной папке и совместить изменения с 54b. На iOS Safari и пульте устройства не проверено.

**Раунд 53a — Data и Network** завершён в `round53a/codex-data-and-network` от локального main (027d41c). DATA-01/02 — отдельные офлайн-ID с переносом старых записей SQLite, проверка квитанции и места, удаление сессии после подтверждения. NET-01…05 — снятие комнаты со всех реестров при старте, проверка приватности, обновление TTL хостом, вместимость по режиму, подтверждение ROOM_STATUS, разброс задержек и проверка шлюза. Проверена отдельная копия без параллельных изменений. Из 449 тестов один таймаут /health, повтор файла 17/17. TypeScript, Worker и Vite с PWA прошли. Следующий шаг — сверить параллельные изменения клиента при интеграции. Публикация не выполнялась.

**Раунд 52a — PROD-01…06** завершён в `round52a/codex-prod-docker-health` от `main` (`1f6c00d`). Docker копирует деревья server и src, установка через npm ci. Для БД добавлен MATCH_DATA_DIR (по умолчанию .match-data). GET/HEAD /health проверяют обе SQLite standalone и хранилище Main в Worker на соответствующем шлюзе, при ошибке возвращают 503. HTTP/WS получают до 4 с на закрытие. Расширенный `npm run audit:all` прошёл (1 216 тестов, 127 файлов, TypeScript приложения и Worker, Vite). Разовый сбой теста SECRET_SERVICE не повторился отдельно и в полном прогоне. Проверены отказы обеих БД и закрытие WS. Следующий шаг перед выпуском — собрать образ на машине с Docker (локально недоступен), подключить постоянный том Amvera /data и задать MATCH_DATA_DIR=/data/.match-data.

**Раунд 47 — синхронизация документации и архив** в `round47/docs-sync-and-archive` от `main` (`5cac609`). Код приложения не изменялся. В [INVARIANTS.md](../INVARIANTS.md) зафиксированы инварианты QR-сканера (`useBarCodeDetectorIfSupported: false`, `pinch-to-zoom`, жёсткий teardown камеры), сохранение недоступной «Зачистки» в DOM в состоянии `disabled` («Нет выбывших»), единый режим панели манёвра **«МАНЁВР»** на пульте и сплошная заливка `#07080B` вокруг iOS Dynamic Island / safe-area. Обновлены [ARCHITECTURE.md](ARCHITECTURE.md), [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md), [ui-neo-noir.md](../.agents/rules/ui-neo-noir.md), [code-quality.md](../.agents/rules/code-quality.md) (исключение для CW-тона Морзе в `src/utils/audio.ts`) и [README.md](../README.md) (1 193 теста в 125 файлах, ярлык PWA «Подключиться к ТВ», iOS safe-area). Исторические разделы раундов 11–37 и старый протокол регрессии `2.3.5` перенесены в `docs/archive/`.

**Правки контроллера и ТВ на `main` (`54fcc76`..`5cac609`):** удалён «Накал в городе» на ТВ, упрощена панель манёвра пульта (только дорожки **«МАНЁВР»**, без «Рельсы» и «Перекрёсток»), недоступная «Зачистка» остаётся в DOM в состоянии `disabled`, добавлен `pinch-to-zoom`, `useBarCodeDetectorIfSupported: false` и жёсткий teardown камеры в QR-сканере, подключён `IBM Plex Mono`.

**Раунд 45b — синхронизация и правила** (`b15dcca` / `f1e9632`). Пульт отправляет парное превью один раз. Подключения с `stateFormat=single` получают один маскированный `STATE_UPDATE.state`, старые клиенты сохраняют оба формата. Полное поле в TV Party показываем только на ТВ. Ядро, сервер и пульт проверяют доступность зачистки. Исправлены саморазоблачение агента и приоритет заданной цели. Ограничения режимов и числовые параметры собраны в `gameRules.ts`.

**Раунд 44 — iOS PWA** (`f1eac39`). Верхняя safe area закрыта сплошным фоном `#07080B` поверх экранов и диалогов. Сохранены отступы шапок, разрешено выделение в полях ввода, добавлен ярлык «Подключиться к ТВ».

**Раунд 41b — экономика и сохранность результатов** (`d299497` / `7518d99`). В standalone резерв привязан к активному матчу, месту и профилю. Клиент ждёт подтверждения SQLite. Банк выплачивается один раз по фактическим списаниям; неполный банк, ничья и отмена возвращают резервы. При сбое профиля SQLite сохраняет задание на повтор, API отвечает `503 PROFILE_SYNC_PENDING`. Worker удерживает пустую комнату до записи результата.

**Раунд 40b — приватность, реванши и CI.** После выхода или истечения срока возврата соперника объявление сохраняет приватность и ставку. Реванш `SECRET_SERVICE` учитывает 2–4 места и личные секреты. Изменение распределения ролей требует новой готовности. TV Pass & Play стартует с одним пультом после освобождения остальных мест; таймер при обрыве останавливается на ходе любой роли. CI проверяет Worker и кэширует Chromium по версии Playwright, ОС и архитектуре.

---

## Открытые вопросы и следующий шаг

- **Продуктовые согласования и выпуск:** точка вызова `reserveBet` в игровом потоке, применение миграций `20261223_trusted_agent_result.sql`, `20261224_feedback_cascade.sql` и `20261229_secret_service_9p.sql` на тестовой/боевой Supabase БД, заполнение контактов оператора и сроков хранения, переключение `.env.production` с `detective-game.fly.dev` на актуальный Render URL (`https://detective-game-server.onrender.com`).
- **Проверка на физических устройствах:** холодный старт и статус-бар установленной PWA на iPhone (Dynamic Island / safe-area), замер отклика пульта и QR-сканера на реальных iOS/Android, проверка на Android TV (1280×720 / 1920×1080, D-Pad, Chrome 79+) и длинных английских подписей.
- **Следующий шаг:** после слияния `docs/sync-with-current-code` — проверить актуальный прогон Linux CI и согласовать переключение `.env.production` на Render перед следующей публикацией `gh-pages`.

---

## Как проверить локально

```bash
npx tsc --noEmit
npx tsc --noEmit -p tsconfig.app.json
npm run check:worker
npx vitest run
npm run build
```

## Проверка Render / Standalone и SQLite

При старте `server-standalone.mjs` пишет в stdout строку `STORAGE_READY` с выбранным `dbDir` и флагом `legacyDirDetected`. Ручной дымовой тест после деплоя на Render (`https://detective-game-server.onrender.com`, см. [DEPLOY_RENDER.md](DEPLOY_RENDER.md)):

```bash
export SERVER_URL="https://detective-game-server.onrender.com"

# 1. Проверка здоровья и доступности обеих SQLite
curl -fsS "$SERVER_URL/health"

# 2. Создание/сохранение профиля (скопируйте sessionToken из ответа)
curl -fsS -X POST "$SERVER_URL/api/profile/init" \
  -H "Content-Type: application/json" \
  -d '{"agentName":"RenderSmoke"}'

# 3. Проверка чтения профиля по Bearer-токену
curl -fsS "$SERVER_URL/api/profile" \
  -H "Authorization: Bearer <SESSION_TOKEN>"
```

*(На тарифе Render Free файлы SQLite временные и очищаются при засыпании, перезапуске или новом деплое.)*

## Правила фиксации изменений

1. Работа в отдельной ветке (`feature/*`, `fix/*`, `round*/*`), прямой коммит в `main` запрещён.
2. Слияние в `main` через Pull Request после успешного удалённого CI и согласования согласно [AGENTS.md](../AGENTS.md).
3. Если слияние автоматически публикует игру или сервер, требуется отдельное согласование публикации.
4. После слияния ветку удалить (`git branch -d`).
