import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IDirectChat extends Document {
  _id: Types.ObjectId;
  organizationId?: Types.ObjectId;
  participants: Types.ObjectId[]; // 2 user IDs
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
    participants: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    ],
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

