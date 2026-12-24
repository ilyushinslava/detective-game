// Only fixed event names reach the log. Exceptions can contain URLs, tokens or SQL.
export function logFailure(event) {
  console.error(JSON.stringify({ level: 'error', service: 'standalone', event }));
}

export function closeResources(rooms, matchResults, profileStore) {
  let ok = true;
  function attempt(event, close) {
    try {
      close();
    } catch {
      ok = false;
      logFailure(event);
    }
  }

  for (const entry of rooms.values()) {
    clearTimeout(entry.cleanupTimer);
    attempt('ROOM_DISPOSE_FAILED', () => entry.server.dispose());
  }
  rooms.clear();
  attempt('RESULTS_CLOSE_FAILED', () => matchResults.close());
  attempt('PROFILE_CLOSE_FAILED', () => profileStore.close());
  return ok;
}
