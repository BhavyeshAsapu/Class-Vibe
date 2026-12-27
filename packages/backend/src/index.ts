import express from 'express';
import http from 'http';
import path from 'path';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';

import { config, getAllowedOrigins, isOriginAllowed } from './config/env';
import mongoose from 'mongoose';
import { connectDatabase, getDatabaseStatus } from './config/database';
import { connectRedis, disconnectRedis, getRedisStatus } from './config/redis';
import { logger } from './config/logger';
import { createWebSocketServer, getIO } from './websocket/socketServer';
import { startBackgroundJobs } from './jobs/scheduler';
import { sendError } from './utils/response';
import { ensureInitialAdmin } from './services/organizationService';
import { getEffectiveCookieConfig } from './auth/tokenService';

// ── Register new models with Mongoose ────────────────────────────────────────
import './models/SectionCode';
import './models/StudentTimetable';
import './models/ClassGroup';
import './models/ClassGroupMessage';
import './models/ClassGroupRead';
import './models/DirectChat';
import './models/DirectChatMessage';
import './models/AdminNotificationLog';
import './models/SystemSettings';

// ── Routes ────────────────────────────────────────────────────────────────────
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import timetableRoutes from './routes/timetable';
import classGroupRoutes from './routes/classGroups';
import directChatRoutes from './routes/directChats';
import notificationRoutes from './routes/notifications';
import academicHelpRoutes from './routes/academicHelp';
import adminRoutes from './routes/admin';
import spaceRoutes from './routes/space';

const app = express();
const httpServer = http.createServer(app);
const allowedOrigins = getAllowedOrigins();

// ── Security Middleware ───────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', ...allowedOrigins],
        connectSrc: ["'self'", 'wss:', 'ws:', ...allowedOrigins],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
        upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
      },
    },
    hsts: config.NODE_ENV === 'production'
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
  })
);

// ── CORS ──────────────────────────────────────────────────────────────────────
const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    logger.warn('CORS blocked unauthorized origin', { origin, allowedOrigins });
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// ── CSRF Origin Guard for State-Changing Requests ────────────────────────────
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    logger.warn('Blocked cross-origin mutating request', { origin, method: req.method, path: req.path });
    sendError(res, 403, 'FORBIDDEN_ORIGIN', 'Cross-origin request denied');
    return;
  }
  next();
});

// ── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(cookieParser());
app.use(compression());

// ── Static Uploads ────────────────────────────────────────────────────────────
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

// ── Logging ───────────────────────────────────────────────────────────────────
if (config.NODE_ENV !== 'test') {
  app.use(
    morgan(config.NODE_ENV === 'production' ? 'combined' : 'dev', {
      stream: { write: (message) => logger.http(message.trim()) },
    })
  );
}

// ── Trust Proxy ───────────────────────────────────────────────────────────────
const trustProxyHops = config.TRUST_PROXY_HOPS ?? (config.NODE_ENV === 'production' ? 1 : 0);
if (trustProxyHops > 0) {
  app.set('trust proxy', trustProxyHops);
}

// ── Health Checks ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  const dbStatus = getDatabaseStatus();
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: config.NODE_ENV,
    ...(config.NODE_ENV !== 'production' && {
      database: { connected: dbStatus.connected },
    }),
  });
});

app.get('/ready', async (req, res) => {
  const dbStatus = getDatabaseStatus();
  const redisStatus = await getRedisStatus();
  const isReady = dbStatus.connected;
  res.status(isReady ? 200 : 503).json({
    ready: isReady,
    checks: {
      database: dbStatus.connected ? 'ok' : 'error',
      redis: redisStatus.connected ? 'ok' : 'degraded',
    },
  });
});

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/class-groups', classGroupRoutes);
app.use('/api/direct-chats', directChatRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/academic-help', academicHelpRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/space', spaceRoutes);

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use('*', (req, res) => {
  sendError(res, 404, 'NOT_FOUND', `Route ${req.originalUrl} not found`);
});

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    return next(err);
  }
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    sendError(res, 400, 'INVALID_JSON', 'Invalid JSON request body');
    return;
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    sendError(res, 413, 'FILE_TOO_LARGE', 'Uploaded file exceeds the 5 MB limit');
    return;
  }
  if (err?.message === 'Only image files are allowed') {
    sendError(res, 400, 'INVALID_FILE_TYPE', err.message);
    return;
  }
  logger.error('Unhandled error:', {
    error: err?.message || String(err),
    stack: config.NODE_ENV !== 'production' ? err?.stack : undefined,
    path: req.path,
    method: req.method,
  });
  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
});

// ── Start Server ──────────────────────────────────────────────────────────────
async function startServer(): Promise<void> {
  try {
    await connectDatabase();

    // Reset stale online statuses from previous crashes/restarts
    const { User } = await import('./models/User');
    await User.updateMany({ isOnline: true }, { isOnline: false }).catch(() => { });

    // Bootstrap initial admin (idempotent)
    await ensureInitialAdmin().catch((err) => {
      logger.warn('ensureInitialAdmin failed', err);
    });

    await connectRedis().catch((err) => {
      logger.warn('Redis connection failed — running without Redis', err);
    });

    createWebSocketServer(httpServer);

    if (config.NODE_ENV !== 'test') {
      startBackgroundJobs();
    }

    httpServer.listen(config.PORT, () => {
      logger.info(`🚀 ClassVibe API running on port ${config.PORT} [${config.NODE_ENV}]`);
      logger.info(`🌐 Allowed CORS origins: ${allowedOrigins.join(', ')}`);
      logger.info('🍪 Auth cookie config:', getEffectiveCookieConfig());
      logger.info(`📡 WebSocket server active`);
      logger.info(`🔗 Health: http://localhost:${config.PORT}/health`);
    });

    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info(`${signal} received — graceful shutdown`);
      const forceTimer = setTimeout(() => process.exit(1), 10_000);
      forceTimer.unref();
      try {
        getIO()?.close();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        await mongoose.connection.close().catch(() => {});
        await disconnectRedis().catch(() => {});
        logger.info('Graceful shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error('Error during shutdown', { err });
        process.exit(1);
      }
    };

    process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
    process.once('SIGINT', () => { void shutdown('SIGINT'); });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export { app, httpServer };
