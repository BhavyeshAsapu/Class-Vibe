import mongoose, { Document, Schema, Types } from 'mongoose';
import { AcademicHelpStatus } from '../types/index';

export interface IAcademicHelpRequest extends Document {
  _id: Types.ObjectId;
  requesterId: Types.ObjectId; // ref User
  organizationId: Types.ObjectId;
  year: number; // requester's year — for scoping

  // Target (null = broadcast to matching classmates)
  targetUserId?: Types.ObjectId;

  // Academic context
  subject: string; // e.g. "Mathematics", "Physics"
  topic: string;   // specific topic
  message: string; // detailed message

  // Timetable slot reference (optional, for classmate matching)
  day?: string;
  period?: number;
  sectionCode?: string;

  // Status
  status: AcademicHelpStatus;
  rejectedBy?: Types.ObjectId[];
  respondedAt?: Date;
  requesterSeenAt?: Date;

  // Resolution & Peer Karma
  isResolved?: boolean;
  resolvedAt?: Date;
  rating?: string;

  createdAt: Date;
  updatedAt: Date;
}

const AcademicHelpRequestSchema = new Schema<IAcademicHelpRequest>(
  {
    requesterId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    year: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    day: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
             'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    },
    period: {
      type: Number,
      min: 1,
      max: 12,
    },
    sectionCode: {
      type: String,
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: Object.values(AcademicHelpStatus),
      default: AcademicHelpStatus.PENDING,
      index: true,
    },
    rejectedBy: [{
      type: Schema.Types.ObjectId,
      ref: 'User',
    }],
    respondedAt: Date,
    requesterSeenAt: Date,
    isResolved: {
      type: Boolean,
      default: false,
      index: true,
    },
    resolvedAt: Date,
    rating: {
      type: String,
      enum: ['HELPFUL', 'VERY_HELPFUL'],
    },
  },
  {
    timestamps: true,
  }
);

AcademicHelpRequestSchema.index({ organizationId: 1, year: 1, status: 1 });
AcademicHelpRequestSchema.index({ requesterId: 1, status: 1 });
AcademicHelpRequestSchema.index({ targetUserId: 1, status: 1 });

export const AcademicHelpRequest = mongoose.model<IAcademicHelpRequest>(
  'AcademicHelpRequest',
  AcademicHelpRequestSchema
);
