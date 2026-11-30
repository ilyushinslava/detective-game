# AI Worklog — история работ проекта «Под подозрением (Prime Suspect)»

> **Назначение:** восстановленная история разработки для нового AI-агента.
> **Дата сборки:** 2026-11-26.
> **Источники:** Git-история, `WORKLOG.md`, `docs/DECISIONS.md`, `docs/audit/`, архивные отчёты, исходники.
> **Принцип:** запись попадает сюда только при наличии подтверждения (коммит, файл, документ). Если подтверждения нет — это указано явно.

---

## 0. Легенда

- `[GIT]` — подтверждено коммитом/веткой.
- `[DOC]` — подтверждено документом, но не перепроверено в коде.
- `[CODE]` — подтверждено чтением исходников.
- `[НЕ ПОДТВЕРЖДЕНО]` — упоминается, но доказательств нет.

Тесты и сборка при подготовке этого журнала не запускались. Числа тестов в исторических записях — это зафиксированные тогда результаты, а не текущее состояние.

---

## 1. Краткая хронология

| Период        | Этап                                                                                       | Подтверждение                                                                               |
| ------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| До 2026-11-08 | Ранний прототип, режим `SKHVATKA`, первые версии TV Party                                  | `[DOC]` ADR-01, ADR-02                                                                      |
| 2026-11-08    | Обучение, UI-фиксы, безопасность рестарта, старт code-splitting                            | `[GIT]` `65e0a00`, `94b666d`, `37c1628`, `a809450`, `3ee261b`, `8764a95`, `6792f3f`         |
| 2026-11-09–10 | Переименования, TV Party enhancements, baseline v1.0.0                                     | `[GIT]` ветки `feature/rename-*`, `feature/tv-party-enhancements`, `backup/v1.0.0-baseline` |
| 2026-11-18    | Сетевое лобби и серверная проверка Морзе                                                   | `[GIT]` `feature/network-tables-security`                                                   |
| 2026-11-19    | Спринт 1 (безопасность/производительность), ТВ-редизайн, Спринт 3 (UX), Спринт 4 (техдолг) | `[GIT]` `b27cf9b`, `a64c470`, `34b40f1`, `18a8528`                                          |
| 2026-11-20    | Усиление TV Party, Solo AI v2, мобильные фиксы                                             | `[GIT]` `01a31b0`, `e845bff`, `33de3cd`, `c900068`, `7a1ba84`, `ba882f2`, `d4c153b`         |
| 2026-11-21    | Спринт A (сеть), Спринт 3 UX, строгая типизация, очистка ассетов                           | `[GIT]` `04ef21b`, `3de3704`, `e4de5b9`, `2fcd7ba`, `e58226b`                               |
| 2026-11-23    | Спринты B/C/D, Академия v2, CI                                                             | `[GIT]` `c3b0d8c`, `1137998`, `f517450`, `769c6d5`, `14bf02c`                               |
| 2026-11-24    | PWA/iOS, терминология, правила, финальная синхронизация docs, `game-feel-and-polish`       | `[GIT]` `adccc0e`, `eafa8e1`, `cee823b`, `75172f2`, `8e35a52`, `e6cf355`, `ecfd784`         |
| 2026-11-26    | Подготовка AI-handoff документации                                                         | текущая задача                                                                              |
| 2026-11-27    | Спринт 2: серверная проверка 3×3 (SEC-NET-05) и клиентская обработка отказов               | `[GIT]` `94447be`, `b72fa74`, `6a0d143`, `a2ae60a`                                          |

---

## 2. Подробная история

### 2.1. Ранний этап и удаление `SKHVATKA`

`[DOC]` ADR-01 фиксирует полное удаление режима `SKHVATKA` из типов, редьюсеров, UI и тестов. Причина — дублирование `MANIAC_VS_OPERATIVE` и лишние ветвления.

`[DOC]` `docs/ROADMAP.md` описывает пять фаз модернизации:

1. очистка от рудиментов старого ТВ-режима;
2. слияние «Схватки» и «Маньяка»;
3. перевод тестов;
4. новый ТВ-режим;
5. мультиплатформенность.

