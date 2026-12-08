---
name: fast-verify
description: Строгий протокол быстрой проверки после локальных UI-правок.
---

# Fast Verify

1. **Запрет:** не запускать `vitest run` по всей папке `src/components/` при локальных UI-правках.
2. **Обязательный минимум:**
   - `npx vitest run <только-1-2-затронутых-теста>`
   - `npx tsc --noEmit`
   - `npx tsc --noEmit -p tsconfig.app.json`
   - `npm run build`
   - `git status -sb`
