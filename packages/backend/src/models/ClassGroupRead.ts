import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IClassGroupRead extends Document {
  userId: Types.ObjectId;
  groupId: Types.ObjectId;
  lastReadAt: Date;
}

const ClassGroupReadSchema = new Schema<IClassGroupRead>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    groupId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassGroup',
      required: true,
      index: true,
    },
    lastReadAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

ClassGroupReadSchema.index({ userId: 1, groupId: 1 }, { unique: true });

export const ClassGroupRead = mongoose.model<IClassGroupRead>(
  'ClassGroupRead',
  ClassGroupReadSchema
);

