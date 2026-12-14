# Сводный статус проекта: что сделано / что впереди

> Проект: **«Под подозрением» (Prime Suspect)**
> Целевая локальная ветка: **`main`**
> Дата обновления: **2026-12-14**
> Полная история предыдущих этапов (до 2026-12-08): [PROJECT_STATUS_HISTORY.md](archive/PROJECT_STATUS_HISTORY.md)

## Миграция на PartyServer и Wrangler, 2026-12-14

- Ветка `feature/partyserver-worker` от `eb1579c`. Новый вход `src/server/worker.ts`, SQLite Durable Objects Main, Lobby и Matchmaker. Игровое ядро, LINE_UP и standalone не менялись. Оба формата маршрутов сохранены. Столы и Морзе используют память одного Main, при перезапуске активные игры могут прерваться.
- Прошли TypeScript (корень, приложение и Worker), Vitest 981/981, production-сборка и Wrangler dry-run. На локальном Worker проверены оба пути WS, список комнат, очередь, PING и отказ чужому Origin.
- Playwright на 127.0.0.1 — суммарно 50/50 E2E (49 в предыдущем прогоне с повторами и отдельно прошедший после исправлений `tv-reject`). У пяти кнопок шапки область нажатия увеличена до 44×44 при видимом размере 36×36 на телефоне. Проверены отсутствие перекрытий и геометрия поля на 320×568, 375×667, 390×650 и 430×932.
- В `tv-reject` вместо запрещённого клиентского `END_TURN` используется действие по режиму (`ESCAPE_MANIAC` или `DISGUISE`). Проверены приватность отказов, передача хода детективу и исчезновение следа сдвига. После правок прошли целевые Vitest 21/21, все три проверки TypeScript, production-сборка и Wrangler dry-run. Видимость LINE_UP не менялась.
- Следующий шаг — согласовать публикацию и задать домен Worker в VITE_WS_GATEWAY перед сборкой клиента. Push и деплоя не было.

## Локальная консолидация, 2026-12-14

- В `faca2d0` перенесены имена c12, c33, c36 и c37. Прошли 15 тестов блокнота и Академии.
- Рабочая папка — `C:/Projects/detective-game-local-development`. Общая история Git находится в `C:/Projects/_archive/detective-game`. Эту папку необходимо сохранить. Связь восстановлена, проверка связности Git прошла.
- Baseline и recovery перенесены в архив. Windows заблокировала перенос исходного каталога detective-game целиком. Оставшиеся файлы скопированы в архив без перезаписи. После снятия блокировки сохранить остатки отдельно.
- Согласовано локальное слияние в main с полной проверкой. Публикация и миграция БД остаются отдельными шагами.

## Готовность к слиянию, 2026-12-14

- **`feature/local-development` готова к слиянию в локальную `main` по результатам проверок.** На `fbae698` прошли обе проверки TypeScript, полный Vitest (981 из 981 теста в 119 файлах) и production-сборка.
- После F5 хост и игрок автоматически возвращаются в комнату на прежнее место, пока сервер сохраняет слот. Устранены повторные звуки меню и наложение эффектов. Для автовхода в ТВ-режим нужны Android и ТВ-маркер в User-Agent. Ручной вход сохранён.
- В ветке есть миграция `20261214_profile_stats_invoker.sql`. Триггер начальной статистики проверяет роль вызывающего. Перед выпуском проверить гонку в двух сессиях PostgreSQL и по согласованию применить миграцию. В этом прогоне удалённую БД не меняли, браузер и устройства не проверяли.
- Следующий шаг — CI в PR и согласование слияния. Для выпуска обновить клиент и сервер вместе.

## Продолжение работы

В новом чате откройте рабочее дерево `C:/Projects/detective-game-local-development` и напишите «Продолжаем работу». Сверьте ветку и рабочую копию через Git. Читайте только профильные документы из [AGENTS.md](../AGENTS.md). Обновляйте этот блок после завершения задачи и перед переносом.

### Android TV и рабочие папки, 2026-12-14

- Исправлен запуск на телефонах. Автовход требует Android и ТВ-маркера в User-Agent. Leanback в манифесте необязателен. Ручной ТВ-вход сохранён. Видимость LINE_UP не менялась.
- Прошли 27 тестов Vitest, обе проверки TypeScript и production-сборка во временный каталог. Нативный запуск не проверялся. На ТВ без маркера в User-Agent нужен ручной вход.
- Инвентаризация C:/Projects относительно 5d381f3 до исправления. detective-game — основное дерево того же репозитория, feature/network-hardening (1ff5fce), 2 своих коммита против 110 в текущей ветке, 7 изменённых файлов и 3 неотслеживаемые записи. detective-game-mobile-baseline содержит только node_modules. redmi-a3x-optimization — отдельная диагностика телефона.
- detective-game-recovery-2026-12-04 содержит архивы, legacy-main и bare-репозиторий recovery.git. local-development (05adaf6) отстаёт на 71 коммит. game-feel-and-polish (14fd8f6) имеет 4 отдельных коммита против 175, этот коммит доступен в локальной feature/game-feel-and-polish.
- Следующий шаг — сохранить незакоммиченные правки основного дерева и сравнить 8a7b17a, 1ff5fce и архивные изменения перед согласованием объединения. Папки не удалялись, слияний не было.

### Звук и мобильная сборка, 2026-12-14

- Общая защита click/tapMenu на 85 мс, один активный эффект или джингл, одна разблокировка AudioContext при первом вводе. ТВ-эмбиент ambient.mp3 остаётся отдельной петлёй. Содержимое MP3 на слух не проверялось.
- Прошли 975 тестов Vitest, обе проверки TypeScript, production и веб-сборка для Capacitor. dist 7,11 МБ, dist-android 7,10 МБ. На старте оболочки HTML ссылается на 953 КБ JS, включая Supabase и игровое ядро, и 232 КБ CSS. Файлы найдены.
- До мобильного релиза согласовать start_url и scope манифеста с базой / (сейчас /detective-game/), добавить платформу iOS. Следом проверить холодный старт и звук на устройствах. Нативные приложения не собирались.

### Возврат в сетевую комнату после F5, 2026-12-14

- Завершено. Хост и игрок возвращаются в тот же слот, пока сервер его сохраняет. Снимок `mp_session` хранится только в sessionStorage вкладки. Сервер обновляет токены и не создаёт стол по устаревшей сессии. Выход, закрытие, завершение матча, вытеснение и отказ в восстановлении очищают снимок. Видимость LINE_UP без изменений.
- Локально прошли Vitest 87/87, Chrome E2E 3/3 (F5 в лобби и матче, выход, тайм-аут после переподключения), обе проверки TypeScript и production-сборка.
- Открытых вопросов нет. Следующий шаг — полный CI при PR. Для выпуска нужны обновления клиента и сервера, публикации не было.

### P1 — предрелизная проверка, 2026-12-14

- Из production исключены тестовые комнаты и импорт серверного реестра. CI проверяет также tsconfig.app.json. Игровая логика и LINE_UP без изменений.
- Vitest 58/58, обе проверки TypeScript и сборка без предупреждений прошли. Проверены /detective-game/, PWA (106 записей), иконки, 124 шрифта, 25 аудиофайлов, CSP и адреса PartyKit/standalone. Признаков приватных ключей в клиенте и временных файлов в индексе не найдено.
- На `3d046a4` локально в Chrome прошли 16/16 сценариев `online-match-lifecycle.e2e.mjs` (2,8 мин), включая список столов, вход по Морзе, переподключение и дуэль 375×667. Исправления не потребовались.
- Следующий шаг — полный CI с E2E при будущем PR в main. Удалённые сервисы не проверялись.

### DEBT-02 — Академия и 375×667, 2026-12-14

- Playwright прошёл 4 дела Академии подряд (3 + 3 + 4 + 6 шагов) до выхода в меню. Проверены меню, выбор игры, дуэль, ТВ-пульт и восстановление профиля по ключу с Safe Area 30/24 px в Chromium.
- Исправлены верхний отступ дуэли, обрезание фамилий на пульте 5×5 и выход кнопок восстановления за Safe Area. Логика и видимость LINE_UP сохранены.
- Playwright 8/8, Vitest 40/40, обе проверки TypeScript и production-сборка прошли. Эта часть DEBT-02 закрыта. Следующий шаг — сверить оставшиеся пункты DEBT-02.

### P0 — БД и доставка результатов, 2026-12-14

- В PGlite воспроизведена подмена стартовой статистики после `20261208_security_hardening.sql`. Миграция `20261214_profile_stats_invoker.sql` возвращает триггеру проверку роли вызывающего.
- Проверены доступ к RPC только у service_role среди прикладных ролей, изоляция истории, однократное начисление и повтор после потери ответа. PGlite сериализует запросы одной сессии. Vitest 53/53, обе проверки TypeScript и сборка прошли.
- Перед выпуском проверить гонку в двух сессиях PostgreSQL и применить миграцию по согласованию. Удалённая БД не изменялась.

