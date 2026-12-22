import { server } from "../../server-standalone.mjs";

// IPC доступен только дочернему процессу теста. Проверяем тот же realm, где разобраны HTTP и WS.
server.once("listening", () => process.send(server.address().port));
process.on("message", (keys) => {
  process.send(keys.filter((key) => Object.hasOwn(Object.prototype, key)));
});
