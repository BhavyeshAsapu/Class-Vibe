import mongoose, { Document, Schema, Types } from 'mongoose';
import { NotificationType } from '../types/index';

export interface INotification extends Document {
  _id: Types.ObjectId;
  recipientId: Types.ObjectId;
  organizationId?: Types.ObjectId;
  
  type: NotificationType;
  title: string;
  body: string;
  
  // Contextual data
  actorId?: Types.ObjectId; // Who triggered it
  resourceType?: string;    // 'Message', 'FriendRequest', etc.
  resourceId?: Types.ObjectId;
  
  // Status
  isRead: boolean;
  readAt?: Date;
  
  // Security notifications cannot be hidden
  isSecurity: boolean;
  
  // TTL for non-security notifications
  expiresAt?: Date;
  
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
    },
    type: {
      type: String,
      enum: Object.values(NotificationType),
      required: true,
    },
    title: {
      type: String,
      required: true,
      maxlength: 200,
    },
    body: {
      type: String,
      required: true,
      maxlength: 500,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    resourceType: {
      type: String,
      maxlength: 50,
    },
    resourceId: {
      type: Schema.Types.ObjectId,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: Date,
    isSecurity: {
      type: Boolean,
      default: false,
    },
    expiresAt: {
      type: Date,
      index: { expireAfterSeconds: 0 }, // TTL for auto-cleanup
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

NotificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, type: 1 });
NotificationSchema.index({ recipientId: 1, organizationId: 1 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