### Планшетная навигация по столам — 2026-12-14

- В E2E обновлены названия кнопок «Открытые» и «Приватные»; проверки вёрстки и навигации сохранены.
- Playwright с установленным Chrome: 5/5 сценариев прошли. После результатов процесс задержался при остановке серверов и был прерван; штатный код завершения не получен.
- Следующий шаг: найти отсутствующий диагностический набор и проверить устройства; решение о видимости `LINE_UP` остаётся за владельцем.
### Локальные E2E и проверка токена хоста — 2026-12-14

- Playwright с установленным Chrome: 4/6 сценариев прошли; два планшетных упали на устаревшем селекторе «Открытые игры» (в интерфейсе «Открытые»). Файл `e2e/local-layout-diagnostic.e2e.mjs` отсутствует, поэтому его сценарии не выполнялись. После вывода результатов процесс завис при остановке серверов и был прерван.
- Логика токенов изучена без изменений: клиент сохраняет `authToken` в `sessionStorage`, отдельный `hostToken` не сохраняет; автоматическое восстановление обычной сетевой комнаты после F5 не обнаружено. При повторном входе сервер может восстановить место по `authToken`; отдельная ротация `hostToken` действует при восстановлении по нему.
- Следующий шаг: согласовать устранение устаревших селекторов и найти отсутствующий диагностический набор; проверить устройства и решить вопрос видимости `LINE_UP`.
### Проверка текущих локальных исправлений — 2026-12-14

- Исправлены базовый путь и устаревшие действия в E2E, компактная вёрстка, видимость кнопки повтора загрузки столов и экрана итогов, а также переход ТВ-фокуса на элементы с `tabIndex=-1`. Неотслеживаемый `docs/HANDOFF_2026-12-14.md` сохранён.
- Профильные Vitest: 41/41 в пяти файлах. Оба конфига TypeScript и production-сборка прошли.
- Playwright с установленным Chrome: все 17 сценариев двух наборов прошли при повторном прогоне. После вывода последнего результата процесс задержался при остановке серверов и был прерван; в предыдущем прогоне вкладка Chrome аварийно закрылась в первом сценарии.
- Следующий шаг: проверка на физическом ТВ и смартфоне и решение владельца о видимости `LINE_UP`; готовый локальный коммит можно отправить командой `git push origin feature/local-development`.

### Интеграционная проверка после DEBT-01 — 2026-12-14

- Vitest — 967/967 в 119 файлах. Оба конфига TypeScript прошли. Vite и PWA сформировали production-сборку, оболочка зависла после вывода итогов.
- В [Playwright](../e2e/online-match-lifecycle.e2e.mjs) добавлены и прошли два сценария `LINE_UP` («Очная ставка»). Проверены вопрос и смена хода, отсчёт и новый таймер, шторка Pass & Play, серверная пауза ТВ с возобновлением с того же остатка, выбор каждой из 25 клеток на пульте и принятие одного обвинения сервером. Для проверки использован установленный Chrome и свободные локальные порты.
- Из прежних сценариев онлайн-тайм-аут прошёл, девять упали также на `4cd3e16`. В ТВ-наборе прошла проверка читаемости, четыре сценария лобби упали на обоих коммитах, переподключение прошло при отдельном повторе на `222d1f6`. Регрессии, связанные с `222d1f6`, не подтверждены.
- Следующий шаг — разобрать прежние падения E2E и провести проверку на физическом ТВ и смартфоне. Решение о видимости `LINE_UP` открыто.

### DEBT-01 · шаг 2 завершён — 2026-12-14

**Закрыты DEBT-01, CRIT-02 и CRIT-03** в рамках контракта дуэли. Предыдущий шаг — диагностика и регрессии в `4cd3e16`. Режим `LINE_UP` остаётся скрытым.

- [DuelScreen](../src/components/duel/DuelScreen.tsx) получает обязательный `GameState` из [App](../src/App.tsx). Поле сохраняет порядок раздачи. Секреты, очередь, история, попытки, штрафы и победитель читаются из корня. Вопрос и обвинение идут через `dispatchAction` как `DUEL_ASK_QUESTION {questionId}` и `DUEL_ACCUSE {targetId}`. Офлайн применяет `gameReducer`, онлайн — сервер. ТВ-доска только отображает матч. Для локальной передачи устройства подключена общая шторка. Итоговое окно одно.
- [Сервер](../src/server/index.ts) передаёт `duelClock` в снимках игрока и ТВ, включая переподключение. [useMultiplayer](../src/utils/useMultiplayer.ts) пересчитывает остаток по времени получения, учитывает паузу и возобновление. Новый ход — 30 с. Онлайн таймаут определяет сервер, ручной пропуск отключён, реванш идёт через запрос. Сетевой экран показывает прошедшее время партии, офлайн сохранены 8 минут и тай-брейк через корень.
- [ТВ-пульт](../src/components/controller/MobileControllerView.tsx) передаёт выбранный ID каталога (CRIT-03 исправлен ранее и проверен повторно). Для обвинения в дуэли требуется явный выбор на поле 5×5, без подстановки соседа. Остальные режимы сохраняют локатор 3×3. Редьюсер отклоняет отсутствующую цель.
- Ход человека запускает существующий `useAiTurn`. Ответ бота виден на том же экране. `useMatchEndHandler` однократно передаёт офлайн-результат в `recordMatchResult` при повторных рендерах. За сетевой итог отвечает сервер.
- Проверки — 106/106 Vitest в 8 профильных файлах, оба конфига TypeScript и `npm run build` прошли. Браузер и физические устройства не проверялись по границам этапа.
- Открыты **ARC-LU-02** (энтропийный выбор вопроса), **ARC-LU-05** (признаки на карточках) и решение владельца о видимости. Следующий шаг — проверить поле и таймер на ТВ и смартфоне перед открытием режима.


### Подготовка TV Party к проверке на устройствах — 2026-12-14

- Пульт «Очной ставки» открывает существующий каталог и отправляет выбранный вопрос. Standalone при автоматическом открытии игры предпочитает LAN-адрес; QR при открытии через localhost получает его из `/health`.
- Проверки: профильные Vitest — 26 тестов в трёх файлах; оба конфига TypeScript прошли. Сборка и браузер не запускались по условию задачи.
- Открытый вопрос владельцу: видимость `LINE_UP` в создании комнаты и выборе игры; изменений видимости нет. В ТВ-лобби список содержит три других режима.
- Следующий шаг: физическая проверка Android TV и смартфонов в одной сети; согласование видимости режима.

### Аудит бота, «Дуэли» и ТВ-рематча — 2026-12-14

- **Бот.** В «Дуэли» исключает собственную личность, учитывает лимит обвинений и передаёт ход при исчерпании вопросов и целей. В «Оцеплении» расчёт опасности, сдвига и ареста использует общую зону 3×3 шефа и патрульных. Добавлены регрессионные тесты, в том числе для пустой колоды.
- **Экраны.** Исправлены перенос вкладок каталога, обрезание строки обвинения, плашек и имён на ТВ. В Playwright при 360×800 и 1280×800 проверены «Дуэль», каталог, обвинение, итоги, форма восстановления и копирование тестового резервного ключа. Авторизация проверена на локальных данных без обращения к Supabase.
- **ТВ-рематч.** В новом матче сохраняется состав из трёх или четырёх игроков. Трофеи, поле, номер раунда и плашки прошлого матча сбрасываются. Для серверного сброса добавлены тесты на оба состава.
- **Проверки.** Полный Vitest — 956/956 в 119 файлах. После уточнения вёрстки ТВ повторно прошли 10 затронутых тестов, оба конфига TypeScript и production-сборка.
- **Playwright.** 8/8 в основном прогоне с локальными Vite и PartyKit. После уточнения вёрстки повторно подтверждены матчи на троих и четверых при 1280×800 и 360×800, в том числе границы конверта и расстояние между текстом штампа и именем персонажа.
- **Текущая задача.** Завершена локально. Открытых вопросов по проверенным сценариям нет.

### Исправление обрезанных плашек — 2026-12-10

- **ТВ-лобби.** На узком экране приглашение с QR и Морзе расположено над настройками партии. Карточки режимов, имена игроков, штампы готовности и кнопка старта помещаются в экран.
- **Пульт и настройки.** Штампы «ВЫ» и «ПАТРУЛЬ» размещены ниже номера карточки. Имена в сетке 3×3 отображаются кеглем от 11 px. Уменьшены вертикальные отступы настроек, чтобы нижняя кнопка «Закрыть» была видна целиком.
- **Проверки.** Playwright при 360×800 и 1280×800 проверил меню, выбор игры, поле 5×5 и руку карт, раскрытие и передачу ролей, ТВ-лобби с запуском матча с пультом, профиль, правила и настройки. «Очная ставка» видна в выборе игры. Vitest 26/26, `npx tsc --noEmit -p tsconfig.app.json` и production-сборка прошли.
- **Текущая задача.** Завершена локально. Открытых вопросов по проверенным плашкам нет.

