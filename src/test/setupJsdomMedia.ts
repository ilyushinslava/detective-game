// Стабилизация медиа-API в тестах.
//
// jsdom не реализует HTMLMediaElement.play()/pause(), поэтому каждый вызов
// soundManager.play(...) в jsdom-окружении печатает в stderr шум:
//   "Not implemented: HTMLMediaElement's play() method"
// Эти сообщения не являются падениями тестов, но засоряют вывод и маскируют
// реальные проблемы.
//
// Здесь мы подменяем методы на безопасные заглушки. Файл подключается как
// setupFiles для всех тестов, поэтому он обязан быть безопасным в node-
// окружении: там HTMLMediaElement не определён и мы ничего не делаем.

if (typeof HTMLMediaElement !== "undefined") {
  HTMLMediaElement.prototype.play = function play(): Promise<void> {
    return Promise.resolve();
  };

  HTMLMediaElement.prototype.pause = function pause(): void {
    // Намеренный no-op: в jsdom воспроизведение медиа не реализовано.
  };
}

export {};
