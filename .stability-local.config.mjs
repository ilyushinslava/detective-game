import config from "./playwright.config.mjs";
export default { ...config, webServer: config.webServer.map(server => ({ ...server, reuseExistingServer: true })) };