### Декомпозиция сервера и аудит экранов — 2026-12-10

- **Крупные файлы.** `src/server/index.ts` 3126 → 2728 строк, `MobileControllerView.tsx` 2165 → 1689, `TvBoardView.tsx` 1820 → 1364. В ревизию также вошли `App.tsx` (1563), `gameLogic.ts` (1411), `partyPeer.ts` (1252), `index.css` (1215) и `aiLogic.ts` (1036 строк).
- **Декомпозиция.** `stateMasking.ts` готовит состояние для игрока и ТВ, `actionValidation.ts` проверяет режим, роль, очерёдность и допустимость хода. Из пульта вынесены панель манёвра и итоги матча, с ТВ — клетка поля, иконки и конверт раунда.
- **Браузер.** Playwright проверил меню, выбор игры, раскрытие ролей, поле 5×5, руку улик, победу задержанием, профиль и Академию при 1280×800 и 360×800. ТВ-лобби увидело пульт, манёвр с телефона сдвинул ряд на ТВ и передал ход. Исправлены переносы и обрезка текста, наложение штампа на плашку, положение уведомления, доступ к входу в профиль и переполнение списка действий ТВ. Сокращены подписи меню, манёвра и конверта.
- **Проверки.** База Vitest 948/949, повтор без изменений 949/949. Итоговый Vitest 949/949 в 119 файлах, оба конфига TypeScript и production-сборка прошли. Playwright 8/8 и 3 повторных проверки изменённых экранов. Временная папка со снимками удалена, порты Vite и WebSocket-сервера освобождены.
- **Открытый вопрос.** «Очная ставка» видна в выборе игры, хотя свод правил помечает режим скрытым.
- **Следующий шаг владельца** — `git push origin feature/local-development`.

### Исправление расхождений правил и движка (5 пунктов) — 2026-12-10

- **Движок (`src/utils/gameLogic.ts`, фактический путь вместо `src/game/`):** `killCharacter`/`accuseCharacter`/`exonerateFromHand` чистят `evidenceDeck`; новая личность Оперативника и добор в руку — только живые и неоправданные карты, иначе победа Маньяка; победа Маньяка строго при `killCount >= 4`; «Конспирация» берёт жертву только живую, неоправданную и не из `victimList`; самообвинение запрещено.
- **Редьюсер (`src/utils/gameReducer.ts`):** в `SECRET_SERVICE` чужие действия игнорируются; любое игровое действие, кроме `SHIFT_BOARD`, сбрасывает `lastShift`.
- **Сервер (`src/server/index.ts`):** `isActionAllowedForMode` отклоняет чужие действия в `SECRET_SERVICE`; новая личность шпиона при `CAPTURE_SPY` выбирается случайно (`pickRandomSpyIdentity`).
- **Тесты:** новые `utils/__tests__/engineRulesRegression.test.ts`, `server/__tests__/modeIsolationAndSpyPick.test.ts`; в `maniac.test.ts` обновлён тест исчерпания списка жертв (победа только при 4 убийствах). Vitest `src/utils` + `src/server`, `tsc` (оба конфига) и `npm run build` — без ошибок (`supabaseIdentity.test.js` один раз мигал под нагрузкой, отдельно 9/9).
- **Следующий шаг:** выполнить в PowerShell владельца `git push origin feature/local-development`.

### Аудит мультиплеера и Академии: маскировка ТВ, пауза, дубли действий — 2026-12-10

- **Сервер (`src/server/index.ts`):** `maskStateForTv` скрывает `inspectorTargetId` до конца партии; ручная пауза ТВ вынесена в `pausedByTv` — `SESSION_RESTORED` не возобновляет таймер при ручной паузе; на паузе (`isPaused || pausedByTv`) игровые действия отклоняются (`ACTION_REJECTED: GAME_PAUSED`), системные проходят; повторный `actionId` / `requestId` / `idempotencyKey` игнорируется (последние 50 ID на комнату).
- **Академия (`tutorial/TutorialMenuView.tsx`):** карточки дел на `.neo-dossier-folder` с цветным и перфорированным левым корешком.
- **Тесты:** новый `server/__tests__/tvPauseAndDedup.test.ts` (3 теста); Vitest `src/server` + `tutorialFullFlow` — 24 файла, 228 тестов; `tsc` (оба конфига) и `npm run build` — см. итог коммита.
- **Следующий шаг:** выполнить в PowerShell владельца `git push origin feature/local-development`.
### Волна 3 «Тактильного досье»: финальная зачистка профиля, примитивов, модалок и заставок ТВ/пульта — 2026-12-10

- **Секции Профиля (`profile/AchievementsSection.tsx`, `profile/MatchHistorySection.tsx`, `profile/ModeStatsSection.tsx`, `profile/ProfileStatsGrid.tsx`, `profile/AvatarPickerModal.tsx`, `profile/ProfileIcons.tsx`):**
  - Удалены `emerald-*` (иконка `Activity` переведена на `#2563EB`) и все плоские `bg-zinc-900`; карточки прогресса, достижений, истории матчей, статистики режимов и сводки переведены на `.neo-dossier-folder` (`--law` / `--threat`) и `.neo-dossier-perforation`; в `AvatarPickerModal` добавлены уголки видоискателя `.neo-vf-corner` на выбранный аватар и `min-h-[44px]`.
- **Системные примитивы, тосты и экраны ошибок (`ui/Badge.tsx`, `ui/ThinkingBanner.tsx`, `ui/AchievementToast.tsx`, `TvErrorBoundary.tsx`, `ServerMessageModal.tsx`, `DeviceOrientationOverlay.tsx`):**
  - В `Badge.tsx` вариант `success` переведён с `emerald-*` на сапфировый `#2563EB`, `neutral` — на угольный `#0E1117`; в `ThinkingBanner.tsx` удалены `animate-ping`, `truncate` и декоративный бейдж `[AI_PROCESSING]`, контейнер переведён на `.neo-clearance-tag`; в `AchievementToast.tsx` удалены `text-[10px]` и `truncate`.
  - `TvErrorBoundary.tsx`, `ServerMessageModal.tsx` и `DeviceOrientationOverlay.tsx` переведены на `.neo-modal-dossier` + `.neo-modal-spine`, `.neo-clearance-tag`, `.neo-dossier-folder`, `.neo-dossier-perforation` и `.neo-vf-corner` без `animate-ping` и `bg-zinc-900`.
- **Второстепенные модалки и заставки ТВ/пульта (`GameOverModal.tsx`, `gameOver/RatingDeltaBadge.tsx`, `RulesModal.tsx`, `rules/RuleModeDetail.tsx`, `lobby/SettingsModal.tsx`, `PauseModal.tsx`, `FullscreenCardModal.tsx`, `controller/DetectiveNotebookModal.tsx`, `controller/HostTvRemoteModal.tsx`, `controller/QrCameraScanner.tsx`, `tv/TvHomeView.tsx`, `tv/TvScreensaver.tsx`):**
  - В `RatingDeltaBadge.tsx` положительная дельта переведена с `emerald-*` на `#2563EB`; в `GameOverModal.tsx`, `RulesModal.tsx`, `RuleModeDetail.tsx`, `SettingsModal.tsx`, `PauseModal.tsx`, `FullscreenCardModal.tsx`, `DetectiveNotebookModal.tsx`, `HostTvRemoteModal.tsx`, `QrCameraScanner.tsx`, `TvHomeView.tsx` и `TvScreensaver.tsx` удалены все `animate-pulse`, `animate-ping`, `bg-zinc-900`, `text-[10px]` и `truncate` на именах персонажей; применены `.neo-dossier-folder`, `.neo-modal-dossier`, `.neo-clearance-tag`, `.neo-dossier-perforation` и `.neo-vf-corner` с соблюдением No Filler Micro-Copy.
