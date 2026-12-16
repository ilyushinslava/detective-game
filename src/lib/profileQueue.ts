import { safeLocalStorage } from "../utils/storage";
import { validatePlayerName } from "../utils/nameFilter";

type Patch = { agent_name?: string; avatar_id?: string };
const key = (owner: string) => "crime_city_owned_profile:" + owner + ":pending";
const writes = new Map<string, Promise<void>>();

function valid(value: unknown): value is Patch {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const fields = Object.entries(value);
  return fields.length > 0 && fields.every(([name, v]) =>
    typeof v === "string" && (name === "agent_name"
      ? v.length <= 20 && validatePlayerName(v).isValid && !/[<>'"&\x00-\x1f]/.test(v)
      : name === "avatar_id" && /^[a-zA-Z0-9_-]{1,64}$/.test(v)));
}

export function pendingProfile(owner: string): Patch | undefined {
  const patch = safeLocalStorage.getJSON<unknown>(key(owner), null);
  return valid(patch) ? patch : undefined;
}

export function queueProfile(owner: string, patch: Patch) {
  if (!valid(patch)) return false;
  safeLocalStorage.setJSON(key(owner), { ...pendingProfile(owner), ...patch });
  return true;
}

// One writer per account across mounted hooks. Never acknowledge a newer edit.
export function flushProfile(owner: string, send: (patch: Patch) => Promise<void>) {
  const active = writes.get(owner);
  if (active) return active;
  const task = Promise.resolve().then(async () => {
    for (let patch = pendingProfile(owner); patch; patch = pendingProfile(owner)) {
      await send(patch);
      if (JSON.stringify(pendingProfile(owner)) === JSON.stringify(patch)) {
        safeLocalStorage.removeItem(key(owner));
        break;
      }
    }
  }).finally(() => writes.delete(owner));
  writes.set(owner, task);
  return task;
}
