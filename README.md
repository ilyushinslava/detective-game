# «Под подозрением (Prime Suspect)»

> Пошаговая детективная стратегия в стиле Neo-Noir с механикой социальной дедукции, скрытых ролей и динамического поля 5×5.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://react.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.4-38b2ac.svg)](https://tailwindcss.com/)
[PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver)
[![Vitest](https://img.shields.io/badge/Vitest-100%25%20Passing-success.svg)](https://vitest.dev/)

---

## 🎮 Об игре

Действие разворачивается в закрытом ночном мегаполисе. На поле 5×5 перед игроками находятся 25 жителей. Игроки выполняют маневры рядов и столбцов, опрашивают свидетелей и собирают улики в радиусе 3×3, пытаясь вычислить тайную личность соперника.

### Игровые режимы:
1. **«Почерк убийцы» (`MANIAC_VS_OPERATIVE`):** Асимметричная охота за 4 жертвами против детектива с колодой улик.
2. **«Оцепление» (`THIEF_HUNT`):** Домушник ворует 8 сокровищ и меняет маски против шефа полиции и 2 патрульных офицеров.
3. **«Директива «Ноль»» (`SECRET_SERVICE`):** Контрразведка для 2–8 игроков со сбором компромата и перекрёстным опросом на радаре 3×3.
4. **«Очная ставка» (`LINE_UP` / Дуэль) `[ЗАМОРОЖЕН / В РАЗРАБОТКЕ]`:** Режим скрыт из активного меню и турнирной ротации; технический долг ожидает отдельного спринта редизайна.

### Режим TV Party (Салонный формат / Jackbox-модель):
- **Телевизор (Android TV / ПК):** Большой экран с публичным полем 5×5, доступными действиями, живым предпросмотром маневров, D-Pad навигацией по меню паузы и кнопкой «В МЕНЮ» в статус-баре.
- **Смартфоны игроков:** Приватный контроллер с пространственной мини-картой соседей 3×3, 2-этапным маневром линий поля, экраном ожидания («режим радиомолчания»), кнопкой завершения хода и аварийным выходом.
- **Подключение устройств:** Авторизация в `ControllerConnectView` по детерминированному 7-символьному коду Морзе со звуковым телеграфным ключом на оригинальных сэмплах `public/sounds/`, либо прямое сканирование QR-кода встроенной камерой (5-значный PIN полностью удалён).

### Академия детективов (Обучение v2):
- **3 канонических дела (ровно 11 шагов):** логичные сюжетные сценарии по активным режимам (Дело 1 — 5 шагов, Дело 2 — 4 шага, Дело 3 — 2 шага с наградой +500 монет).
- **Zero-Jump вёрстка:** жёсткие 4 слота экрана `h-[100dvh]` (шапка `h-14`, брифинг `h-[84px]`, неподвижная доска `flex-1`, панель действий `h-[64px]`), устранившие любые скачки поля при переключении шагов.
- **Объединённый шаг действия (`CARD_ACTION`):** выбор целевой карты сразу активирует и подсвечивает кнопку действия в нижней панели.

---

## 🛠 Технологический стек

- **Frontend:** React 18, TypeScript (строгий режим `noImplicitAny`, `strictNullChecks`), Tailwind CSS, Framer Motion.
- **Аудиосистема (`soundManager`):** 2-канальный аудиоконтроллер (UI-канал и Action-канал) с 25 оригинальными сэмплами в `public/sounds/`, микро-дебаунсом 70 мс и автоматическим подавлением наложений. Процедурный синтез `createOscillator` полностью исключён.
- **Интернационализация (i18n):** Двуязычный интерфейс (RU / EN) с переключением на лету и типизацией словарей.
- **Архитектура главного меню:** Декомпозиция на `LobbyGrid` (сетка 3 карточек: PVE, PVP, широкий TV Party), `ModeCard` (чистый outline-стиль) и `NetworkSidebar` (Inset Terminal Deck). Нижний бар на 3 вкладки («Главное меню», «Сеть», «Досье») с полной изоляцией мультиплеера.
- **Профиль и достижения:** Модульная система из 18 достижений (`achievements.ts`, `achievementEngine.ts`), всплывающие уведомления `AchievementToast` и вкладка достижений в профиле детектива.
- **PWA и оптимизация бандла:** `vite-plugin-pwa` с уведомлением о новой версии `PwaUpdateToast` (`registerType: "prompt"`), гранулярный код-сплиттинг `manualChunks` (`vendor-react`, `vendor-supabase`, `vendor-ui`, `vendor-network`, `vendor-qr-scanner`, `tv-party`), изоляция `DevPanel` (0 байт в продакшене), прекэш 105 ассетов (~5.0 МБ для полной автономности офлайн).
- **Backend / Мультиплеер:** PartyServer на Cloudflare Workers + Standalone Node.js runner (`ws` + HTTP) на Render.
- **Облачная база данных и профили:** Supabase (PostgreSQL, Row Level Security, RPC `record_match_result` с защитой от спидхака) с оффлайн-фоллбэком. Авторизация по логину/паролю без сбора персональных данных (Email).
- **Хранилище данных:** Безопасный фасад `storage.ts` (`safeLocalStorage`, `safeSessionStorage`, IndexedDB `requiem_game_db`) с защитой от сбоев в приватных вкладках браузера.
- **Нативная интеграция:** Capacitor 8 (`@capacitor/haptics` для тактильного отклика на смартфонах).
- **Тестирование и CI:** Vitest, React Testing Library и Playwright. Проверки запускаются в GitHub Actions.

---

## 🚀 Быстрый старт

### 1. Установка зависимостей

Для локальной разработки используйте Node.js 24, как в CI.
```bash
npm ci
```

### 2. Запуск frontend в режиме разработки
```bash
npm run dev
# Сервер разработки Vite: http://localhost:5173/detective-game/
```

### 3. Запуск backend / WebSocket сервера

- **Локальный Worker:**
  ```bash
  npm run dev:worker
  # Wrangler на 127.0.0.1:1999
  ```
- **Автономный Node.js сервер (Standalone):**
  ```bash
  npm run server:standalone
  # запускает server-standalone.mjs на порту process.env.PORT || 1999
  ```
  Используйте Node.js 24. SQLite хранит результаты и очередь в `.match-data/results.sqlite`.
  Задайте `MATCH_RESULTS_DB_PATH` на постоянном диске, чтобы новый процесс открыл ту же базу.
  Каждое место получает приватный пакет `MATCH_RECOVERY` до завершения матча.
  Результат доступен по `GET /parties/main/match-result?matchId=…&seatNo=…` с персональным
  ключом в `Authorization: Bearer …`. Очередь ожидает будущей привязки профилей.
- **Облачный сервер** использует Worker и SQLite Durable Objects из `wrangler.jsonc`. Состояние столов и реестр Морзе живут в памяти одного Main. Хранилище результатов использует существующий адаптер Supabase. Перезапуск может прервать партии.
  Для проверки без публикации выполните `npm run check:worker` и `npx wrangler deploy --dry-run`.
  Для публикации после согласования предусмотрен `npm run deploy:worker`. Задайте домен Worker в `.env.production.local` через `VITE_WS_GATEWAY=game.example.com` и пересоберите клиент. Если фронтенд размещён на другом домене, добавьте его Origin в `ALLOWED_ORIGINS` Worker. Для отдельного REST API профилей укажите `VITE_LOCAL_API_URL`.
- **Переезд на другой домен или VPS**. Для отдельного шлюза задайте `VITE_WS_GATEWAY=game.example.ru` без схемы и пути и пересоберите клиент через `npm run build`. Vite включит HTTPS и WSS этого домена в CSP. На хостинге настройте домен и TLS. Для standalone запустите один процесс `node server-standalone.mjs` с портом `PORT` платформы, `STANDALONE_HOST=0.0.0.0` и `ALLOWED_ORIGINS=https://ilyushinslava.github.io` (или укажите Origin своего фронтенда). Прокси должен сохранять Host, путь, параметры и Upgrade WebSocket для `/parties/`. Для профилей на отдельном сервере задайте `VITE_LOCAL_API_URL=https://game.example.ru` перед сборкой и проксируйте `/api/`. Файлы SQLite храните на постоянном диске.
- **LAN или единый домен**. Выполните `npm run build:standalone` и `npm run server:standalone`. Откройте на устройствах адрес сервера, например `http://192.168.1.50:1999/`. Сборка использует `same-origin`. Страница GitHub Pages не ищет серверы в домашней сети.
- **Одновременный запуск frontend и backend одной командой:**
  ```bash
  npm run dev:all
  ```

### 4. Проверки и быстрая верификация

Во время разработки используйте правила быстрой верификации без лишних циклов ожидания:
```bash
# Таргетная проверка типов и затронутых тестов
npx tsc --noEmit && npx vitest run --changed

# Запуск конкретного тестового сьюта
npx vitest run src/components/__tests__/tutorialFullFlow.test.tsx

# Полный сьют тестов (финальный локальный прогон)
npx vitest run
```

### 5. Сборка для production
```bash
npm run build
# Компилирует TypeScript и выполняет оптимизированную сборку Vite в папку dist/
```

### Подготовка Android и Android TV

```bash
npm run android:sync
```

Команда собирает веб-часть для Capacitor в `dist-android/` и переносит её в нативный проект. После этого APK можно собрать в Android Studio с JDK 21 в настройках Gradle. Для сайта используйте `npm run build`, который создаёт сборку GitHub Pages в `dist/`.

### Сквозные тесты Playwright

```bash
npx playwright install chromium
npm run test:e2e
```

Playwright сам запускает Vite на `127.0.0.1:17317/detective-game/` и standalone WebSocket-сервер на `127.0.0.1:17399`. Оба порта должны быть свободны. Игровая комната локальная, Supabase отключён. Браузерный сценарий открывает только локальные ресурсы. По завершении прогона Playwright останавливает серверы.

Сценарий TV Party использует три изолированных контекста Chromium. ТВ работает в 1280×720, мобильный контроллер — в профиле iPhone SE, настольный клиент — в 1280×800. Проверяются сообщения реального игрового сервера и отображение отказов на экранах.

- `npm run test:e2e -- --headed` открывает браузер для отладки.
- `npm run test:e2e -- e2e/full-match-simulation.e2e.mjs` проводит дуэль LINE_UP вдвоём и SECRET_SERVICE вчетвером в одной комнате. ТВ 1920×1080 и четыре телефона 390×844 проверяют возврат после F5, победителя и ошибки консоли. Режим дуэли задаётся командой ТВ `CHANGE_SETTINGS`, ходы выполняются кнопками на телефонах.
- `npx playwright show-report` открывает отчёт. При падении сохраняются снимки и трассировка. GitHub Actions прикладывает их к неуспешному прогону.
- При недоступности загрузки Chromium можно запустить сценарий на установленном Chrome. В PowerShell выполните `$env:E2E_CHROMIUM_CHANNEL = "chrome"`, затем `npm run test:e2e`. CI использует закреплённую версию Chromium.
- Если среда разработки запрещает запросы к `127.0.0.1` (`EACCES`), запусти всю команду Playwright в окружении с доступом к loopback. Диагноз можно проверить коротким HTTP-запросом к серверу из того же процесса.

### 6. Оптимизация медиа-ресурсов
```bash
npm run optimize:assets
# Сжимает портреты персонажей и фоновые изображения для уменьшения прекэша PWA
```

---

## 📚 Документация проекта

- **[`AGENTS.md`](AGENTS.md)** — **Главная инструкция для AI-агентов Antigravity** (рабочий процесс, язык общения, запреты эмодзи/циана, правила быстрой верификации).
- **[`.agents/rules/`](.agents/rules/)** — Специализированные правила:
  - [`git-workflow.md`](.agents/rules/git-workflow.md) — регламент работы с ветками Git (запрет прямого push в `main`).
  - [`code-quality.md`](.agents/rules/code-quality.md) — стандарты тестирования и проверок.
  - [`ui-neo-noir.md`](.agents/rules/ui-neo-noir.md) — дизайн-система Neo-Noir и визуальные инварианты.
  - [`security-multiplayer.md`](.agents/rules/security-multiplayer.md) — авторитетный сервер и безопасность.
- **[`docs/`](docs/)** — Техническая база знаний:
  - [`PROJECT_OVERVIEW.md`](docs/PROJECT_OVERVIEW.md) — концепция игры и платформы.
  - [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) — глубокая архитектура клиента и сервера.
  - [`GAME_MODES.md`](docs/GAME_MODES.md) — подробные правила 3 активных режимов, статус `LINE_UP` и спецификация TV Party.
  - [`GAME_RULES.md`](docs/GAME_RULES.md) — канонический свод правил и инвариантов поля 5×5.
  - [`TECHNICAL_DEBT.md`](docs/archive/TECHNICAL_DEBT.md) — исторический реестр технического долга.
  - [`DECISIONS.md`](docs/DECISIONS.md) — журнал архитектурных решений (ADR).
  - [`audit/SUMMARY.md`](docs/audit/SUMMARY.md) — сводка аудита и статус спринтов.

---

## 📌 Текущий статус проекта

- **Ветка:** `main` (Релиз `v2.0.0`)
- **Результаты проверок:** см. [текущий статус проекта](docs/PROJECT_STATUS.md).
- **Безопасность:** Полный комплекс «Стальной Щит» — RLS политики Supabase, RPC античит `record_match_result`, маскирование ролей `maskStateForPlayer` и `maskStateForTv`, защита от Prototype Pollution / XSS, авторитетный `matchPot`.
- **ТВ-режим:** 16:9 геометрия, D-Pad навигация, вырезка 3×3 на смартфонах, 2-этапный маневр поля, подключение только по QR-коду и коду Морзе, аварийный выход.
- **Обучение:** Академия v2 на 11 шагов с Zero-Jump вёрсткой и наградой 500 монет.
