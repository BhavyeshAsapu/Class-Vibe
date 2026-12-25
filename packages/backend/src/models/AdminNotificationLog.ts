import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAdminNotificationLog extends Document {
  _id: Types.ObjectId;
  adminId: Types.ObjectId;
  title: string;
  body: string;
  targetType: 'ALL_ORGANIZATIONS' | 'ORGANIZATION' | 'USER';
  organizationId?: Types.ObjectId;
  targetUserId?: Types.ObjectId;
  targetSummary: string;
  recipientCount: number;
  isSecurity: boolean;
  createdAt: Date;
}

const AdminNotificationLogSchema = new Schema<IAdminNotificationLog>(
  {
    adminId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    targetType: {
      type: String,
      enum: ['ALL_ORGANIZATIONS', 'ORGANIZATION', 'USER'],
      required: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    targetSummary: {
      type: String,
      required: true,
      trim: true,
    },
    recipientCount: {
      type: Number,
      required: true,
      min: 0,
    },
    isSecurity: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

AdminNotificationLogSchema.index({ createdAt: -1 });

export const AdminNotificationLog = mongoose.model<IAdminNotificationLog>(
  'AdminNotificationLog',
  AdminNotificationLogSchema
);