- **Проверки:** 0 нарушений по запрещённым классам в 24 файлах; Vitest (13/13 файлов, 66/66 тестов, актуализированы ассерты в `GameOverModal.test.tsx` и `ThinkingBanner.test.tsx`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Волна 2 «Тактильного досье»: онлайн-лобби, список столов и режим «Дуэль» — 2026-12-10

- **Онлайн-лобби, витрина режимов и столы (`lobby/ModeDetailView.tsx`, `lobby/ModeShowcase.tsx`, `lobby/NetworkSidebar.tsx`, `lobby/LobbyWaitingModal.tsx`, `lobby/CreateRoomModal.tsx`, `lobby/TvPartyModal.tsx`, `TablesScreen.tsx`, `tables/TablesHeader.tsx`, `tables/RoomItemCard.tsx`, `tables/TablesEmptyState.tsx`):**
  - Удалены все `emerald-*`, `animate-pulse` и `animate-ping` (возобновление активного дела, плашка открытого стола, статус ожидания/копирования ID, баннер сетевой ошибки и пустой экран столов переведены на сапфировый `#2563EB` и рубиновый `#E11D48`).
  - Карточки сводки, боковая панель сети, блоки финансирования, выбора роли ТВ/пульта, столы `RoomItemCard`, карточки вкладки «Друзья» и пустое состояние `TablesEmptyState` переведены на `.neo-dossier-folder`, `.neo-clearance-tag`, `.neo-dossier-perforation` и `.neo-vf-corner`; устранены `bg-zinc-900`, `truncate` на имени хоста/режима и все микрокегли `text-[7px]`–`text-[10px]` (подняты до `≥ 11px`); соблюдено правило No Filler Micro-Copy.
- **Режим «Дуэль» (`duel/DuelScreen.tsx`, `duel/DuelAccuseModal.tsx`, `duel/DuelCandidatesSheet.tsx`, `duel/DuelQuestionCatalogModal.tsx`):**
  - Индикатор хода, счётчик кандидатов, HUD попыток и цепочки обвинений, карточки вопросов, предупреждения и оверлей победы переведены на `.neo-clearance-tag`, `.neo-dossier-folder`, `.neo-modal-dossier`, `.neo-dossier-perforation` и `.neo-vf-corner` (`variant="danger"` в `DuelAccuseModal`).
  - Удалены `emerald-*` (бейдж разоблачения переведён на `#2563EB`), все `bg-zinc-900`, `truncate` на имени обвиняемого и микрокегли `< 11px`.
- **Проверки:** 0 нарушений по запрещённым классам в 14 файлах; Vitest (`TablesScreen.test.tsx`, `LoginModal.test.tsx`, `duelProhibitedActions.test.ts` — 3/3 файла, 19/19 тестов; в `TablesScreen.test.tsx` обновлён селектор хоста после снятия `truncate`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Волна 1 «Тактильного досье»: боевое поле, рука преступника и экраны раскрытия ролей — 2026-12-10

- **Боевое поле и рука преступника (`CharacterCard.tsx`, `GameBoard.tsx`, `ThiefHand.tsx`, `GameScreen.tsx`, `game/GameTopHeader.tsx`, `game/GameStatusBar.tsx`, `game/GameActionDock.tsx`, `board/BoardCellOverlay.tsx`):**
  - Удалены запрещённые `purple-*` (`border-purple-500` при пересечении зон `3×3` заменён на сапфировый `#2563EB` / рубиновый `#E11D48` по контексту активной роли) и все `animate-pulse` / `animate-ping` (иконки цели и радара, центр радара, бейдж непрочитанных записей, индикатор переподключения и цели).
  - `ThiefHand.tsx` переведена на карточки-зацепки `.neo-clue-slip` с перфорированным левым корешком `#XX`, скрепкой, портретом и рубиновыми акцентами `#E11D48` по аналогии с `DetectiveHand.tsx`; карточки оперативных показаний в `GameStatusBar.tsx` и протокол в `GameActionDock.tsx` переведены на `.neo-dossier-folder` с цветовыми корешками; все микрокегли `text-[7px]`–`text-[10px]` подняты до `≥ 11px`.
- **Раскрытие ролей и передача устройства (`RoleRevealModal.tsx`, `roleReveal/ActionTilesGrid.tsx`, `roleReveal/CharacterRevealCard.tsx`, `roleReveal/DetectiveChoiceStep.tsx`, `roleReveal/FullscreenCharacterPreview.tsx`, `roleReveal/WaitingOpponentOverlay.tsx`, `IdentityRevealModal.tsx`, `InspectorChoiceModal.tsx`, `BiometricSlider.tsx`, `ui/BlindfoldCurtain.tsx`):**
  - Модалки раскрытия, ожидания, выбора оперативника и шторка `BlindfoldCurtain` переведены на `.neo-modal-dossier` + `.neo-modal-spine` и `.neo-dossier-perforation`; бейджи фаз — на `.neo-clearance-tag`; портретные карточки, полноэкранный просмотр и иконки передачи — с рамкой видоискателя `.neo-vf-corner`; карточки выбора личности (`DetectiveChoiceStep`, `InspectorChoiceModal`) — на `.neo-clue-slip` с `.neo-clue-stub`; плитки действий и карточки задач — на `.neo-dossier-folder`.
  - Устранены все `animate-pulse`, плоские `bg-zinc-900`, `truncate` на тексте действия `BiometricSlider` и микрокегли `< 11px`; соблюдено правило No Filler Micro-Copy.
- **Проверки:** 0 нарушений по запрещённым классам в 18 файлах; Vitest (10/10 файлов, 70/70 тестов, актуализированы селекторы в `boardRadarAndRoleHighlights.test.tsx` и `RoleModals.test.tsx`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Перевод боевых экранов ТВ-партии (пульт игрока и ТВ-хост) в стиль «Тактильного досье» — 2026-12-10

- **Мобильный пульт игрока (`ControllerConnectView.tsx`, `ControllerLobbyView.tsx`, `ControllerWaitingView.tsx`, `MobileControllerView.tsx`, `ActionButtonsBar.tsx`):**
  - Экран подключения и лобби пульта: карточка позывного, блок кода Морзе, карточки готовности игрока/оппонента и панель настроек переведены на `.neo-dossier-folder` с перфорацией `.neo-dossier-perforation`, видоискателем `.neo-vf-corner` (QR-сканер и слоты аватаров) и штампами `.neo-dossier-stamp`; убраны `animate-pulse` со статусных индикаторов.
  - Блок секретной роли (ход и ожидание): оформлен как `.neo-dossier-folder` (`--threat` / `--law`) с двойной рамкой, портретом персонажа в видоискателе `.neo-vf-corner`, тактическим тумблером скрытия/показа роли (`min-w-[44px] min-h-[44px]`) и перфорированной строкой реального условия победы без декоративного текстового шума.
  - Боевые кнопки, сдвиг рядов и подтверждение хода: унифицированы с левыми цветовыми корешками (`#2563EB` — маневр/проверки/алиби/патруль, `#E11D48` — ликвидация/арест/зачистка/угрозы, `#F59E0B` — кража), touch target `≥ 44px`, кегль `≥ 11px` (устранены `text-[9px]` / `text-[10px]` и `text-emerald-400`); панель маневра и модалка подтверждения переведены на `.neo-modal-dossier` + `.neo-modal-spine` и `.neo-dossier-perforation`.
- **Экран ТВ-хоста в матче (`TvBoardView.tsx`, `TvPauseModal.tsx`, `TvNetworkDisconnectModal.tsx`):**
  - Панели «ДОСТУПНЫЕ ДЕЙСТВИЯ» и «ХРОНИКА РАССЛЕДОВАНИЯ» переведены на `.neo-dossier-folder` с перфорированными разделителями `.neo-dossier-perforation` между записями и цветовыми маркерами событий (`#2563EB` / `#E11D48`), без плоских серых рамок и `animate-pulse`; на конверте «УЛИКА РАУНДА» бейдж `ВСКРЫТО` переведён с `emerald` на сапфировый `#2563EB`; без спойлеров тайных ролей.
  - Оверлеи фаз, отказа, паузы и потери связи (`ThinkingBanner`, `tv-reject-banner`, `TvPauseModal`, `TvNetworkDisconnectModal`) переведены на `.neo-clearance-tag` и `.neo-modal-dossier` с двойной внутренней рамкой, видоискателем `.neo-vf-corner` вокруг QR-кода и без `animate-ping` / `animate-pulse`.
- **Проверки:** `npx vitest run src/components/controller/ src/components/tv/` — 18/18 файлов (103/103 теста), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок; соблюдено правило No Filler Micro-Copy.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Запрет на декоративный текстовый шум и перевод оставшихся экранов в стиль «Тактильного досье» — 2026-12-10

- **Документация стиля (`.agents/rules/ui-neo-noir.md`, `.agent/skills/ui-ux-audit/SKILL.md`):** добавлен обязательный раздел **«Запрет на декоративный текстовый шум (No Filler Micro-Copy)»** — стиль «Тактильного досье» создаётся конструкцией и фактурой (перфорация, двойная рамка, видоискатель, наклонные штампы, цветовые корешки `#2563EB` / `#E11D48`), без выдуманных кодов, субтитров и канцелярских подписей.
- **Общие CSS-примитивы (`src/index.css`):** добавлены централизованные классы `.neo-dossier-folder` (`--law` / `--threat`), `.neo-dossier-folder-spine`, `.neo-dossier-stub`, `.neo-dossier-perforation`, `.neo-dossier-stamp` и `.neo-modal-dossier` / `.neo-modal-spine` на базе токенов `src/styles/neo-noir.css`.
- **Меню режимов (`src/components/lobby/ModeCard.tsx`, `src/components/lobby/ModesList.tsx`, `src/constants/gameMeta.ts`):** карточки режимов оформлены как папки с перфорированным левым корешком (только иконка), двойной рамкой, кеглем `≥ 11px` и акцентами `#2563EB` / `#E11D48` (зелёный `emerald` у `SECRET_SERVICE` заменён на сапфировый `#2563EB`).
- **Лобби мультиплеера (`src/components/tv/TvLobbyView.tsx`, `src/components/controller/ControllerWaitingView.tsx`):** QR-код на ТВ оформлен в рамке видоискателя `.neo-vf-corner` с перфорацией к блоку «КОД МОРЗЕ»; карточки подключившихся игроков переведены на папки с корешком (номер `01`/`02` или корона хоста), портретом и наклонным сапфировым штампом `Готов`; на пульте ожидания `animate-pulse` pill заменён на `.neo-clearance-tag`.
- **Профиль и модалки (`src/components/ProfileScreen.tsx`, `src/components/profile/ProfileStatsGrid.tsx`, `src/components/ui/Modal.tsx`):** шапка профиля оформлена с портретом в видоискателе `.neo-vf-corner`, угловой биркой `УР. X`, наклонным штампом ранга и перфорированной полосой `РЕЙТИНГ / МОНЕТЫ / ВИНРЕЙТ` (убрано дублирование из `ProfileStatsGrid`); `Modal.tsx` получил единый стиль вкладыша дела с верхним корешком (`#2563EB` / `#E11D48` для `variant="danger"`), двойной рамкой и перфорированным футером.
- **Уборка и проверки:** удалён временный `remaining-ui-preview.html`; таргетные тесты Vitest (6/6 файлов, 41/41 тест), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Перенос улучшений «Тактильное досье» в боевые компоненты — 2026-12-09

- **Токены и CSS-примитивы (`src/styles/neo-noir.css`, `src/index.css`):** добавлены централизованные стили карточек-зацепок (`.neo-clue-slip`, `.neo-clue-stub`, `.neo-clue-body`, `.neo-clue-stamp-layer`), тактического ярлыка доступа (`.neo-clearance-tag`, `--law` / `--threat`, `.neo-clearance-spine`, `.neo-clearance-timer`), зоны ленты-штампа финала (`.neo-stamp-band-zone--victory`) и видоискателя `3×3` (`.neo-vf-corner`, `.neo-agent-sticker`).
- **Карты улик в руке (`src/components/DetectiveHand.tsx`):** переведены на карточки-зацепки из папки дела с перфорированным левым корешком `#XX`, металлической скрепкой, двойной чернильной рамкой, кеглем `≥ 11px` без `truncate` и компактной диагональной сапфировой лентой `.neo-stamp-band--alibi` (`АЛИБИ`) при активном/разыгранном алиби.
- **Плашка хода и статуса (`src/components/MatchStatusBanner.tsx`, `src/components/game/GameTopHeader.tsx`, `src/components/tv/TvBoardView.tsx`):** переведены на тактический ярлык доступа с цветовым корешком (`#2563EB` Закон / `#E11D48` Угроза), двойной внутренней рамкой, моноширинным таймером (`tabular-nums`) за пунктирной перфорацией, строго нейтральными иконками стороны (без портрета, `#XX` и имени секретного персонажа) и лаконичными заголовками фазы хода без длинных подсказок.
- **Экран финала (`src/components/tv/TvVictoryScreen.tsx`, `src/components/gameover/GameOverRoleCard.tsx`):** сохранены все тексты, логика, структура и отображение проигравшего/раскрытого персонажа; на портретную карточку добавлена компактная однострочная облегающая лента-штамп `.neo-stamp-band` (`-6deg`, `АРЕСТОВАН` / `РАСКРЫТ` / `УБИТ`) строго выше плашки имени.
- **Локатор `3×3` и маркер `ВЫ` (`src/components/controller/MobileControllerView.tsx`, `src/components/CharacterCard.tsx`):** добавлены L-образные угловые скобки видоискателя (`.neo-vf-corner`) и наклеенная угловая бирка `ВЫ` / `ПАТРУЛЬ` с наклоном `-3deg` без перекрытия имени и ленты-штампа.
- **Уборка и проверки:** удалён временный `dossier-style-ideas.html`; Vitest (`MatchStatusBanner.test.tsx`, `CharacterCardLayers.test.tsx`, `TvVictoryScreen.test.tsx`, `gameModesAndSheets.test.tsx`, `GameOverModal.test.tsx`, `TvBoardView.test.tsx`, `MobileControllerView.test.tsx`) — 7/7 файлов (54/54 теста, +4 новых регрессионных теста); `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Внедрение «Облегающей ленты-штампа» (гибрид А + Б) и удаление метки `ПОДОЗРЕВАЕМЫЙ` — 2026-12-09

- **Токены и CSS-классы (`src/styles/neo-noir.css`, `src/index.css`):** добавлены централизованные переменные и классы `.neo-stamp-band-zone`, `.neo-stamp-band` (`width: 118%`, `-left-[9%] -right-[9%]`, `-rotate-6`, боковой заворот у краёв, диагональная штриховка и двойная внутренняя чернильная рамка), модификаторы `--dead` (`#E11D48` / `#FDA4AF`), `--alibi` (`#2563EB` / `#BFDBFE`), `--large` (с подзаголовком `ПОДТВЕРЖДЕНО`) и `.neo-personal-alibi` (компактный пунктирный сапфировый значок в правом верхнем углу).
- **Карточки и штампы (`src/components/character/CharacterStamps.tsx`, `src/components/CharacterCard.tsx`, `src/components/tv/TvBoardView.tsx`):** все статусные штампы (`УБИТ`, `АЛИБИ`, `АРЕСТОВАН`, `РАСКРЫТ`, `ЖЕРТВА` / `ВЫБЫЛ`) переведены на облегающую ленту-штамп с жёсткой защитой плашки имени (`bottom-[28px]` в сетке `5×5`, `bottom-[46px]` на крупных карточках); при `isDead` портрет персонажа сохраняется в затемнённом обесцвеченном виде (`grayscale contrast-110 brightness-50`).
- **Личная отметка досье без `ПОДОЗРЕВАЕМЫЙ` (`src/components/controller/MobileControllerView.tsx`, `src/components/controller/ControllerWaitingView.tsx`):** убрана промежуточная метка `ПОДОЗРЕВАЕМЫЙ` / `ПОДОЗР.` на карточках локатора `3×3`, в кнопке штампа, модалке подтверждения и списке соседей ожидания — осталось чистое переключение личного `АЛИБИ` (`NEUTRAL ↔ CLEARED`), выводимого пунктирным сапфировым значком в правом верхнем углу; в локаторе `3×3` включён крупный вариант штампа (`stampSize="large"`).
- **Уборка и документация:** удалён временный `stamps-preview.html`, актуализированы `.agent/skills/ui-ux-audit/SKILL.md`, `.agents/rules/ui-neo-noir.md` и `docs/PROJECT_STATUS.md`.
- **Проверки:** Vitest (`CharacterCardLayers.test.tsx`, `CharacterCardMemo.test.tsx`, `unmaskedSpySafeRender.test.tsx`, `TvDossierMechanics.test.tsx`, `MobileControllerView.test.tsx`) — 5/5 файлов (40/40 тестов, включая 2 новых теста на гибрид А + Б), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`.

### Исправление 3 багов поля и UI: патрульные «Оцепления», шлейф ветра сдвига и унификация стрелок — 2026-12-09

- **Баг №1 — Взаимодействие с соседями патрульных в «Оцеплении» (`src/utils/gameLogic.ts`, `src/utils/gameReducer.ts`, `src/types/multiplayer.ts`, `src/server/index.ts`, `src/hooks/useBoardVisuals.ts`, `src/hooks/useGameActions.ts`, `src/components/GameBoard.tsx`, `src/components/TutorialScreen.tsx`, `src/components/controller/MobileControllerView.tsx`):** вынесены единые SSOT-функции `getPoliceReachableNeighborIds` и `isPoliceAccuseTargetInRange` (зона `3×3` вокруг тайного шефа и каждого открытого патрульного, исключая задержание самих патрульных); в `gameReducer.ts` и `multiplayer.ts` добавлен алиас `ARREST` для `ACCUSE`; в `server/index.ts` валидация `ACCUSE`/`ARREST` переведена на `isPoliceAccuseTargetInRange` и дополнена проверкой `isAlive` для `ACCUSE`; на мобильном пульте (`MobileControllerView.tsx`) добавлен переключатель секторов `ШЕФ` / `ПАТРУЛЬ 1` / `ПАТРУЛЬ 2` над сеткой `3×3`, отображение значка патрульного и блокировка `Задержания` по самому патрульному.
- **Баг №2 — Шлейф «ветра» сдвига при подсветке соседей (`src/components/board/ShiftTrailCell.tsx`, `src/components/GameBoard.tsx`, `src/components/tv/TvBoardView.tsx`):** поднят `z-index` слоя `ShiftTrailCell` до `z-[15]` на доске и пульте (выше `z-10` у `CharacterCard` с `neighborHighlightColor` и ниже `BoardCellOverlay` `z-30` / кнопок штампа `z-20`), а также снято скрытие шлейфа на клетках радара (`isRadarCell` / `isRadarTarget` / `inRadarArea`).
- **Баг №3 — Унификация стрелок сдвига рядов и колонок (`src/components/board/BoardShiftControls.tsx`, `src/index.css`):** текстовые Unicode-символы `↑↓←→` заменены на единый SVG-компонент `ShiftArrowGlyph` (`viewBox="0 0 24 24"`, `strokeWidth="2.25"`, поворот `0°/90°/180°/-90°`) с едиными размерами, состояниями hover/active/disabled (`Anti-Undo` 250 мс белая вспышка) и равной шириной/высотой треков в портретной ориентации (`--board-edge-side: 1rem` / `--board-edge-cap: 1rem`).
- **Проверки:** `npx vitest run src/server/__tests__/spatialValidation.test.ts src/components/__tests__/GameBoardControls.test.tsx src/components/controller/__tests__/MobileControllerView.test.tsx src/components/__tests__/tutorialFullFlow.test.tsx` — 4/4 файла (72/72 теста, +6 новых регрессионных тестов); `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца `git push origin feature/local-development`, при необходимости деплой PartyKit (`npx partykit deploy`) и клиента (`npm run deploy`).

### Подготовка к деплою на GitHub Pages + PartyKit Cloud + Supabase — 2026-12-09

- **Разделение production-сборки (GitHub Pages + PartyKit) и автономной локальной сборки (`.env.production`, `.env.standalone`, `.env.example`, `vite.config.ts`, `vitest.config.ts`, `package.json`, `start-game.ps1`, `src/utils/partyPeer.ts`):** в `.env.production` прописаны `VITE_BASE_PATH=/detective-game/` и `VITE_WS_GATEWAY=detective-game-server.ilyushinslava.partykit.dev`; для локального `server-standalone.mjs` выделен `.env.standalone` (`VITE_BASE_PATH=/`, `VITE_WS_GATEWAY=same-origin`) и скрипт `npm run build:standalone` (используется в `start:full` и `start-game.ps1`); `vite.config.ts` переведён на `loadEnv(mode, ...)` для подхвата `VITE_BASE_PATH` из `.env.<mode>`, а `partyPeer.ts` дополнительно страхует `*.github.io` от случайного `same-origin`.
- **Edge-совместимая интеграция PartyKit с облачным Supabase (`src/server/partykitSupabase.ts`, `src/server/index.ts`, `server-standalone.mjs`):** реализованы чистые Web/Edge-адаптеры без `node:*` и `node:sqlite` (`createPartykitSupabaseIdentityVerifier` через `/auth/v1/user` и `createPartykitSupabaseMatchStore` с `room.storage` + RPC `record_trusted_match_result` и чистым SHA-256), автоматически подключаемые в `GameRoomServer` из `room.env` (`SUPABASE_URL`/`VITE_SUPABASE_URL`, `SUPABASE_ANON_KEY`/`VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) при запуске в PartyKit Cloud; `server-profile-store.mjs` (`node:sqlite`) полностью изолирован в `server-standalone.mjs`.
- **Проверки:** `npx vitest run src/server/__tests__/ src/utils/__tests__/partyPeer.test.ts` — 23/23 файла (251/251 тест, включая новый `partykitSupabase.test.ts`); `npx tsc --noEmit` и `npx tsc --noEmit -p tsconfig.app.json` — без ошибок; `npm run build` — без ошибок (`/detective-game/` и хост PartyKit в бандле); dry-run Edge-бандлинг `esbuild` (`platform: neutral`, `es2022`) для `src/server/index.ts`, `lobby.ts`, `matchmaker.ts` — без ошибок.
- **Следующий шаг:** Выполнить в PowerShell владельца деплой PartyKit (`npx partykit env add ...` + `npx partykit deploy`), `git push origin feature/local-development` и публикацию клиента `npm run deploy`.

### Автономный серверный SQLite-архив профилей, наград и матчей (`server-standalone.mjs`) + бесшовная совместимость с Supabase — 2026-12-09

- **Автозагрузка `.env` и совместимость с облачным Supabase (`server-env.mjs`, `server-standalone.mjs`, `.env.example`):** добавлен безопасный загрузчик `.env.local` / `.env` при старте `server-standalone.mjs` (без перезаписи системных переменных и без вывода секретов в консоль) с автоматическим подхватом как `STANDALONE_SUPABASE_*`, так и `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`; обновлён `.env.example` с подробными комментариями на русском языке.
- **Локальное серверное хранилище SQLite и REST API (`server-profile-store.mjs`, `server-standalone.mjs`, `vite.config.ts`, `src/server/index.ts`):** реализована база `.match-data/dossier.sqlite` (таблицы `local_profiles`, `local_sessions`, `local_matches`, `local_match_participants`, `local_reward_ledger`) и эндпоинты `/api/storage-status`, `/api/profile/init`, `GET/PATCH/DELETE /api/profile`, `/api/profile/register`, `/api/profile/login`, `/api/profile/recover`, `/api/profile/economy`, `/api/match-result` (с `scrypt`-хешированием паролей и кодов `NOIR-XXXX-XXXX`, античитом `protect_profile_stats` / `durationSeconds >= 11` / идемпотентностью `(match_id, profile_id)` и автосохранением итогов ТВ/онлайн-матчей из `GameRoomServer`, включая `SECRET_SERVICE` на 3–4 игроков); маршрут `/api/` добавлен в `NetworkOnly` и `navigateFallbackDenylist` PWA.
- **Клиентский адаптер и UI статуса архива (`src/lib/localProfileApi.ts`, `src/contexts/AuthContext.tsx`, `src/hooks/useProfile.ts`, `src/utils/matchRecovery.ts`, `src/utils/partyPeer.ts`, `src/components/ProfileScreen.tsx`, `src/components/profile/AccountSecurityCard.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/MainMenu.tsx`):** подключена синхронизация профиля, монет, рангов, достижений, привязки логина/пароля и восстановления по резервному ключу `NOIR-XXXX-XXXX` через локальный REST API с безопасным fallback на `localStorage`; в `ProfileScreen` и `AccountSecurityCard` добавлен бейдж режима хранения («Локальный серверный архив» / «Облако Supabase») в стиле Neo-Noir («Тактильное досье»), исправлены 2 ранее падавших теста в `ProfileScreen.test.tsx`.
- **Проверки:** Vitest — 10/10 затронутых наборов (117/117 тестов, включая новый `src/server/__tests__/localProfileStore.test.js` и все 14/14 тестов `ProfileScreen.test.tsx`), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Визуальная приёмка на живых устройствах (ПК/ТВ + смартфоны в одной Wi-Fi сети через `START_GAME.bat`) и слияние `feature/local-development` в `main` по согласованию.

### Headless E2E-проверка LAN/Wi-Fi мультиплеера (ТВ + 3 пульта) и исправление багов синхронизации `SECRET_SERVICE` — 2026-12-09

- **Синхронизация выбранного режима из ТВ-лобби (`src/components/tv/TvLobbyView.tsx`, `src/App.tsx`, `src/server/index.ts`):** добавлен колбэк `onSelectMode` в `TvLobbyView`, отправка `CHANGE_SETTINGS` с экрана ТВ в `App.tsx` и разрешение `CHANGE_SETTINGS` для авторизованного `TV_DISPLAY` в `GameRoomServer`. Устранён баг, из-за которого при выборе `ШПИОНЫ` (`SECRET_SERVICE`, 2–4 игрока) сервер оставлял лимит `2` и отклонял 3-й/4-й мобильный пульт с `ROOM_FULL`.
- **Индекс шпиона и очередь хода на мобильном пульте (`src/components/controller/MobileControllerView.tsx`):** в режиме `SECRET_SERVICE` определение `mySpyIndex` переведено на единственный размаскированный сервером слот `spies[idx].secretId` (с fallback на `playerRole === 'KILLER' ? 0 : 1` для локальных/юнит-сценариев). Устранён рассинхрон очереди хода и пропадание локатора `3×3` / штампов досье при игре втроём–вчетвером.
- **Проверки:** headless E2E на реальном `server-standalone.mjs` (`PORT=1997`, ТВ `1280×800` + 3 мобильных пульта `360×800` через LAN IP из `/health`) — все 6 этапов пройдены (QR LAN URL, подключение 3 пультов и `READY`, Hold-to-Peek + штампы досье + сдвиг ряда + синхронизация хода, `page.reload()` TTL-реконнект, финал + реванш `SWAP`, 0 JS/asset ошибок и 13/13 проверок без горизонтального скролла); Vitest (`src/server/__tests__/`, `src/components/controller/__tests__/`, `src/components/tv/__tests__/`) — 38/38 файлов (301/301 тестов), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Визуальная приёмка на живых устройствах (ПК/ТВ + смартфоны в одной Wi-Fi сети) и слияние `feature/local-development` в `main` по согласованию.

### 4-модульная Академия детективов (ДЕЛО №01–ДЕЛО №04), боевой радиус 3×3 и покрытие тестами — 2026-12-09

- **Структура и логика Академии (`tutorialTypes.ts`, `tutorialProgress.ts`, `tutorialBoardSetup.ts`, `tutorialStepsConfig.ts`, `TutorialScreen.tsx`, `GameBoard.tsx`):** обучение переведено на 4 канонических модуля (16 шагов): `ДЕЛО №01` «Поле 5×5 и Манёвр» (циклический сдвиг, `⊘ Anti-Undo`, вход в сектор `3×3`), `ДЕЛО №02` «Улики и штамп АЛИБИ» (рука улик, синий штамп `АЛИБИ`, радар `3×3`, арест), `ДЕЛО №03` «Почерк убийцы» (сдвиг, ликвидация в `3×3`, зачистка, конспирация) и `ДЕЛО №04` «Оцепление и Директива «Ноль»» (кража, быстрая маска, патруль, арест, опрос свидетелей, разоблачение). Подключены боевые проверки радиуса `3×3` через `areAdjacent`, блокировка и подсказка `OUT_OF_RANGE_3X3_HINT` при клике вне радиуса, затемнение недоступных клеток и миграция прогресса со схем 7 и 3 модулей.
- **UI Академии (`TutorialMenuView.tsx`, `TutorialGuidePanel.tsx`, `TutorialActionBar.tsx`):** обновлены счётчик `0/4`–`4/4`, плашка карт руки (`tutorial-hand-strip`), сигналы радара `3×3` и вывод ошибок вне радиуса (`tutorial-error-hint`) в стиле Neo-Noir.
- **Тесты и проверки (`src/components/__tests__/tutorialFullFlow.test.tsx`):** обновлены сценарии под все 4 дела (`ДЕЛО №01`–`ДЕЛО №04`), проверку `⊘ Anti-Undo`, блокировку кликов вне радиуса `3×3` (на доске и в руке), миграцию прогресса (`7 → 4` и `3 → 4`), награду `+500 монет` и отсутствие дублирования джинглов. `tutorialFullFlow.test.tsx` (10/10), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Визуальная приёмка экранов Академии и остальных режимов на `360×800` и `1920×1080`, затем слияние в `main` по согласованию.

### Рефакторинг экранов «Академии» под дизайн-систему Neo-Noir («Тактильное досье») — 2026-12-09

- **Меню Академии (`src/components/tutorial/TutorialMenuView.tsx`):** переведено на единые примитивы `Button`, `Card`, `Badge`, `Icons`, поверхности `.neo-panel` и атмосферу `.neo-controller-atmosphere-law`; карточки модулей оформлены с номером дела (`ДЕЛО №01`–`ДЕЛО №03`), сапфировым штампом `ПРОЙДЕНО` (`.tv-law-stamp`, полностью убраны `emerald-*`) и бейджем `ДОСТУПНО`; устранены микрокегли `< 11px` и `truncate`, кнопки выведены в Thumb Zone с `min-h-[44px]` и Safe Area.
- **Экран урока, планшет инструктора и панель действий (`src/components/TutorialScreen.tsx`, `src/components/tutorial/TutorialGuidePanel.tsx`, `src/components/tutorial/TutorialActionBar.tsx`):** шапка урока получила номер дела, сегментную шкалу прогресса и бейдж `Шаг X из Y`; карточка-планшет инструктора переведена на `Card` + `.neo-panel` + `Badge` без `truncate` и `< 11px`; `GameBoard` в уроке подключён к единой сетке `sharedShiftGrid` (`.match-board-slot`), подсветке зоны соседей `3×3` (`showKillerHints` / `showDetectiveHints`), `showLastShiftTrail` и `uniformedOfficerIds` (патруль); нижняя панель действий и модалка конспирации переведены на `Button` (`law` / `danger` / `secondary`) с `min-h-[44px]` и `env(safe-area-inset-bottom)`.
- **Проверки:** 0 нарушений по запрещённым цветам, `< 11px` и `truncate` в файлах Академии; `tutorialFullFlow.test.tsx` (9/9), `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.app.json` и `npm run build` — без ошибок.
- **Следующий шаг:** Визуальная приёмка экранов Академии и остальных режимов на `360×800` и `1920×1080`, затем слияние в `main` по согласованию.

### Аудит звуковой подсистемы и устранение наложения аудиопотоков (`soundManager`, обучение, ТВ и мультиплеер) — 2026-12-09

- **Ядро звукового движка (`src/utils/audio.ts`):** введён строгий singleton-контроль фоновой музыки (`ambientAudio` + `currentAmbientSrc` + `isAmbientSessionActive` — повторный запуск того же трека не создаёт второй поток, смена трека и `stopAmbient()` гарантированно выполняют `pause()` + `currentTime = 0`, а `toggleAmbient()` не запускает фантомный эмбиент вне активной сессии лобби); выделен эксклюзивный singleton-канал длинных музыкальных джинглов (`win`, `lose`, `gameStart`, `splash`, `POOL_SIZE = 1`, метод `stopJingles()`) с синхронной остановкой как `AudioBufferSourceNode`, так и fallback `HTMLAudioElement`; усилен анти-дубль дебаунс SFX (`85–600 мс` по категориям) и добавлено подавление сетевого эха `suppressNextEcho` для локальных `ONLINE`-действий.
- **Обучение, ТВ, пульт и мультиплеер (`TutorialScreen.tsx`, `TvBoardView.tsx`, `useMultiplayer.ts`, `useGameActions.ts`, `useMatchEndHandler.ts`, `AchievementToast.tsx`, `MobileControllerView.tsx`, `App.tsx`):** устранён двойной запуск `win.mp3` (24-секундный трек) при завершении урока обучения и добавлено гарантированное глушение треков при выходе из обучения, смене урока, старте нового матча, реванше (`SWAP` / `RANDOM` / `SAME`) и возврате в лобби; в `TvBoardView` устранено ложное повторное срабатывание звука сдвига по ссылочному сравнению `lastShift !== prevLastShiftRef.current` на каждом `STATE_SYNC` и дублирование SFX между событием сокета `action` и логом `STATE_SYNC`; в `useMultiplayer` вычисление SFX вынесено из `setGameState`-апдейтера и дедуплицирован сигнал `READY_TO_START`.
- **Покрытие тестами:** добавлены unit-тесты на singleton BGM, singleton-канал джинглов, анти-дубль SFX и подавление эха `STATE_SYNC` в `src/utils/__tests__/audioAndHaptics.test.ts`, а также сценарий повторного запуска обучения в `src/components/__tests__/tutorialFullFlow.test.tsx`.
- **Следующий шаг:** Визуальная и звуковая приёмка владельцем на живых устройствах (ПК/ТВ 1920×1080 + смартфон 360×800 через `START_GAME.bat`) и слияние в `main` по согласованию.

### Финальная ревизия оставшихся UI-экранов и модалок под Neo-Noir («Тактильное досье») — 2026-12-09

- **Вход, подключение и лобби пульта (`ControllerConnectView.tsx`, `ControllerLobbyView.tsx`, `QrCameraScanner.tsx`, `AuthModal.tsx`, `RecoveryKeyView.tsx`):** устранены все микрокегли `< 11px` (подняты до `11px`+), убран `truncate` на позывных, оппоненте, режимах, ролях и кнопке быстрого возврата; `.neo-panel` применён в лобби контроллера, убраны `emerald-*` акценты с экрана резервного ключа (переведены на сапфировый `#2563EB`), все интерактивные кнопки приведены к touch target `≥ 44px`.
- **Правила, настройки, пауза и профиль (`RulesModal.tsx`, `RuleModeDetail.tsx`, `SettingsModal.tsx`, `PauseModal.tsx`, `ProfileScreen.tsx`, `ProfileStatsGrid.tsx`, `ModeStatsSection.tsx`, `AchievementsSection.tsx`, `MatchHistorySection.tsx`, `FeedbackModal.tsx`, `LegalModal.tsx`):** устранены все микрокегли `< 11px` и `truncate` на заголовках, позывном, достижениях и истории матчей; тумблеры настроек и паузы переведены на сапфировый акцент `#2563EB`, `SettingsModal` переведён в `scrollable` для `360×800`, убран `emerald-*` с карточки «Чистая работа».
- **Итоги матча и системные оверлеи (`GameOverModal.tsx`, `GameOverRoleCard.tsx`, `GameOverActions.tsx`, `MobileControllerView.tsx`, `TvNetworkDisconnectModal.tsx`, `TvErrorBoundary.tsx`, `Toast.tsx`, `Modal.tsx`):** устранены микрокегли `< 11px`, бейдж победы и success-тост переведены с `emerald-*` на сапфировый `#2563EB`, добавлена поддержка Safe Area (`env(safe-area-inset-bottom)`) в `Modal` (sheet) и `TvNetworkDisconnectModal`, включён `scrollable` для `GameOverModal` на `360×800`, кнопки доведены до `min-h-[44px]`.
- **Проверки:** 0 нарушений по запрещённым цветам, `< 11px` и `truncate` в 41 проверенном файле; 9 из 10 таргетных наборов Vitest зелёные (в `ProfileScreen.test.tsx` 2 предсуществующих падения из-за отсутствия локального `.env` Supabase); `npx tsc --noEmit` и `npm run build` — без ошибок.
- **Следующий шаг:** Визуальная приёмка владельцем на живых устройствах (ПК/ТВ 1920×1080 + смартфон 360×800 через `START_GAME.bat`) и слияние в `main` по согласованию.

### Автономный Windows-релиз «включил и играешь» (`server-standalone.mjs` + `START_GAME.bat`) и аудит PWA / Service Worker — 2026-12-09

- **PWA, манифест и Service Worker (`vite.config.ts`, `index.html`, `src/components/pwa/PwaUpdateToast.tsx`, `src/App.tsx`):** удалён конфликтующий статический `public/manifest.webmanifest` с захардкоженным `/detective-game/` и устаревшим `#080a0f`; манифест генерируется единым источником в `vite.config.ts` (`buildPwaManifest`) с динамическими `id` / `start_url` / `scope` под `VITE_BASE_PATH="/"` и `VITE_BASE_PATH="/detective-game/"`, угольными цветами `#07080B` и разделёнными `purpose: "any"` / `"maskable"` для иконок; в Workbox включены `cleanupOutdatedCaches: true`, `clientsClaim: true`, исключение `/parties/...`, `/party/...`, `/ws`, `/health`, `/rooms` из `navigateFallbackDenylist` и правило `NetworkOnly`; в `PwaUpdateToast` добавлены мгновенное обновление вне активного матча (`autoUpdateWhenIdle`), проверка при `visibilitychange` и `SKIP_WAITING` на `beforeunload` (F5 без залипания на старом кэше).
- **UX запуска, LAN-подключения и ошибок порта (`server-standalone.mjs`, `src/components/tv/TvLobbyView.tsx`, `src/utils/tvControllerJoinUrl.ts`):** добавлен наглядный консольный баннер с адресом ПК (`http://localhost:1999`), отсортированными локальными Wi-Fi / LAN IPv4-адресами для смартфонов и дружелюбной русской диагностикой при занятом порте (`EADDRINUSE` / `EACCES`); для `index.html`, `sw.js` и `.webmanifest` выставлен `Cache-Control: no-cache, no-store, must-revalidate`; `/health` возвращает список `lanHosts`, благодаря чему ТВ-лобби на `localhost:1999` автоматически формирует QR-код с LAN-адресом для камер смартфонов.
- **Запуск в один клик для Windows (`START_GAME.bat`, `start-game.ps1`):** добавлены корневые скрипты запуска с проверкой Node.js/`node_modules`, определением уже запущенного сервера через `/health`, автоматической пересборкой при отсутствии или устаревании `dist/`, запуском `server-standalone.mjs` и автооткрытием `http://localhost:1999` в браузере по умолчанию.
- **Следующий шаг:** Визуальная приёмка владельцем на живых устройствах (ПК/ТВ + смартфоны в одной Wi-Fi сети через `START_GAME.bat`) и слияние в `main` по согласованию.

### Аудит и оптимизация конфигурации агента Antigravity (защита контекста и экономия лимитов) — 2026-12-09

- **Игнорирование тяжёлых файлов (`.geminiignore`, `.aiignore`, `.gitignore`):** исключены из контекста и индексации ИИ `node_modules/`, `dist/`, `.git/`, `.vite/`, `coverage/`, `playwright-report/`, `test-results/`, `screenshots/`, `package-lock.json` и бинарные медиа/шрифты (`*.webp`, `*.png`, `*.mp3`, `*.wav`, `*.woff2`).
- **Автоматические правила проекта (`AGENTS.md`) и скилл `.agent/skills/ui-ux-audit/SKILL.md`:** добавлен архитектурный и визуальный паспорт («Тактильное досье» `#07080B` / `#0E1117` / `#151922`, порт `1999` / `server-standalone.mjs`, запрет фиолетовых/индиго акцентов и шрифтов `< 11px`, строго синий штамп `АЛИБИ` `#2563EB`), закреплён лимит чтения `≤ 400` строк за раз, фильтрация поиска по `src/`, запрет сетевых CLI-команд (`git push`, `npx supabase`, `npx partykit`) и однократный финальный прогон `tsc` / `build`.
- **Синхронизация `.agents/rules/`:** устранены устаревшие ссылки и расхождения в `ui-neo-noir.md`, `git-workflow.md`, `studio-workflow.md` и `code-quality.md`.
- **Следующий шаг:** Визуальная приёмка владельцем этапов 1 и 2 Neo-Noir на живых экранах (смартфон + ТВ 1920×1080) и подготовка к деплою/слиянию в `main` по согласованию.

### Полное стилистическое обновление Neo-Noir + Механики ТВ-доски (Этап 2: ТВ-лобби, Стол расследования, Экран победы) — 2026-12-08

- **ТВ-лобби (`src/components/tv/TvLobbyView.tsx`):** карточки выбора режимов оформлены с реальными баннерами из `public/assets/modes/` (`maniac-banner.webp`, `thief-banner.webp`, `secret-service-banner.webp`, `lineup-banner.webp`), многослойным тёмным оверлеем для 10-foot читаемости с 2–3 метров и рельефной рамкой активного режима; убраны `truncate` на позывных игроков и лишние `animate-pulse`, выровнены скругления Neo-Noir.
- **Доска расследования и экран победы ТВ (`src/components/tv/TvBoardView.tsx`, `src/components/tv/TvVictoryScreen.tsx`, `src/index.css`):** убраны `truncate` на ролях, именах персонажей, позывных и названиях действий; локальные горизонтальные градиенты и `backdrop-blur-*` заменены на единую рельефную поверхность `.neo-panel` с верхним бликом и тактильными кнопками `.neo-btn-*`; на карточках выбывших игроков добавлен тактильный сургучно-красный штамп `ЖЕРТВА` / `ВЫБЫЛ` (`.tv-wax-stamp`).
- **Механика №2 на ТВ — Вскрываемый конверт «Улика раунда» (`src/components/tv/TvBoardView.tsx`):** в правой панели добавлен тактильный конверт досье (`.dossier-folder`, клапан `.envelope-flap` с сургучной печатью и выезжающий бланк `.evidence-slip`), привязанный к номеру раунда и фазе партии, с открытием по клику и при смене раунда.
- **Механика №3 на ТВ — «Шкала паранойи / Накал в городе» (`src/components/tv/TvBoardView.tsx`):** в верхний статус-бар ТВ добавлен интерактивный индикатор `ШТАТНЫЙ РЕЖИМ` → `ТРЕВОГА` → `ПАРАНОЙЯ` → `ПАНИКА`, автоматически вычисляемый из номера раунда и доли выбывших игроков с возможностью ручного переключения кликом и синхронной сменой акцентного свечения доски расследования.
- **Уборка временного макета:** временный `public/design-preview.html` удалён из `public/` (чтобы не попадал в production-бандл `dist/`) и добавлен в `.gitignore`. (`@fontsource/ibm-plex-mono` в `package.json` не установлен — подключение в `src/index.css` не требуется, стек с фолбэками задан в `neo-noir.css`).
- **Следующий шаг:** Визуальная приёмка владельцем этапов 1 и 2 Neo-Noir на живых экранах (смартфон + ТВ 1920×1080) и подготовка к деплою/слиянию в `main` по согласованию.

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
- **`LINE_UP` скрыт** до решения владельца. `DEBT-01`, `CRIT-02`, `CRIT-03` закрыты 2026-12-14. Открыты `ARC-LU-02` и `ARC-LU-05`.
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
