/**
 * presenceLogic.test.ts
 *
 * Tests the real-time presence logic:
 *  - setOnlineUsers replaces the entire set (presence:snapshot)
 *  - setUserOnline/setUserOffline add/remove from the set
 *  - Multiple socket IDs for same user do not create duplicate online entries
 *  - Disconnection of one socket does not mark user offline if other sockets remain
 */

// Simulate the useChatStore presence logic in isolation (pure functions)
type OnlineSet = Set<string>;

function setOnlineUsers(current: OnlineSet, users: string[]): OnlineSet {
  return new Set(users);
}

function setUserOnline(current: OnlineSet, userId: string): OnlineSet {
  const next = new Set(current);
  next.add(userId);
  return next;
}

function setUserOffline(current: OnlineSet, userId: string): OnlineSet {
  const next = new Set(current);
  next.delete(userId);
  return next;
}

/**
 * Simulates the server-side check performed in socketServer.ts disconnect handler.
 * Returns true if the user should be marked offline (no other active socket).
 */
function shouldMarkOffline(
  allSockets: Array<{ socketId: string; userId: string }>,
  disconnectingSocketId: string,
  userId: string
): boolean {
  const hasOtherConnections = allSockets.some(
    (s) => s.userId === userId && s.socketId !== disconnectingSocketId
  );
  return !hasOtherConnections;
}

describe('Presence snapshot', () => {
  it('setOnlineUsers replaces the entire set atomically', () => {
    let online: OnlineSet = new Set(['user-A', 'user-B']);
    // New snapshot arrives
    online = setOnlineUsers(online, ['user-B', 'user-C']);
    expect(online.has('user-A')).toBe(false); // stale user removed
    expect(online.has('user-B')).toBe(true);
    expect(online.has('user-C')).toBe(true);
    expect(online.size).toBe(2);
  });

  it('setOnlineUsers with empty list clears all online users', () => {
    let online: OnlineSet = new Set(['user-A', 'user-B']);
    online = setOnlineUsers(online, []);
    expect(online.size).toBe(0);
  });
});

describe('user:online and user:offline events', () => {
  it('setUserOnline adds a user to the set', () => {
    let online: OnlineSet = new Set<string>();
    online = setUserOnline(online, 'user-X');
    expect(online.has('user-X')).toBe(true);
  });

  it('setUserOffline removes a user from the set', () => {
    let online: OnlineSet = new Set(['user-X']);
    online = setUserOffline(online, 'user-X');
    expect(online.has('user-X')).toBe(false);
  });

  it('adding same user twice does not duplicate the entry', () => {
    let online: OnlineSet = new Set<string>();
    online = setUserOnline(online, 'user-X');
    online = setUserOnline(online, 'user-X'); // second tab
    // Set deduplicates by definition
    expect([...online].filter((id) => id === 'user-X').length).toBe(1);
  });
});

describe('Multiple tabs / sockets for same user', () => {
  it('disconnecting one tab does NOT mark user offline when another tab is open', () => {
    // User has two sockets open
    const allSockets = [
      { socketId: 'sock-1', userId: 'user-A' },
      { socketId: 'sock-2', userId: 'user-A' }, // second tab
    ];

    const shouldGoOffline = shouldMarkOffline(allSockets, 'sock-1', 'user-A');
    expect(shouldGoOffline).toBe(false);
  });

  it('disconnecting the last socket marks user offline', () => {
    const allSockets = [
      { socketId: 'sock-1', userId: 'user-A' },
    ];

    const shouldGoOffline = shouldMarkOffline(allSockets, 'sock-1', 'user-A');
    expect(shouldGoOffline).toBe(true);
  });

  it('disconnect does not affect other users', () => {
    const allSockets = [
      { socketId: 'sock-1', userId: 'user-A' },
      { socketId: 'sock-2', userId: 'user-B' },
    ];

    // user-A disconnects
    const shouldGoOffline = shouldMarkOffline(allSockets, 'sock-1', 'user-A');
    expect(shouldGoOffline).toBe(true); // user-A has no more sockets

    // user-B is unaffected
    expect(allSockets.some((s) => s.userId === 'user-B' && s.socketId !== 'sock-1')).toBe(true);
  });
});

describe('Online count deduplication', () => {
  it('presence snapshot with duplicate userIds is deduplicated by Set', () => {
    // Server should emit unique IDs, but guard client-side too
    const snapshotFromServer = ['user-A', 'user-A', 'user-B'];
    const online = setOnlineUsers(new Set(), snapshotFromServer);
    expect(online.size).toBe(2); // Set deduplicates
  });
});
