// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { safeLocalStorage, storage } from "../storage";

describe("StorageService (IndexedDB + LocalStorage Hybrid)", () => {
  it("возвращает запасное значение для null и несовместимых типов JSON", () => {
    for (const raw of ["null", "false", "{}", "42"]) {
      safeLocalStorage.setItem("items", raw);
      expect(safeLocalStorage.getJSON("items", ["fallback"])).toEqual(["fallback"]);
    }
  });

  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("повторяет открытие после блокировки и обновляет локальную копию при сбое транзакции", async () => {
    const request = { result: { close: vi.fn(), transaction: vi.fn(() => { throw new Error("closed"); }) } };
    const open = vi.fn(() => ({ ...request } as unknown as IDBOpenDBRequest));
    vi.stubGlobal("indexedDB", { open });
    try {
      safeLocalStorage.setJSON("counter", 3);
      const first = storage.updateItem("counter", 0, n => n + 1);
      open.mock.results[0].value.onblocked();
      await expect(first).resolves.toBe(4);
      open.mock.results[0].value.onsuccess();
      expect(request.result.close).toHaveBeenCalledOnce();
      const second = storage.updateItem("counter", 0, n => n + 1);
      open.mock.results[1].value.onsuccess();
      await expect(second).resolves.toBe(5);
      expect(storage.getSyncItem("counter", 0)).toBe(5);
      open.mock.results[1].value.result.onversionchange();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe("Синхронный слой (LocalStorage Fallback)", () => {
    it("не возвращает удалённый в другой вкладке токен из памяти", () => {
      safeLocalStorage.setItem("token", "session");
      localStorage.removeItem("token");
      expect(safeLocalStorage.getItem("token")).toBeNull();
    });

    it("сохраняет новое значение при отказе записи до следующей успешной записи", () => {
      localStorage.setItem("quota", "old");
      vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
      safeLocalStorage.setItem("quota", "new");
      expect(safeLocalStorage.getItem("quota")).toBe("new");
      safeLocalStorage.setItem("quota", "saved");
      localStorage.setItem("quota", "other tab");
      expect(safeLocalStorage.getItem("quota")).toBe("other tab");
    });

    it("getSyncItem возвращает fallbackValue при отсутствии ключа", () => {
      const res = storage.getSyncItem("non_existing_key", { count: 42 });
      expect(res).toEqual({ count: 42 });
    });

    it("getSyncItem парсит валидный JSON из localStorage", () => {
      window.localStorage.setItem("test_sync_key", JSON.stringify({ score: 100 }));
      const res = storage.getSyncItem("test_sync_key", { score: 0 });
      expect(res).toEqual({ score: 100 });
    });

    it("getSyncItem возвращает fallbackValue при поврежденном JSON", () => {
      window.localStorage.setItem("corrupted_key", "{invalid_json:");
      const res = storage.getSyncItem("corrupted_key", "default_val");
      expect(res).toBe("default_val");
    });

    it("setSyncAndPersist сохраняет значение синхронно в localStorage", () => {
      storage.setSyncAndPersist("sync_save_key", { name: "Agent" });
      const raw = window.localStorage.getItem("sync_save_key");
      expect(raw).not.toBeNull();
      expect(JSON.parse(raw!)).toEqual({ name: "Agent" });
    });

    it("setSyncAndPersist безопасно перехватывает сбой localStorage.setItem (например, QuotaExceeded)", () => {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });

      expect(() => {
        storage.setSyncAndPersist("quota_key", { big: "data" });
      }).not.toThrow();
    });
  });

  describe("Асинхронный слой (getItem / setItem / removeItem)", () => {
    it("setItem и getItem корректно работают с fallback на localStorage при отсутствии IDB", async () => {
      await storage.setItem("async_key", { role: "DETECTIVE", coins: 50 });
      const val = await storage.getItem("async_key", null);
      expect(val).toEqual({ role: "DETECTIVE", coins: 50 });
    });

    it("removeItem удаляет значение из хранилища", async () => {
      await storage.setItem("to_delete", "val_123");
      await storage.removeItem("to_delete");
      const val = await storage.getItem("to_delete", "default");
      expect(val).toBe("default");
    });

    it("getItem возвращает fallbackValue если данных нет", async () => {
      const val = await storage.getItem("never_set", 999);
      expect(val).toBe(999);
    });
  });

  describe("Обработка крайних случаев окружения", () => {
    it("getSyncItem не падает, если localStorage выбросит исключение при обращении", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("SecurityError: Access is denied");
      });

      const res = storage.getSyncItem("restricted_key", "safe_fallback");
      expect(res).toBe("safe_fallback");
    });

    it("removeItem безопасно отрабатывает при сбое localStorage.removeItem", async () => {
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
        throw new Error("SecurityError");
      });

      await expect(storage.removeItem("some_key")).resolves.not.toThrow();
    });
  });
});
