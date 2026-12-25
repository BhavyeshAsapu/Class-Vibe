import mongoose, { Document, Schema, Types } from 'mongoose';
import { AuditAction } from '../types/index';

export interface IAuditLog extends Document {
  organizationId?: Types.ObjectId;
  actorId?: Types.ObjectId;
  actorEmail?: string;
  actorRole?: string;
  
  action: AuditAction;
  resourceType?: string;
  resourceId?: Types.ObjectId;
  
  details?: Record<string, unknown>;
  
  ipAddress?: string;
  userAgent?: string;
  
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    actorEmail: {
      type: String,
      maxlength: 320,
    },
    actorRole: {
      type: String,
      maxlength: 50,
    },
    action: {
      type: String,
      enum: Object.values(AuditAction),
      required: true,
      index: true,
    },
    resourceType: {
      type: String,
      maxlength: 50,
    },
    resourceId: {
      type: Schema.Types.ObjectId,
    },
    details: {
      type: Schema.Types.Mixed,
    },
    ipAddress: {
      type: String,
      maxlength: 45,
    },
    userAgent: {
      type: String,
      maxlength: 500,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    // Audit logs are IMMUTABLE — no update operations allowed
    strict: true,
  }
);

AuditLogSchema.index({ organizationId: 1, action: 1, createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ createdAt: -1 });

// Prevent updates to audit logs
AuditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('AuditLog records are immutable');
});
AuditLogSchema.pre('updateOne', function () {
  throw new Error('AuditLog records are immutable');
});
AuditLogSchema.pre('updateMany', function () {
  throw new Error('AuditLog records are immutable');
});

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
