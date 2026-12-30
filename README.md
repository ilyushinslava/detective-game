# «Под подозрением» (Under Inquiry)

Пошаговая детективная игра со скрытыми ролями для браузера, смартфонов и ТВ. Можно играть на одном устройстве, против ИИ, через интернет или в домашней сети. [Состояние релиза и проверки](docs/PROJECT_STATUS.md).

## Как играть без интернета в одной сети

1. На компьютере с Windows установите Node.js 24 LTS. Пока есть интернет, выполните `npm ci` в корне проекта. Для предварительной сборки запустите `.\START_GAME.bat -CheckOnly`.
2. Соедините компьютер, ТВ и телефоны с одной локальной сетью. Запустите `START_GAME.bat`. Оставьте окно сервера открытым до конца игры.
3. На компьютере откроется браузер. Для отдельного ТВ и телефонов используйте адрес из строки Wi-Fi или Ethernet, например `http://192.168.1.50:1999/`. Адрес `localhost` работает только на самом компьютере.
4. На большом экране создайте комнату TV Party. На телефонах отсканируйте QR-код или откройте тот же адрес и введите код Морзе. Общий экран показывает публичное поле, контроллеры получают личные карты и действия.

Если телефон не подключается, проверьте, что устройства видят друг друга в сети и брандмауэр разрешает Node.js доступ в частной сети. В гостевой сети может действовать изоляция клиентов. Для остановки нажмите Ctrl+C в окне сервера.

| Команда PowerShell | Поведение |
| --- | --- |
| `.\START_GAME.bat` | Проверяет сборку и открывает игру. При повторном запуске использует действующий сервер. |
| `.\START_GAME.bat -Port 21999` | Выбирает другой порт, если стандартный занят сторонней программой. |
| `.\START_GAME.bat -NoBrowser` | Запускает сервер без открытия вкладки. |
| `.\START_GAME.bat -ForceBuild` | Пересобирает клиент перед запуском. Сначала остановите действующий сервер. |
| `npm run start:full` | Собирает и запускает LAN-версию на системах с Node.js без Windows-лаунчера. |

## Игровые режимы

| Режим | Идентификатор | Задача |
| --- | --- | --- |
| Почерк убийцы | `MANIAC_VS_OPERATIVE` | Маньяк выбирает жертв, Оперативник проверяет алиби и ищет Маньяка. |
| Оцепление | `THIEF_HUNT` | Домушник собирает сокровища и меняет личность, полиция сужает круг поиска. |
| Директива «Ноль» | `SECRET_SERVICE` | Агенты собирают компромат и проводят опросы. |
| Очная ставка (Дуэль) | `LINE_UP` | Два игрока задают вопросы, исключают подозреваемых и предъявляют обвинения. Режим доступен в меню. |

Академия включает четыре дела и 16 шагов. В TV Party телевизор или ПК служит общим экраном, а телефоны — личными контроллерами. Для управления на Android TV поддерживается D-Pad.

## Архитектура и подключение

Клиент использует React 18, TypeScript, Vite, Tailwind CSS и Framer Motion. Сервер проверяет права, очередность и номер хода. `maskStateForPlayer` и `maskStateForTv` разделяют личные и публичные данные. После F5 клиент восстанавливает подключение из `sessionStorage.mp_session` и запрашивает состояние у сервера.

| Среда | Сервер и адрес | Особенности |
| --- | --- | --- |
| Фронтенд (Production) | GitHub Pages (`https://ilyushinslava.github.io/detective-game/`, ветка `gh-pages`) | Статический клиент PWA, собирается через `npm run build` (`VITE_BASE_PATH=/detective-game/`). |
| Бэкенд (Render / Standalone) | Render (`https://detective-game-server.onrender.com`, конфиг `render.yaml`) | Node.js, HTTP API профилей и WebSocket через `server-standalone.mjs`. В текущем `.env.production` временно указан `https://detective-game.fly.dev` (переопределяется в `.env.production.local`). |
| Резервный шлюз | Cloudflare Workers (`https://detective-game-server.ilyushinslava.workers.dev`) | PartyServer и Durable Objects (без локального REST API профилей). |
| База и рейтинги (опц.) | Supabase | Доверенная запись результатов матчей, профили и миграции. |
| Домашняя сеть | `START_GAME.bat` → `start-game.ps1` → `server-standalone.mjs` | Порт `1999`, клиент и сервер на одном адресе. Облачные шлюзы не нужны. |

