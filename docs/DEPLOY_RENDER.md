# Сервер на Render Free

1. Опубликуйте ветку с `render.yaml` на GitHub. В [Render Dashboard](https://dashboard.render.com/) выберите **New → Blueprint**, подключите репозиторий и выберите эту ветку. После слияния можно выбрать `main`.
2. Оставьте путь `render.yaml` (имя сервиса `detective-game-server`), проверьте тариф **Free** и подтвердите создание. Дополнительно при необходимости задайте переменную `TRUST_PROXY=1` для корректного определения IP клиента в rate limiter за reverse proxy Render. Ручная настройка порта не нужна. Дождитесь статуса **Live**. Сборка Docker может занять несколько минут.
3. Откройте `https://detective-game-server.onrender.com/health` (или фактический URL вашего сервиса). Ожидаются HTTP 200, `"ok":true` и `"storageMode":"local_sqlite"`. Предупреждение об отсутствии `dist/` допустимо. Клиент размещён на GitHub Pages (`https://ilyushinslava.github.io/detective-game/`).
4. Обновите адреса в `.env.production` (или локально в `.env.production.local`), подставив фактический домен сервиса:

```dotenv
VITE_LOCAL_API_URL=https://detective-game-server.onrender.com
VITE_WS_GATEWAY=https://detective-game-server.onrender.com
VITE_WS_GATEWAYS=https://detective-game-server.onrender.com,https://detective-game-server.ilyushinslava.workers.dev
```

5. После согласования публикации выполните `npm run deploy` для пересборки и публикации GitHub Pages. Проверьте одну комнату на ТВ и телефоне дольше пяти минут.

[Render Free](https://render.com/docs/free) засыпает через 15 минут без входящих HTTP-запросов или сообщений WebSocket. При пробуждении откройте `/health` и дождитесь JSON до запуска игры на обоих устройствах. Холодный старт занимает около минуты, а проверка шлюза ждёт 2,5 секунды. Телефон может успеть выбрать резервный Worker, недоступный на ТВ.

**SQLite временная.** При засыпании, перезапуске или новом деплое Render удаляет локальные профили (`dossier.sqlite`) и результаты (`results.sqlite`). Бесплатный тариф не поддерживает постоянный диск.
