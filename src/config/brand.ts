// Used by the web client, Vite and the standalone Node server.
const title = { ru: 'Под подозрением', en: 'Under Inquiry' } as const;
const monogram = { short: 'UI', code: 'INQR' } as const;
const recoveryPrefix = `${monogram.code}-` as const;
const accountDomain = 'underinquiry.local';

export const BRAND = {
  title,
  shortTitle: title,
  monogram,
  recoveryPrefix,
  recoveryKeyPrefix: recoveryPrefix,
  accountDomain,
  internalEmailDomain: accountDomain,
  shareCardFilename: 'under-inquiry-case.png',
} as const;

export const RECOVERY_KEY_EXAMPLE = `${BRAND.recoveryPrefix}XXXX-XXXX-XXXX-XXXX`;
