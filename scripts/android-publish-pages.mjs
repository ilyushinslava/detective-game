import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, statSync, writeFileSync } from "node:fs";

console.warn("Увеличивайте versionCode для каждого выпуска. Используйте тот же keystore и alias.");
for (const name of ["TV_KEYSTORE", "TV_STORE_PASSWORD", "TV_KEY_ALIAS", "TV_KEY_PASSWORD"]) {
  if (!process.env[name]) throw new Error("Не задана переменная " + name);
}

const manifest = "public/downloads/version.json";
const release = JSON.parse(readFileSync(manifest, "utf8"));
if (!release.changelog?.ru?.trim() || !release.changelog?.en?.trim() ||
    release.changelog.ru.length > 240 || release.changelog.en.length > 240 ||
    typeof release.mandatory !== "boolean") {
  throw new Error("Проверьте changelog.ru, changelog.en и mandatory");
}

const stdio = "inherit";
execFileSync(process.execPath, [process.env.npm_execpath, "run", "android:sync"], { stdio });
const windows = process.platform === "win32";
execFileSync(windows ? "cmd.exe" : "./gradlew",
  windows ? ["/d", "/c", "gradlew.bat", ":app:assembleRelease"] : [":app:assembleRelease"],
  { cwd: "android", stdio });

const dir = "android/app/build/outputs/apk/release/";
const metadata = JSON.parse(readFileSync(dir + "output-metadata.json", "utf8"));
const [{ versionCode, versionName, outputFile }] = metadata.elements;
if (outputFile !== "app-release.apk" || !Number.isSafeInteger(versionCode) ||
    !versionName || versionCode < release.versionCode) {
  throw new Error("Проверьте версию и подпись release APK");
}
if (versionCode === release.versionCode) console.warn("Проверьте, что этот versionCode ещё не опубликован!");
if (statSync(dir + outputFile).size >= 100 * 1024 * 1024) throw new Error("APK ≥ 100 MiB");
const apkUrl = "https://ilyushinslava.github.io/detective-game/downloads/prime-suspect-tv.apk";
copyFileSync(dir + outputFile, "public/downloads/prime-suspect-tv.apk");
writeFileSync(manifest, JSON.stringify({ ...release, versionCode, versionName, apkUrl }, null, 2) + "\n");
console.log("Готово: " + versionName + " (" + versionCode + "). Для публикации выполните npm run android:upload-pages");
