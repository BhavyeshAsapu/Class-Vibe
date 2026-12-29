import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IClassGroupMessage extends Document {
  _id: Types.ObjectId;
  groupId: Types.ObjectId; // ref ClassGroup
  senderId: Types.ObjectId; // ref User
  clientMessageId?: string;
  content: string; // max 2000 chars
  createdAt: Date;
}

const ClassGroupMessageSchema = new Schema<IClassGroupMessage>(
  {
    groupId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassGroup',
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    clientMessageId: String,
    content: {
      type: String,
      required: true,
      maxlength: 2000,
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

ClassGroupMessageSchema.index({ groupId: 1, createdAt: 1 });

export const ClassGroupMessage = mongoose.model<IClassGroupMessage>(
  'ClassGroupMessage',
  ClassGroupMessageSchema
);
