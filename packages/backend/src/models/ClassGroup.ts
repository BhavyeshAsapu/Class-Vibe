import mongoose, { Document, Schema, Types } from 'mongoose';
import { DayOfWeek } from './StudentTimetable';

export interface IClassGroup extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  year: number; // 1-4
  day: DayOfWeek;
  period: number; // 1-12
  sectionCode: string;
  memberCount: number; // updated whenever membership changes
  createdAt: Date;
  updatedAt: Date;
}

const ClassGroupSchema = new Schema<IClassGroup>(
  {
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
    day: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      required: true,
    },
    period: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },
    sectionCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    memberCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index: one group per org+year+day+period+sectionCode combination
ClassGroupSchema.index(
  { organizationId: 1, year: 1, day: 1, period: 1, sectionCode: 1 },
  { unique: true }
);

export const ClassGroup = mongoose.model<IClassGroup>('ClassGroup', ClassGroupSchema);
