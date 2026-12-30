// Only fixed event names reach the log. Exceptions can contain URLs, tokens or SQL.
export function logFailure(event, { error, roomId, matchId, actionType } = {}) {
  const safe = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
    && !/^local_tok_/i.test(value) ? value : undefined;
  console.error(JSON.stringify({
    level: 'error', service: 'standalone', event, ts: new Date().toISOString(),
    errName: safe(error?.name), errCode: safe(error?.code),
    roomId: safe(roomId)?.replace(/^.+(?=.{2}$)/, "***"), matchId: safe(matchId), actionType: safe(actionType),
  }));
}

export function closeResources(rooms, matchResults, profileStore) {
  let ok = true;
  function attempt(event, close, roomId, matchId) {
    try {
      close();
    } catch (error) {
      ok = false;
      logFailure(event, { error, roomId, matchId });
    }
  }

  for (const [roomId, entry] of rooms) {
    clearTimeout(entry.cleanupTimer);
    attempt('ROOM_DISPOSE_FAILED', () => entry.server.dispose(), roomId, entry.server.matchId);
  }
  rooms.clear();
  attempt('RESULTS_CLOSE_FAILED', () => matchResults.close());
  attempt('PROFILE_CLOSE_FAILED', () => profileStore.close());
  return ok;
}
