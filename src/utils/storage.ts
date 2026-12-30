const DB_NAME = "requiem_game_db";
const DB_VERSION = 1;
const STORE_NAME = "key_val";

const MIGRATION_KEYS = [
  "crime_city_profile",
  "crime_city_tutorial",
  "crime_city_haptics",
  "crime_city_completed_modules",
];

class StorageService {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private isMigrated = false;

  private isIdbSupported(): boolean {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return false;
    }
    try {
      return Boolean(window.indexedDB);
    } catch {
      return false;
    }
  }

  private getDB(): Promise<IDBDatabase | null> {
    if (!this.isIdbSupported()) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);

        let blocked = false;
        req.onblocked = () => {
          blocked = true;
          this.dbPromise = null;
          resolve(null);
        };
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };

        req.onsuccess = () => {
          const db = req.result;
          if (blocked) {
            db.close();
            return;
          }
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
            this.isMigrated = false;
          };
          this.migrateFromLocalStorage(db).catch(() => {});
          resolve(db);
        };

        req.onerror = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private async migrateFromLocalStorage(db: IDBDatabase): Promise<void> {
    if (this.isMigrated || typeof window === "undefined") {
      return;
    }
    try {
      if (!window.localStorage) return;
    } catch {
      return;
    }
    this.isMigrated = true;

    try {
      for (const key of MIGRATION_KEYS) {
        const localVal = safeLocalStorage.getItem(key);
        if (localVal !== null) {
          const existing = await this.getIdbItem(db, key);
          if (existing === undefined) {
            try {
              const parsed = JSON.parse(localVal);
              await this.setIdbItem(db, key, parsed);
            } catch {
              await this.setIdbItem(db, key, localVal);
            }
          }
        }
      }
    } catch {}
  }

  private getIdbItem(db: IDBDatabase, key: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  private setIdbItem(db: IDBDatabase, key: string, value: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  private removeIdbItem(db: IDBDatabase, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async updateItem<T>(key: string, fallback: T, update: (previous: T) => T): Promise<T> {
    const db = await this.getDB().catch(() => null);
    let value: T;
    if (db) {
      let updaterFailed = false;
      try {
        value = await new Promise<T>((resolve, reject) => {
          const transaction = db.transaction(STORE_NAME, "readwrite");
          const store = transaction.objectStore(STORE_NAME);
          const request = store.get(key);
          let next: T;
          request.onsuccess = () => {
            try {
              next = update(request.result ?? this.getSyncItem(key, fallback));
            } catch (error) {
              updaterFailed = true;
              reject(error);
              return;
            }
            try {
              store.put(next, key);
            } catch (error) {
              reject(error);
            }
          };
          transaction.oncomplete = () => resolve(next);
          transaction.onerror = transaction.onabort = () => reject(transaction.error);
        });
      } catch (error) {
        // Ошибку самого преобразования нельзя скрывать повторным вызовом.
        if (updaterFailed) throw error;
        value = update(this.getSyncItem(key, fallback));
      }
    } else {
      value = update(this.getSyncItem(key, fallback));
    }
    safeLocalStorage.setJSON(key, value);
    return value;
  }

  async archiveLegacyProfile(): Promise<void> {
    const key = "crime_city_profile";
    const local = safeLocalStorage.getItem(key);
    if (local !== null && safeLocalStorage.getItem(`${key}:archive`) === null) {
      safeLocalStorage.setItem(`${key}:archive`, local);
    }
    const db = await this.getDB();
    if (!db) return;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const archive = store.get(`${key}:archive`);
      archive.onsuccess = () => {
        if (archive.result !== undefined) return;
        const legacy = store.get(key);
        legacy.onsuccess = () => {
          if (legacy.result !== undefined || local !== null) {
            store.put({ indexed: legacy.result, local }, `${key}:archive`);
          }
        };
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  }

  getSyncItem<T>(key: string, fallbackValue: T): T {
    return safeLocalStorage.getJSON(key, fallbackValue);
  }

  setSyncAndPersist<T>(key: string, value: T): void {
    safeLocalStorage.setJSON(key, value);
    this.setItem(key, value).catch(() => {});
  }

  async getItem<T>(key: string, fallbackValue: T): Promise<T> {
    const db = await this.getDB();
    if (db) {
      try {
        const val = await this.getIdbItem(db, key);
        if (val !== undefined && val !== null) {
          return val as T;
        }
      } catch {}
    }
    return this.getSyncItem(key, fallbackValue);
  }

  async setItem<T>(key: string, value: T): Promise<void> {
    const db = await this.getDB();
    if (db) {
      try {
        await this.setIdbItem(db, key, value);
        return;
      } catch {}
    }
    safeLocalStorage.setJSON(key, value);
  }

  async removeItem(key: string): Promise<void> {
    const db = await this.getDB();
    if (db) {
      try {
        await this.removeIdbItem(db, key);
      } catch {}
    }
    safeLocalStorage.removeItem(key);
  }
}

class SafeStorageWrapper {
  private readonly memoryOnly = new Set<string>();
  private mem = new Map<string, string>();
  private type: "localStorage" | "sessionStorage";

  constructor(type: "localStorage" | "sessionStorage") {
    this.type = type;
  }

  private getNative(): Storage | null {
    if (typeof window === "undefined") return null;
    try {
      return window[this.type] || null;
    } catch {
      return null;
    }
  }

  getItem(key: string): string | null {
    if (this.memoryOnly.has(key)) return this.mem.get(key) ?? null;
    const native = this.getNative();
    if (native) {
      try {
        // Удаление в другой вкладке должно отменять и сохранённую копию.
        const val = native.getItem(key);
        if (val === null) this.mem.delete(key);
        return val;
      } catch {}
    }
    return this.mem.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    const native = this.getNative();
    this.mem.set(key, value);
    this.memoryOnly.add(key);
    if (native) {
      try {
        native.setItem(key, value);
        this.memoryOnly.delete(key);
      } catch { /* Сохраняем приоритет новой копии в памяти. */ }
    }
  }

  removeItem(key: string): void {
    const native = this.getNative();
    if (native) {
      try {
        native.removeItem(key);
      } catch {}
    }
    this.mem.delete(key);
    this.memoryOnly.delete(key);
  }

  clear(): void {
    const native = this.getNative();
    if (native) {
      try {
        native.clear();
      } catch {}
    }
    this.mem.clear();
    this.memoryOnly.clear();
  }

  getJSON<T>(key: string, fallback: T): T {
    const raw = this.getItem(key);
    if (raw === null) return fallback;
    try {
      const value = JSON.parse(raw);
      if (value === null || (fallback != null &&
          (typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback)))) return fallback;
      return value as T;
    } catch {
      return fallback;
    }
  }

  setJSON<T>(key: string, value: T): void {
    try {
      this.setItem(key, JSON.stringify(value));
    } catch {}
  }
}

export const safeLocalStorage = new SafeStorageWrapper("localStorage");
export const safeSessionStorage = new SafeStorageWrapper("sessionStorage");

export const storage = new StorageService();