В `.env.production` основной адрес задаёт `VITE_WS_GATEWAY`, список по приоритету — `VITE_WS_GATEWAYS`. Клиент проверяет `/health` доступных шлюзов. Комнаты независимы. При входе по коду выбирайте сервер ведущего, QR и ссылка передают его автоматически. При восстановлении приоритет у сервера комнаты. Резервный шлюз не переносит начатую партию.

Для LAN используется `.env.standalone` с `VITE_WS_GATEWAY=same-origin` и базовым путём `/`. Сборка для GitHub Pages использует `/detective-game/`. Обе записываются в `dist/`. Лаунчер проверяет метку `standalone.txt` и при необходимости собирает LAN-версию заново. Не запускайте другую сборку в эту папку во время игры.

### Хранение данных, авторизация и размещение

Standalone хранит профили и сессии в `.match-data/dossier.sqlite`, а результаты матчей и очередь доставки — в `.match-data/results.sqlite`. Каталог задаётся через `MATCH_DATA_DIR`, отдельные пути — через `PROFILE_DB_PATH` и `MATCH_RESULTS_DB_PATH`. При отсутствии ключей Supabase сервер работает полностью автономно на локальной SQLite; при наличии ключей дополнительно включает облачную доставку результатов. Серверные ключи хранятся вне клиентской сборки. При перезапуске процесса активные игровые комнаты в памяти теряются.

**Авторизация и профили (без сбора Email):**
- Регистрация и привязка аккаунта выполняются атомарно по единому позывному (`3–20` символов: латинские буквы, цифры и `_`, регистронезависимая уникальность) и паролю (`6–128` символов).
- При регистрации сервер генерирует резервный ключ восстановления (`INQR-XXXX-XXXX-XXXX-XXXX`), позволяющий сбросить пароль и перевыпустить сессию.
- Пароли и ключи восстановления хешируются асинхронным `scrypt` с повторной проверкой состояния учётной записи внутри SQLite-транзакции; токены сессии хранятся в БД в виде SHA-256.
- На клиенте `src/utils/storage.ts` синхронизирует кэш с нативным `localStorage`/`sessionStorage`: удалённый в браузере токен сессии не возвращается из памяти.

Для Render см. [инструкцию](docs/DEPLOY_RENDER.md). За reverse proxy (Render, Nginx) задавайте `TRUST_PROXY=1` для корректного определения IP клиента в rate limiter. Для другого домена настройте TLS, `ALLOWED_ORIGINS` и передачу WebSocket Upgrade для `/parties/`. При изменении адресов пересоберите клиент для обновления CSP. Для отдельного API профилей предусмотрен `VITE_LOCAL_API_URL`.

## PWA, Chrome 79 и iPhone

Откройте HTTPS-версию в Safari и дождитесь первой загрузки. После добавления на домашний экран откройте приложение с ярлыка при доступной сети (доступен также быстрый ярлык PWA **«Подключиться к ТВ»** с переходом в `?clientType=CONTROLLER`). Верхняя область вокруг iOS Dynamic Island / safe-area закрыта сплошным фоном `#07080B` поверх экранов и диалогов.

Сборка Vite таргетирует `["es2020", "chrome79", "edge88", "firefox78", "safari14"]` для совместимости со старыми Chromium WebView на ТВ; в `index.html` встроен диагностический оверлей запуска для `?clientType=TV_DISPLAY`. Workbox (`workbox.globPatterns: ["**/*.{js,css,html,ico,png,svg}"]`) заранее кэширует базовый клиент, меню, стартовый экран и лобби ТВ (исключая `og-image.png`, `design-preview.html` и тяжёлые ленивые чанки), а портреты (`.webp`), шрифты (`.woff2`/`.woff`), звуки (`.mp3`/`.ogg`) и ленивые чанки кэшируются по требованию через `runtimeCaching`. API, комнаты, WebSocket и `/health` работают строго в режиме `NetworkOnly`.

