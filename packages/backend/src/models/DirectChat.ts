import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IDirectChat extends Document {
  _id: Types.ObjectId;
  organizationId?: Types.ObjectId;
  isGroup?: boolean;
  name?: string;
  createdBy?: Types.ObjectId;
  admins?: Types.ObjectId[]; // creator + promoted admins (creator cannot be unadmined)
  isChatClosed?: boolean; // when true, only admins can send messages
  blockedMembers?: Types.ObjectId[]; // users blocked inside THIS group only (1-on-1 chats unaffected)
  participants: Types.ObjectId[]; // 2 user IDs for 1-on-1, or 2+ for personal group
  mutedBy?: Types.ObjectId[]; // users who muted notifications for this chat
  clearedAtBy?: Map<string, Date>; // per-user non-destructive clear timestamps
  lastMessage?: string;
  lastMessageAt?: Date;
  lastSenderId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const DirectChatSchema = new Schema<IDirectChat>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      index: true,
    },
    isGroup: {
      type: Boolean,
      default: false,
      index: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 60,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    admins: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    isChatClosed: {
      type: Boolean,
      default: false,
    },
    blockedMembers: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    participants: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    ],
    mutedBy: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    clearedAtBy: {
      type: Map,
      of: Date,
      default: () => ({}),
    },
    lastMessage: {
      type: String,
      maxlength: 2000,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastSenderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

DirectChatSchema.index({ participants: 1 });
DirectChatSchema.index({ lastMessageAt: -1 });

export const DirectChat = mongoose.model<IDirectChat>('DirectChat', DirectChatSchema);