`[CODE]` В текущем коде `SKHVATKA` отсутствует; активны `MANIAC_VS_OPERATIVE`, `THIEF_HUNT`, `SECRET_SERVICE`, `LINE_UP` (заморожен).

`[DOC]` `TASK-13` (интеграция Capacitor) в `ROADMAP.md` отмечен незавершённым, но `docs/archive/TECHNICAL_DEBT.md` (DEBT-07) и наличие `android/` помечают задачу как `RESOLVED`. Это противоречие документов.

---

### 2.2. TV Party по модели Jackbox

`[DOC]` ADR-02: общий телевизор + смартфоны-пульты. Реализованы `TvBoardView.tsx` и `MobileControllerView.tsx`, раздельное маскирование на сервере.

`[DOC]` ADR-08–ADR-14 описывают серию редизайнов ТВ: «Гибрид А и Б», полные имена, отказ от PIN, Морзе как пароль, «Тихий нео-нуар», удаление накладных номеров и кислотного циана.

`[GIT]` Подтверждающие коммиты: `01a31b0`, `e845bff`, `33de3cd`, `ba882f2`, `6195c38`, `a094a35`.

`[CODE]` PIN-кодов в актуальном коде нет; подключение идёт по QR и Морзе.

---

### 2.3. Спринт 1: безопасность и стабильность ядра

`[GIT]` Коммиты `b27cf9b` и `aceea6d` (ветка `feat/sprint-1-security-stability`, merge `01054b3`).

`[DOC]` Заявлено:

- серверная защита `CAPTURE_SPY` от фейк-победы;
- устранение секундного ре-рендера доски 5×5 через мемоизацию;
- устранение утечки памяти в `partyService` (типизированная шина событий);
- маскирование скрытых полей дуэли и руки грабителя;
- серверный расчёт `matchPot`.

`[CODE]` В текущем коде есть `maskStateForPlayer` / `maskStateForTv`, блокировка `SET_MATCH_POT`, проверки режимов. Наличие мемоизации и отсутствие утечки `[ПРОВЕРИТЬ]` профилированием.

---

### 2.4. Спринт 3: мобильный UX и Neo-Noir

`[GIT]` `312af09`, `34b40f1`, `3de3704`, ветка `feat/sprint-3-ui-ux-polish`.

`[DOC]` Заявлено:

- iOS Safe Area и `100dvh`;
- зачистка `cyan-*`, `accent-neon`, `shadow-neon-*`;
- терминология «Главное меню», «Код комнаты», «Игрок»;
- touch targets ≥ 44 px;
- отказ от цветных эмодзи.

`[CODE]` Классы `cyan-*` и `shadow-neon-*` в актуальном коде не найдены. Эмодзи ещё встречаются в журналах и `DevPanel` — см. противоречие в handoff, раздел 5.

---

### 2.5. Спринт 4: техдолг и строгая типизация

`[GIT]` `18a8528`, `e4de5b9`, `e58226b`, ветка `refactor/sprint-4-tech-debt`.

`[DOC]` Заявлено:

- `noImplicitAny`, `strictNullChecks`;
- замена прямых `localStorage` на `safeLocalStorage`;
- единый модуль портретов `characterImages.ts`;
- удаление мёртвого кода и ассетов;
- CSP.

`[CODE]` `tsconfig` содержит строгие флаги, `storage.ts` используется, портреты централизованы.

---

### 2.6. TV Party hardening и Solo AI v2

`[GIT]` `7a1ba84` — «Solo AI v2 intelligent deduction, positional evaluation and 60-match stress simulation».

`[DOC]` `docs/archive/audit/autonomous-sprint-report.md` описывает усиление сессий, wake lock, быстрый реконнект, аудиобаланс и 10-foot UI.

`[ПРОВЕРИТЬ]` Стресс-симуляция на 60 матчей не воспроизводится текущими скриптами; подтвердить можно только чтением `aiLogic.ts` и тестов.

---

### 2.7. Спринт A: сеть и мультиплеер

`[GIT]` `04ef21b` — «complete Sprint A - online multiplayer hardening and live multi-device E2E validation».

