import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ISession extends Document {
  userId: Types.ObjectId;
  organizationId?: Types.ObjectId;
  sessionId: string; // UUID
  refreshTokenHash: string;
  ipAddress: string;
  userAgent: string;
  deviceInfo?: string;
  isValid: boolean;
  lastActiveAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      select: false,
    },
    ipAddress: {
      type: String,
      required: true,
      maxlength: 45, // IPv6
    },
    userAgent: {
      type: String,
      maxlength: 500,
    },
    deviceInfo: {
      type: String,
      maxlength: 200,
    },
    isValid: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 }, // MongoDB TTL
    },
  },
  {
    timestamps: true,
  }
);

SessionSchema.index({ userId: 1, isValid: 1 });
SessionSchema.index({ userId: 1, createdAt: -1 });

export const Session = mongoose.model<ISession>('Session', SessionSchema);
