import { useAuthSafe } from "../../contexts/AuthContext";
import { useTranslation } from "../../i18n/context";

export function ProfileStorageNotice() {
  const { storageMode, isLoading, isAnonymous } = useAuthSafe();
  const { t } = useTranslation();
  if (isLoading || !storageMode) return null;

  return (
    <p role="status" className="text-[11px] font-sans text-zinc-400 leading-snug">
      {storageMode === "local_device" && !isAnonymous
        ? t.auth.errors.networkError
        : t.profile.storageMode[storageMode]}
    </p>
  );
}
