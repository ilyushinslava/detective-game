import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jiti from 'jiti';
import { openDatabase } from './server/profileStore/schema.mjs';
import { createAuthHelpers } from './server/profileStore/authHelpers.mjs';
import { createProfileOps } from './server/profileStore/profileOps.mjs';
import { createMatchStats } from './server/profileStore/matchStats.mjs';
import { createMatchOps } from './server/profileStore/matchOps.mjs';

export { generateServerRecoveryKey } from './server/profileStore/authHelpers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const _load = jiti(__dirname, { interopDefault: true, esmResolve: true });
const achievements = _load('./src/utils/achievementEngine.ts');
const rewards = _load('./src/utils/matchRewards.ts');
const { sanitizePlayerName, validatePlayerName } = _load('./src/utils/nameFilter.ts');

export function openProfileStore(dbPath, matchResults) {
  const { db, stmts, transaction } = openDatabase(dbPath);
  const { rowToUserProfile, applyMatchToProfileRow } = createMatchStats({ stmts, achievements, rewards });
  const store = { stmts, transaction, rowToUserProfile };
  const { issueSession, resolveAuthenticatedRow, sessionOps, identityOps } = createAuthHelpers(store);

  return {
    ...createProfileOps({
      ...store, matchResults, issueSession, resolveAuthenticatedRow, sessionOps,
      createDefaultDetailedStats: achievements.createDefaultDetailedStats,
      sanitizePlayerName, validatePlayerName,
    }),
    ...createMatchOps({ ...store, resolveAuthenticatedRow, applyMatchToProfileRow, rewards }),
    ...identityOps,
    checkStorage: () => db.prepare('SELECT 1 FROM local_profiles LIMIT 1').get(),
    close: () => db.close(),
  };
}
