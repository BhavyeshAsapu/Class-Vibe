import { DirectChatMessage } from '../models/DirectChatMessage';
import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { verifyAccessToken } from '../auth/tokenService';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { logger } from '../config/logger';
import { isOriginAllowed } from '../config/env';
import { AccountStatus } from '../types/index';

const ACCESS_TOKEN_COOKIE = 'cv_access_token';

interface AuthenticatedSocket extends Socket {
  userId: string;
  sessionId: string;
}

// Global io instance so REST handlers can emit events
let ioInstance: SocketIOServer | null = null;
const userSocketsMap = new Map<string, Set<string>>();

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function getOnlineUserIds(): Set<string> {
  return new Set(userSocketsMap.keys());
}

/**
 * Forcefully disconnects all active Socket.IO connections for a user
 * (e.g., on admin block/delete or logout-all).
 */
export function disconnectUserSockets(userId: string): void {
  if (!ioInstance || !userId) return;
  ioInstance.in(`user:${userId}`).disconnectSockets(true);
  userSocketsMap.delete(userId);
}

export function createWebSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        logger.warn('[WS] Blocked unauthorized origin', { origin });
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    },
    pingTimeout: 60_000,
    pingInterval: 25_000,
  });

  ioInstance = io;

  // ── Auth middleware ─────────────────────────────────────────────────────────
  io.use(async (socket, next) => {
    try {
      const cookieHeader = socket.handshake.headers.cookie || '';
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${ACCESS_TOKEN_COOKIE}=([^;]+)`));
      const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;
      let cookieToken: string | undefined;
      if (match?.[1]) {
        try {
          cookieToken = decodeURIComponent(match[1]);
        } catch {
          cookieToken = match[1];
        }
      }
      const token = authToken || cookieToken;

      if (!token) return next(new Error('Authentication required'));

      const payload = verifyAccessToken(token);
      if (!payload?.sub || !payload?.sessionId) return next(new Error('Invalid token'));

      const session = await Session.findOne({ sessionId: payload.sessionId, isValid: true });
      if (!session || session.expiresAt < new Date()) return next(new Error('Session expired'));

      const user = await User.findById(payload.sub).select('accountStatus');
      if (!user || user.accountStatus !== AccountStatus.ACTIVE) {
        return next(new Error('Account not active'));
      }

      (socket as AuthenticatedSocket).userId    = payload.sub;
      (socket as AuthenticatedSocket).sessionId = payload.sessionId;
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', async (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const userId = socket.userId;

    logger.debug(`[WS] User ${userId} connected`);

    let sockets = userSocketsMap.get(userId);
    if (!sockets) {
      sockets = new Set();
      userSocketsMap.set(userId, sockets);
    }
    sockets.add(socket.id);

    socket.join(`user:${userId}`);
    // Register listeners before waiting on the presence write.
    void User.findByIdAndUpdate(userId, { isOnline: true, lastSeen: new Date() })
      .exec().catch(() => { /* non-critical */ });

    socket.on('direct:received', async (id: unknown) => {
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return;
      try {
        const msg = await DirectChatMessage.findOneAndUpdate(
          { _id: id, recipientId: userId, deliveredAt: null },
          { $set: { deliveredAt: new Date() } }, { new: true }
        );
        if (msg) socket.to(`user:${msg.senderId}`).emit('direct:delivered', {
          chatId: msg.chatId, messageId: id, deliveredAt: msg.deliveredAt,
        });
      } catch { logger.warn('Unable to record delivery receipt'); }
    });

    // Join / leave class group room (verified membership)
    socket.on('group:join', async (data: { groupId?: unknown }) => {
      if (typeof data?.groupId === 'string' && data.groupId) {
        try {
          const { isGroupMember } = await import('../services/groupService');
          const isMember = await isGroupMember(userId, data.groupId);
          if (isMember) {
            socket.join(`group:${data.groupId}`);
          } else {
            logger.warn(`[WS] Blocked unauthorized group:join attempt`, { userId, groupId: data.groupId });
          }
        } catch {
          /* ignore error */
        }
      }
    });

    socket.on('group:leave', (data: { groupId?: unknown }) => {
      if (typeof data?.groupId === 'string' && data.groupId) {
        socket.leave(`group:${data.groupId}`);
      }
    });

    // Real-time direct chat typing indicator relay (only between existing unblocked 1-on-1 participants)
    socket.on('direct:typing', async (data: { recipientId?: unknown; isTyping?: unknown }) => {
      if (typeof data?.recipientId !== 'string' || !data.recipientId) return;
      try {
        const { Types } = await import('mongoose');
        if (!Types.ObjectId.isValid(data.recipientId) || data.recipientId === userId) return;
        const { DirectChat } = await import('../models/DirectChat');
        const exists = await DirectChat.exists({
          isGroup: { $ne: true },
          participants: { $all: [new Types.ObjectId(userId), new Types.ObjectId(data.recipientId)], $size: 2 },
        });
        if (!exists) return;
        const [me, other] = await Promise.all([
          User.findById(userId).select('blockedUsers').lean(),
          User.findById(data.recipientId).select('blockedUsers').lean(),
        ]);
        const blockedByMe = (me?.blockedUsers ?? []).some((id: any) => id.toString() === data.recipientId);
        const blockedMe = (other?.blockedUsers ?? []).some((id: any) => id.toString() === userId);
        if (blockedByMe || blockedMe) return;
        io.to(`user:${data.recipientId}`).emit('direct:typing', {
          senderId: userId,
          isTyping: Boolean(data.isTyping),
        });
      } catch {
        /* ignore invalid typing relay */
      }
    });

    socket.on('disconnect', async () => {
      logger.debug(`[WS] User ${userId} disconnected`);
      const userSockets = userSocketsMap.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          userSocketsMap.delete(userId);
          try {
            await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: new Date() });
          } catch { /* non-critical */ }
        }
      }
    });
  });

  logger.info('✅ WebSocket server started (minimal presence mode)');
  return io;
}
