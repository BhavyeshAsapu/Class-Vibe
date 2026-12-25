import Redis from 'ioredis';
import { config } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(config.REDIS_URL, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times: number) => {
        if (times > 3) return null;
        return Math.min(times * 200, 1000);
      },
      lazyConnect: true,
    });

    redisClient.on('connect', () => {
      logger.info('✅ Redis connected successfully');
    });

    redisClient.on('error', (err) => {
      logger.error('Redis connection error:', err);
    });

    redisClient.on('close', () => {
      logger.warn('Redis connection closed');
    });
  }

  return redisClient;
}

export async function connectRedis(): Promise<void> {
  const client = getRedisClient();
  await client.connect();
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
  }
}

// Helper functions for common Redis operations
export async function setWithExpiry(key: string, value: string, expirySeconds: number): Promise<void> {
  await getRedisClient().setex(key, expirySeconds, value);
}

export async function get(key: string): Promise<string | null> {
  return getRedisClient().get(key);
}

export async function del(key: string): Promise<void> {
  await getRedisClient().del(key);
}

export async function increment(key: string, expirySeconds?: number): Promise<number> {
  const client = getRedisClient();
  const count = await client.incr(key);
  if (expirySeconds && count === 1) {
    await client.expire(key, expirySeconds);
  }
  return count;
}

export async function getRedisStatus(): Promise<{ connected: boolean; status: string }> {
  const client = getRedisClient();
  return {
    connected: client.status === 'ready',
    status: client.status,
  };
}