`[DOC]` `docs/archive/audit/sprint-a-online-e2e-report.md` описывает ручную проверку на нескольких устройствах. Playwright в репозитории отсутствует, поэтому это `[НЕ ПОДТВЕРЖДЕНО]` как автоматизированный E2E.

`[CODE]` В `server/index.ts` есть проверки очередности, режимов, прав хоста/ТВ, grace-период.

---

### 2.8. Спринт B: достижения и статистика

`[GIT]` `c3b0d8c`, `91ed01a`.

`[CODE]` Есть `src/data/achievements.ts`, компоненты статистики режимов, канонические названия режимов.

---

### 2.9. Спринт C: обучение, правила, pass-and-play

`[GIT]` `1137998`.

`[DOC]` Заявлено усиление tutorial, справочника правил и приватности pass-and-play.

`[CODE]` Есть `BlindfoldCurtain`, `PassAndPlayModal`, `TutorialScreen`, `RulesModal`.

---

### 2.10. Спринт D: code-splitting, PWA, CI

`[GIT]` `f517450`, `01d564d`, `ce1c263`.

`[DOC]` Заявлено:

- гранулярный `manualChunks`;
- `PwaUpdateToast`;
- метаданные для шаринга;
- GitHub Actions CI.

`[CODE]` `vite.config.ts` содержит `manualChunks` и PWA-конфиг; `.github/workflows/ci.yml` существует.

`[DOC]` В старом `WORKLOG.md` (запись TASK-ARCH-001, коммит `a809450`) зафиксировано снижение стартового чанка с 509.79 kB до 362.15 kB. `[GIT]` коммит существует. `[ПРОВЕРИТЬ]` актуальные размеры: `dist/` мог устареть.

---

### 2.11. Академия v2

`[GIT]` `769c6d5`, `311b550`, `29ce351`, `14bf02c`.

`[DOC]` Заявлено: 3 канонических модуля, zero-jump layout, 2-канальный звук, разгрузка карточек на 375 px.

`[CODE]` В `TutorialScreen` и `audio.ts` есть соответствующие механики.

---

### 2.12. PWA/iOS, терминология, правила

`[GIT]` `adccc0e`, `e42b319`, `eafa8e1`, `4e0b7f7`, `cee823b`, `d117858`.

`[DOC]` Исправления: абсолютный `og:image`, явные `scope`/`start_url`, `100dvh` на экране победы ТВ, возврат баннеров режимов в правилах, удаление sqlite-файлов PartyKit из Git.

`[CODE]` В `vite.config.ts` заданы `scope`/`start_url`; баннеры режимов присутствуют.

---

### 2.13. Финальная синхронизация документации

`[GIT]` `a1216bd`, `761a739`, `75172f2`, `a10a44a`, `c9b84fd`.

`[DOC]` Исторические аудиты перенесены в `docs/archive/audit/`, обновлены `SUMMARY.md`, `PROJECT_OVERVIEW.md`, метрики.

`[CODE]` `docs/audit/SUMMARY.md` существует; ссылки на архивные отчёты присутствуют.

---

### 2.14. Текущая ветка `feature/game-feel-and-polish`

`[GIT]` Ветка создана от `main`, содержит 3 коммита, **не влита** в `main`, удалённой ветки в локальном списке нет.

Коммиты:

1. `8e35a52` — stage 1: быстрые пружинные взаимодействия, мгновенные переходы меню, haptics.
2. `e6cf355` — stage 2: кинематографичная атмосфера, 35mm film grain, liquid ambient, тактильные карточки.
3. `ecfd784` — stage 3: яркие портреты, пружинные карточки доски и элементы сдвига.

`[GIT]` Diff относительно `main`: 9 файлов, +93/−56:
`App.tsx`, `CharacterCard.tsx`, `MainMenu.tsx`, `BoardShiftControls.tsx`, `LobbyBottomNav.tsx`, `ModeCard.tsx`, `Button.tsx`, `LiquidBackground.tsx`, `index.css`.

`[CODE]` Статус: экспериментальная полировка ощущений. В `main` не влита. Решение о слиянии не подтверждено.

---

### 2.15. Спринт 2: целостность матча — SEC-NET-05 и клиентские отказы (2026-11-27)

