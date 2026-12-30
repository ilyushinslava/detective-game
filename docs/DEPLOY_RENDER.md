# Сервер на Render Free

1. Опубликуйте ветку с `render.yaml` на GitHub. В [Render Dashboard](https://dashboard.render.com/) выберите **New → Blueprint**, подключите репозиторий и выберите эту ветку. После слияния можно выбрать `main`.
2. Оставьте путь `render.yaml`, проверьте **Free** и подтвердите создание. Ключи и ручная настройка порта не нужны. Дождитесь статуса **Live**. Сборка Docker может занять несколько минут.
3. Откройте `https://<name>.onrender.com/health`. Ожидаются HTTP 200, `"ok":true` и `"storageMode":"local_sqlite"`. Предупреждение об отсутствии `dist/` допустимо. Клиент размещён на GitHub Pages.
4. Замените две строки в `.env.production`, подставив фактический домен сервиса вместо `<name>.onrender.com` в обеих строках.

```dotenv
VITE_WS_GATEWAY=https://<name>.onrender.com
VITE_WS_GATEWAYS=https://<name>.onrender.com,https://detective-game-server.ilyushinslava.workers.dev
```

5. После согласования публикации выполните `npm run deploy` для пересборки и публикации GitHub Pages. Проверьте одну комнату на ТВ и телефоне дольше пяти минут.

[Render Free](https://render.com/docs/free) засыпает через 15 минут без входящих HTTP-запросов или сообщений WebSocket. При пробуждении откройте /health и дождитесь JSON до запуска игры на обоих устройствах. Холодный старт занимает около минуты, а проверка шлюза ждёт 2,5 секунды. Телефон может успеть выбрать резервный Worker, недоступный на ТВ.

**SQLite временная.** При засыпании, перезапуске или новом деплое Render удаляет локальные профили и результаты. Бесплатный тариф не поддерживает постоянный диск.
