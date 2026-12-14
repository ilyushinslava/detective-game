---
name: fast-verify
description: Строгий протокол быстрой проверки после локальных UI-правок.
---

# Fast Verify

1. **Запрет:** не запускать `vitest run` по всей папке `src/components/` при локальных UI-правках.
2. **Запрет на лишние спеки:** запрещено создавать отдельные файлы тестов под багфиксы (`*fix*.test.*`, `*sprint*.test.*`) — новые `it(...)` добавляются только в существующий спек модуля.
3. **Обязательный минимум:**
   - `npx vitest run <только-1-2-затронутых-теста>`
   - `npx tsc --noEmit`
   - `npx tsc --noEmit -p tsconfig.app.json`
   - `npm run build`
   - `git status -sb`