При открытии и возврате во вкладку клиент проверяет обновления Service Worker. В стартовом меню до первой партии новая версия применяется автоматически. Во время игры можно отложить обновление. После активации Workbox удаляет устаревшие записи.

По обычному HTTP на LAN-адресе iPhone загружает файлы с компьютера без Service Worker. Интернет для такой игры не нужен. Скорость первого открытия зависит от сети, а сохранность кэша PWA — от свободного места и политики iOS.

## Разработка и проверки

После `npm ci` запустите `npm run dev:all` для Vite и локального Worker. Отдельно доступны `npm run dev`, `npm run dev:worker` и `npm run server:standalone`. Worker и standalone по умолчанию используют один порт 1999.

```bash
npx tsc --noEmit
npx tsc --noEmit -p tsconfig.app.json
npx vitest run
npm run build
```

Актуальные результаты прогона Vitest, Playwright (browser и acceptance 12/12) и проверок сборки фиксируются в [сводке](docs/PROJECT_STATUS.md). Проверка типов Worker запускается отдельно командой `npm run check:worker`.

### Переменные окружения (`.env.example`)

При отсутствии `.env` игра и `server-standalone.mjs` работают автономно на локальной SQLite (`.match-data/dossier.sqlite` и `results.sqlite`). Для облачной конфигурации или кастомизации используются переменные из `.env.example`:

- **Supabase** — клиент использует `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`. Для доставки обязательны `STANDALONE_SUPABASE_URL` и `STANDALONE_SUPABASE_SERVICE_ROLE_KEY` (или `SUPABASE_SERVICE_ROLE_KEY`). Для проверки личности нужен `STANDALONE_SUPABASE_PUBLIC_KEY` либо публичный ключ клиента. Перед запуском примените актуальные миграции из `supabase/migrations/` (включая `20261223_trusted_agent_result.sql`, `20261224_feedback_cascade.sql` и `20261229_secret_service_9p.sql` для 3–9 агентов).
- **Standalone-сервер и SQLite:** `PORT` (по умолчанию `1999`), `STANDALONE_HOST`, `MATCH_DATA_DIR`, `PROFILE_DB_PATH`, `MATCH_RESULTS_DB_PATH`, `ALLOWED_ORIGINS`, `PUBLIC_CLIENT_ORIGIN`, `TRUST_PROXY` (`1` за reverse proxy для rate limiting).
- **Клиент, шлюзы и LAN:** `VITE_BASE_PATH`, `VITE_WS_GATEWAY`, `VITE_WS_GATEWAYS`, `VITE_PARTYKIT_HOST`, `VITE_LOCAL_API_URL`, `VITE_DEV_LAN_HOST`.

### Подготовка Android и Android TV

```bash
npm run android:sync
```

Команда переносит в Android настройки Capacitor и локальную страницу ошибки из `android-shell/`. Соберите APK в Android Studio с JDK 21 или командой `./gradlew assembleDebug` в `android/`. При запуске ТВ открывает GitHub Pages с `?clientType=TV_DISPLAY`. Для обновления игры достаточно опубликовать веб-сборку на Pages. Изменения самой оболочки требуют новой APK.

### Обновления Android TV через GitHub Pages

