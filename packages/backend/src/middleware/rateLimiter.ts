import rateLimit from 'express-rate-limit';
import { getRedisClient } from '../config/redis';
import { Request, Response } from 'express';
import { sendError } from '../utils/response';

// Handler for rate limit exceeded
const rateLimitHandler = (req: Request, res: Response) => {
  sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'Too many requests. Please try again later.');
};

// === Auth Rate Limits ===
// Login lockout disabled — high limits, no blocking on failed attempts

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10_000, // effectively unlimited login attempts
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `login:${req.ip}:${req.body?.email || ''}`,
  handler: rateLimitHandler,
});

export const registrationRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 100, // generous for dev/classroom use
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 50,
  keyGenerator: (req) => `pwd:reset:${req.ip}:${req.body?.email || ''}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === Social Rate Limits ===

export const friendRequestRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 friend requests per hour
  keyGenerator: (req) => `friend:req:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === Message Rate Limits ===

export const messageRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 messages per minute
  keyGenerator: (req) => `msg:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === Search Rate Limits ===

export const searchRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 searches per minute
  keyGenerator: (req) => `search:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === Report Rate Limits ===

export const reportRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  keyGenerator: (req) => `report:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === File Upload Rate Limits ===

export const fileUploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  keyGenerator: (req) => `upload:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === Academic Help Rate Limits ===

export const academicHelpRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  keyGenerator: (req) => `help:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});

// === General API Rate Limit ===

export const generalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1500, // Shared across 8 routers; prevents lockout during active chat polling
  keyGenerator: (req) => `api:${req.user?.id || req.ip}`,
  handler: rateLimitHandler,
  standardHeaders: true,
  legacyHeaders: false,
});
