import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IDirectChatMessage extends Document {
  _id: Types.ObjectId;
  chatId: Types.ObjectId; // ref DirectChat
  senderId: Types.ObjectId; // ref User
  recipientId: Types.ObjectId; // ref User
  content: string; // max 2000 chars
  isRead: boolean;
  createdAt: Date;
}

const DirectChatMessageSchema = new Schema<IDirectChatMessage>(
  {
    chatId: {
      type: Schema.Types.ObjectId,
      ref: 'DirectChat',
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: 2000,
      trim: true,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

DirectChatMessageSchema.index({ chatId: 1, createdAt: 1 });

export const DirectChatMessage = mongoose.model<IDirectChatMessage>(
  'DirectChatMessage',
  DirectChatMessageSchema
);