Один раз установите на ТВ версию с проверкой обновлений (1.0.1, код 1001).
При запуске Android проверяет [version.json](https://ilyushinslava.github.io/detective-game/downloads/version.json).
В главном меню выберите «Обновить». Если Android запросит разрешение на установку
из этого источника, разрешите его для Under Inquiry, вернитесь и снова нажмите
«Обновить». Установку подтверждает пользователь. Флаг `mandatory` меняет заголовок,
возможность отложить сохраняется. Без сети запуск продолжается.

1. Используйте JDK 21, Android SDK 36 и **тот же ключ подписи** для всех выпусков.
   В окружении задайте `JAVA_HOME`, `ANDROID_HOME`, `TV_KEYSTORE` (абсолютный путь
   за пределами репозитория), `TV_KEY_ALIAS`, `TV_STORE_PASSWORD`, `TV_KEY_PASSWORD`.
   APK с другой подписью поверх старого Android не установит, в том числе при смене debug на release.
2. Перед следующим выпуском увеличьте `versionCode` и обновите `versionName` в
   `android/app/build.gradle`. В `public/downloads/version.json` отредактируйте
   `changelog.ru` и `changelog.en` (до 240 символов каждый) и `mandatory`.
3. Из корня выполните `npm run android:publish-pages`. Команда синхронизирует Capacitor,
   собирает подписанный release, переносит APK и версию из метаданных Gradle в
   `public/downloads/` и публикует только эти два файла в корень ветки `gh-pages`
   под каталогом `downloads/`. Нужны права записи в origin и Pages из корня этой ветки.
   Сохраните изменения JSON в Git. Сам APK игнорируется в исходной ветке.
4. Для локальной подготовки без публикации выполните `npm run android:prepare-pages`.
   Обычный `npm run deploy` пропускает downloads и сохраняет старые файлы сайта.

[Скачать APK для Android TV](https://ilyushinslava.github.io/detective-game/downloads/prime-suspect-tv.apk)

### Сквозные тесты Playwright

```bash
npx playwright install chromium
npm run test:e2e
```

Playwright сам запускает Vite на `127.0.0.1:17317/detective-game/` и standalone WebSocket-сервер на `127.0.0.1:17399`. Оба порта должны быть свободны. Игровая комната локальная, Supabase отключён. Браузерный сценарий открывает только локальные ресурсы. По завершении прогона Playwright останавливает серверы.

Сценарий TV Party использует три изолированных контекста Chromium. ТВ работает в 1280×720, мобильный контроллер — в профиле iPhone SE, настольный клиент — в 1280×800. Проверяются сообщения реального игрового сервера и отображение отказов на экранах.

- Для приёмки выполните `npm run build:standalone`, затем `npm run test:e2e:acceptance`. В CI эта пара команд выполняется после браузерных тестов Vite. Playwright запускает `server-standalone.mjs` на `127.0.0.1:28799` с отдельными базами SQLite в `os.tmpdir()` и отключённым Supabase.
- `npm run test:e2e -- --headed` открывает браузер для отладки.
- `npm run test:e2e -- e2e/full-match-simulation.e2e.mjs` проводит дуэль LINE_UP вдвоём и SECRET_SERVICE вчетвером в одной комнате. ТВ 1920×1080 и четыре телефона 390×844 проверяют возврат после F5, победителя и ошибки консоли. Режим дуэли задаётся командой ТВ `CHANGE_SETTINGS`, ходы выполняются кнопками на телефонах.
- Оба прогона используют `e2e/full-match.mjs`. В Vite остаются стандартные имена, вызов через `partyService`, блокировка Service Worker и сверка числа кнопок с размером поля. Приёмка отправляет команду через WebSocket и дополнительно проверяет длинные позывные и поле 5×5.
- `npx playwright show-report` открывает отчёт Vite, `npx playwright show-report playwright-report-acceptance` — отчёт приёмки. При падении GitHub Actions сохраняет отчёты, снимки и трассировку.
- При недоступности загрузки Chromium можно запустить сценарий на установленном Chrome. В PowerShell выполните `$env:E2E_CHROMIUM_CHANNEL = "chrome"`, затем `npm run test:e2e`. CI использует закреплённую версию Chromium.
- Если среда разработки запрещает запросы к `127.0.0.1` (`EACCES`), запусти всю команду Playwright в окружении с доступом к loopback. Диагноз можно проверить коротким HTTP-запросом к серверу из того же процесса.

## Документация

- [Состояние проекта](docs/PROJECT_STATUS.md) и [обязательные инварианты](INVARIANTS.md)
- [Архитектура](docs/ARCHITECTURE.md) и [решения](docs/DECISIONS.md)
- [Правила игры](docs/GAME_RULES.md) и [приватность мультиплеера](.agents/rules/security-multiplayer.md)
- [Правила разработки](AGENTS.md), [проверки](.agents/rules/code-quality.md) и [Neo-Noir](.agents/rules/ui-neo-noir.md)

## Лицензия

Проприетарное ПО — **All Rights Reserved** (© 2026 Slava Ilyushin). Подробные условия см. в файле [LICENSE](LICENSE).
