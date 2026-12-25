import mongoose from 'mongoose';
import { config } from './env';
import { logger } from './logger';

let isConnected = false;

export async function connectDatabase(): Promise<void> {
  if (isConnected) return;

  try {
    mongoose.set('strictQuery', true);
    
    await mongoose.connect(config.MONGODB_URI, {
      // Connection pool settings
      maxPoolSize: 10,
      minPoolSize: 2,
      socketTimeoutMS: 45000,
      // 5 s is too aggressive for Atlas cold-start; 15 s gives DNS + TLS time
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      heartbeatFrequencyMS: 10000,
    });

    isConnected = true;
    logger.info('✅ MongoDB connected successfully');

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error:', err);
      isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
      isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
      isConnected = true;
    });

    // Graceful shutdown
    const handleShutdown = async (signal: string) => {
      if (isConnected) {
        await mongoose.connection.close();
        logger.info(`MongoDB connection closed through ${signal}`);
        isConnected = false;
      }
      process.exit(0);
    };

    process.once('SIGINT', () => handleShutdown('SIGINT'));
    process.once('SIGTERM', () => handleShutdown('SIGTERM'));

  } catch (error) {
    const err = error as Error;
    const message = err.message ?? String(err);

    if (message.includes('authentication failed') || message.includes('bad auth')) {
      logger.error(
        '❌ MongoDB authentication failed — check that MONGODB_URI in .env has the correct username and password (replace any <placeholder> with the real credential).'
      );
    } else if (
      message.includes('ENOTFOUND') ||
      message.includes('querySrv') ||
      message.includes('MongoServerSelectionError')
    ) {
      logger.error(
        '❌ MongoDB server selection failed — possible causes:\n' +
        '  1. Atlas IP Access List: add your current IP (or 0.0.0.0/0 for dev) in Atlas → Network Access.\n' +
        '  2. DNS resolution failed: confirm the cluster hostname in MONGODB_URI is correct.\n' +
        '  3. The MONGODB_URI password contains an unresolved placeholder (e.g. <password>).'
      );
    } else {
      logger.error('❌ Failed to connect to MongoDB:', err);
    }

    process.exit(1);
  }
}

export function getDatabaseStatus(): { connected: boolean; readyState: number } {
  return {
    connected: isConnected,
    readyState: mongoose.connection.readyState,
  };
}