**Задача 2.3 — серверная проверка соседства 3×3.**

`[GIT]` Коммит `94447be`, merge `--no-ff` `b72fa74`, запушено в `origin/main`.

`[CODE]` В [`src/server/index.ts`](file:///c:/Projects/detective-game/src/server/index.ts#L1140) в `validateActionLogic()` добавлена секция радиуса 3×3 для `KILL_CHARACTER`/`TARGET_KILL`, `ROB_NEIGHBOR`/`ROB`/`STEAL`, `ACCUSE`/`ARREST`, `CAPTURE_SPY`/`INTERROGATE` (с учётом правил режимов и fallback секрета в `SECRET_SERVICE`). `EXONERATE` и `LINE_UP` исключены. Новый код причины `TARGET_NOT_IN_RADIUS`; при «тихом» no-op `gameReducer` отправляется `ACTION_REJECTED` с `ACTION_NOT_APPLIED` ([index.ts:1939-1957](file:///c:/Projects/detective-game/src/server/index.ts#L1939-L1957)).

`[CODE]` Новый сьют [spatialValidation.test.ts](file:///c:/Projects/detective-game/src/server/__tests__/spatialValidation.test.ts) — 16 тестов; обновлён [multiplayerFlow.test.tsx](file:///c:/Projects/detective-game/src/utils/__tests__/multiplayerFlow.test.tsx).

**Задача 2.4 — клиентская обработка отказов.**

`[GIT]` Коммит `6a0d143`, merge `--no-ff` `a2ae60a`, запушено в `origin/main`.

`[CODE]` Изменены:

- [serverEvents.ts](file:///c:/Projects/detective-game/src/utils/serverEvents.ts) — `isActionRejectReason()`;
- [useMultiplayer.ts](file:///c:/Projects/detective-game/src/utils/useMultiplayer.ts) — дедупликация `SYNC_ERROR` + `ACTION_REJECTED`, авто-скрытие отказа через 5 с, отказ больше не перетирается `syncState`, звук `deny` только для десктоп-онлайн;
- [MatchStatusBanner.tsx](file:///c:/Projects/detective-game/src/components/MatchStatusBanner.tsx) — неблокирующая плашка (`rejectMessage` / `onDismissReject`);
- [App.tsx](file:///c:/Projects/detective-game/src/App.tsx) — отказ через плашку, `ServerMessageModal` только для настоящего десинка.

**Проверки.**

`[CODE]` `npx tsc --noEmit` — exit 0; `npx vitest run src/server/` — 7 файлов / 61 тест passed; таргетные сьюты 2.4 — 4 файла / 71 тест и 3 файла / 39 тестов passed.

**Статус SEC-NET-04 (проверка кода).**

`[CODE]` Блокировка `RESTART_DUEL` и `RESOLVE_DUEL_TIE_BREAK` закрыта в коде двумя слоями: ранний фильтр в `onMessage` ([index.ts:1376-1385](file:///c:/Projects/detective-game/src/server/index.ts#L1376-L1385)) и код `PROHIBITED_ACTION` в `validateActionLogic` ([index.ts:1141-1147](file:///c:/Projects/detective-game/src/server/index.ts#L1141-L1147)). Тестами покрыто частично: [authoritativeSync.test.ts:420-442](file:///c:/Projects/detective-game/src/server/__tests__/authoritativeSync.test.ts#L420-L442) проверяет `SET_MATCH_POT` и `RESOLVE_DUEL_TIE_BREAK`, но реальная отправка `RESTART_DUEL` и код `PROHIBITED_ACTION` не покрыты. Остаток зафиксирован в [SUMMARY.md](file:///c:/Projects/detective-game/docs/audit/SUMMARY.md) как `SEC-NET-04-T`.

---

### 2.16. Финальный ран: кластеры 1–9 и фактические числа тестов (2026-11-27, вторая запись за день)

`[GIT]` Все перечисленные изменения уже в `main`; документация обновлена веткой `docs/final-test-counts`.

Сводка кластеров (все влиты в `main`):

1. **SEC-NET-05 / задача 2.3** — серверная проверка радиуса 3×3 + `ACTION_REJECTED`: `b72fa74`.
2. **Задача 2.4** — клиентская обработка отказов через неблокирующую плашку: `a2ae60a`.
3. **Синхронизация документации:** `2cea735` → `67ed8c4`.
4. **SEC-NET-06** — защита от гонки реконнекта: `sessionEpoch`, stale-close guard, `SESSION_SUPERSEDED` / `SESSION_CONFLICT`, защита границ таймеров: `bff0d69` → `afed166`.
5. **ТВ-плашка причины отказа:** `84cb630` → `6f155e7`.
6. **TOOL-VITEST** — Vitest 1.6.1 → 2.1.9, снят Windows-дефект регистра диска: `ac72d19` → `fcb9d93`.
7. **SEC-NET-04-T** — тесты дуэльных блокировок: `b6178eb` → `78bb22a`.
8. **Клиентская обработка `SESSION_SUPERSEDED`** без автопереподключения: `034524f` → `da28469`.
9. **Ротация `authToken`** с окном совместимости 60 с: `024e82c` → `3e57ff8`.
10. **Граничные ТВ-тесты плашки отказа:** `de321d7` → `d277ee4`.
11. **Инлайн-причина отказа на мобильном контроллере:** `a41abed` → `b323c63`.
12. **MEM-RES-03 + SEC-NET-07:** `42131a3` → `981327a`.
13. **SEC-ENV-01 (CSP production) + SEC-ENV-02 (CORS-allowlist):** `225dcfb` → `613166d`.

`[CODE]` Кластер `LINE_UP` (`DEBT-01`) пропущен по решению владельца — режим заморожен.

**Фактический прогон `npx vitest run` (актуальные числа на 2026-11-30):**

- Test Files: **115** (115 passed / 0 failed).
- Tests: **810** (810 passed / 0 failed).
- Duration: **42.09 s**.
- Ранее единственное падение [TvRejectEdgeCases.test.tsx](file:///c:/Projects/detective-game/src/components/tv/__tests__/TvRejectEdgeCases.test.tsx) («в) отказ на экране победы») устранено: тест ловил jsdom-шум `Not implemented: HTMLMediaElement's play() method` от `soundManager.play("deny")`. Продовый код не менялся — в `beforeEach` теста добавлен мок `vi.spyOn(soundManager, "play").mockImplementation(() => {})`, поэтому `console.error` теперь фиксирует только реальные ошибки приложения. Итог: полный сьют **810/810 passed**. `npx tsc --noEmit` — exit 0.

`[ПРОВЕРИТЬ]` Реальные устройства не проверялись: ТВ 1280×720 / 1920×1080 и Android TV, мобильный контроллер 375×667 (геометрия инлайн-плашки отказа), CSP и `frame-ancestors`/`X-Frame-Options` на хостинге, `SESSION_SUPERSEDED` и ротация `authToken` в бою. Перечень продублирован в [SUMMARY.md](file:///c:/Projects/detective-game/docs/audit/SUMMARY.md).

---

### 2.17. Техдолг E-1/E-2, актуальное число тестов и известный флейк (2026-11-30)

`[GIT]` Техдолг E-1 (`guestRegistry.generateCallsign` занимал лишний номер позывного): коммит `a4ee5af`, merge `15e42e7`. Техдолг E-2 (jsdom-шум `HTMLMediaElement.play()/pause()`): тесты `37eedce`, документация `35df0e4`, merge `cb53d90`.

`[DOC]` Полный прогон: **115 тест-файлов, 810 тестов — 100% passed** (Vitest 2.1.9). Число 801 тест в [AGENTS.md](file:///c:/Projects/detective-game/AGENTS.md), [SUMMARY.md](file:///c:/Projects/detective-game/docs/audit/SUMMARY.md), [PROJECT_STATUS.md](file:///c:/Projects/detective-game/docs/PROJECT_STATUS.md) и этом журнале устарело: сьют вырос за счёт тестов E-1/E-2 и предыдущих кластеров. Синхронизация выполнена веткой `docs/test-count-805`.

`[ПРОВЕРИТЬ]` Известный флейк: [EmergencyExitAndSessionClear.test.tsx](file:///c:/Projects/detective-game/src/components/controller/__tests__/EmergencyExitAndSessionClear.test.tsx) — в одном полном прогоне не нашёл текст «ВЫ В ЛОББИ»; изолированно и в повторном полном прогоне проходит. Причина не установлена, к правкам E-2 не относится. Зафиксирован в [PROJECT_STATUS.md](file:///c:/Projects/detective-game/docs/PROJECT_STATUS.md) (раздел 2.E).

---

### 2.18. E-4 (ротация `hostToken`), ограничение клиента и число тестов 810 (2026-11-30)

`[GIT]` Техдолг E-4 выполнен: ротация `hostToken` с окном совместимости 60 с. Коммиты `a35d8af` (код) и `37e0a19` (документация), merge в `main` — `5f773ad`. Покрыто сьютом [hostTokenRotation.test.ts](file:///c:/Projects/detective-game/src/server/__tests__/hostTokenRotation.test.ts).

`[ПРОВЕРИТЬ]` Ограничение, выявленное при реализации E-4: клиент [partyPeer.ts](file:///c:/Projects/detective-game/src/utils/partyPeer.ts) сохраняет и отправляет только `authToken`; `hostToken` из пакета `AUTH_TOKEN` он не персистит. Поэтому путь восстановления хоста по `hostToken` — вторичный (на практике хост восстанавливается по `authToken`), клиентский резервный вход по `hostToken` не реализован и требует решения владельца. Серверная ротация `hostToken` при этом корректна и покрыта тестами.

`[DOC]` Полный прогон после E-4: **115 тест-файлов, 810 тестов — 100% passed**. Число 805 тестов / 114 тест-файлов в [AGENTS.md](file:///c:/Projects/detective-game/AGENTS.md), [SUMMARY.md](file:///c:/Projects/detective-game/docs/audit/SUMMARY.md), [PROJECT_STATUS.md](file:///c:/Projects/detective-game/docs/PROJECT_STATUS.md) и этом журнале устарело; синхронизация выполнена веткой `docs/test-count-810`.

---

## 3. Незакоммиченные изменения на 2026-11-26

`[GIT]` Рабочее дерево содержит 2 изменённых файла:

### 3.1. `src/components/character/CharacterStamps.tsx`

`[CODE]` Штампы `УБИТ` / `АРЕСТОВАН` / `АЛИБИ` / `РАСКРЫТ`:

- перенесены с нижнего края (`bottom-[18px]`) в центр карточки (`top-[38%]`);
- получили наклон (`rotate`), увеличенный масштаб входа и `border-dashed`;
- усилены тени и контраст фона (`bg-zinc-950/95`, `bg-rose-950/90`, `bg-blue-950/90`).

`[ПРОВЕРИТЬ]` Визуальная проверка на 375×667 и на ТВ не выполнялась. Возможны пересечения с именем персонажа и бейджем «ВЫ».

### 3.2. `src/components/rules/RuleModeDetail.tsx`

`[CODE]` Удалена строка бейджа режима (`currentMode.badge`) над заголовком. Осталась только `h3`-плашка с названием.

`[ПРОВЕРИТЬ]` Не потерялась ли навигационная подсказка о типе режима. Решение владельца не зафиксировано.

**Оба файла не коммитить и не откатывать без разрешения владельца.**

---

## 4. Инвентаризация веток

`[GIT]` Проверено командой `git branch --no-merged main`: единственная невлитая ветка — `feature/game-feel-and-polish`.

| Ветка                              | Последний коммит | Статус                  |
| ---------------------------------- | ---------------- | ----------------------- |
| `main`                             | 2026-11-24       | основная                |
| `feature/game-feel-and-polish`     | 2026-11-24       | **не влита**, локальная |
| `refactor/sprint-4-tech-debt`      | 2026-11-19       | влита                   |
| `feat/sprint-3-ui-ux-polish`       | 2026-11-19       | влита                   |
| `fix-game-modes-dossier-sheets`    | 2026-11-19       | влита                   |
| `stage-1-match-screen-fix`         | 2026-11-19       | влита                   |
| `feature/neo-noir-screens-desktop` | 2026-11-19       | влита                   |
| `feature/network-tables-security`  | 2026-11-18       | влита                   |
| `backup/v1.0.0-baseline`           | 2026-11-10       | резервная               |
| `feature/rename-maneuver`          | 2026-11-09       | влита                   |
| `feature/rename-modes-and-actions` | 2026-11-09       | влита                   |
| `feature/tv-party-enhancements`    | 2026-11-08       | влита                   |

`[НЕ ПОДТВЕРЖДЕНО]` Наличие или отсутствие этих веток на `origin`: локально видны только `origin/main`, `origin/gh-pages` и несколько старых feature-веток. Для точной сверки нужен `git ls-remote`, который не выполнялся.

---

## 5. История оптимизаций

`[GIT]`/`[DOC]` Подтверждённые оптимизационные работы:

1. **Code splitting через `React.lazy`** — `a809450` (по `WORKLOG.md`), позже `01d564d`, `ce1c263`, `f517450`.
2. **Гранулярные `manualChunks`** — `vite.config.ts`, коммиты `01d564d`, `f517450`.
3. **Удаление мёртвых ассетов** — `2fcd7ba` (~200 KB).
4. **Мемоизация доски и изоляция таймера** — `b27cf9b` (заявлено в аудите).
5. **Исправление утечки шины событий** — `b27cf9b` (заявлено).
6. **Оптимизация изображений** — скрипт `scripts/optimize-images.mjs`, команда `npm run optimize:assets`.
7. **Строгая типизация** — `e4de5b9`.

`[ПРОВЕРИТЬ]` Числовые результаты (размеры чанков, FPS, потребление памяти) взяты из исторических документов. Повторных замеров в рамках этой задачи не было.

---

## 6. Что осталось незавершённым

| Тема                                  | Статус                            | Причина                                           |
| ------------------------------------- | --------------------------------- | ------------------------------------------------- |
| `LINE_UP`                             | Заморожен                         | Архитектурные дефекты, решение владельца отложить |
| `TASK-13` / Android                   | Документы противоречат друг другу | `ROADMAP` — открыто, `TECHNICAL_DEBT` — закрыто   |
| `feature/game-feel-and-polish`        | Не влита                          | Нет подтверждённого решения о слиянии             |
| Незакоммиченные штампы и бейдж правил | Не завершено                      | Требуется визуальная проверка и решение владельца |
| E2E/Playwright                        | Отсутствует                       | Зависимость не добавлялась                        |
| Версия `0.9.0` vs `v2.0.0`            | Не синхронизировано               | Требуется решение владельца                       |
| Таймер 30 с vs 60 с                   | Не синхронизировано               | Требуется решение владельца                       |
| Лимит `SECRET_SERVICE` 4 vs 2–9       | Не синхронизировано               | Требуется решение владельца                       |
| Android asset base path               | Не проверено на устройстве        | Нужна сборка APK и запуск                         |
| PWA orientation vs Android landscape  | Не синхронизировано               | Требуется решение владельца                       |

---

## 7. Что не удалось подтвердить

`[НЕ ПОДТВЕРЖДЕНО]`:

1. ~~Фактический результат текущего прогона тестов~~ — **подтверждено 2026-11-30:** 115 тест-файлов, 810 тестов, 100% passed (0 failed) после E-4 и фикса jsdom-шума в ТВ-тесте (см. разделы 2.16–2.18).
2. Успешность текущей production-сборки.
3. Работоспособность APK на реальном Android/Android TV.
4. Реальные замеры производительности после оптимизаций.
5. Существование E2E-тестов Playwright в репозитории.
6. Точный список удалённых/влитых веток на `origin`.
7. Причины, по которым те или иные задачи были отложены, если они не зафиксированы в ADR или отчётах.

---

## 8. Как поддерживать этот журнал

1. Добавляйте запись после каждой значимой задачи: дата, коммит, что сделано, чем проверено.
2. Не переносите сюда неподтверждённые обещания.
3. Если работа отменена — фиксируйте это явно, а не удаляйте запись.
4. Ссылайтесь на коммиты и документы.
5. Не дублируйте `WORKLOG.md`; этот файл — сводная история, а `WORKLOG.md` — детальные записи раннего этапа.
