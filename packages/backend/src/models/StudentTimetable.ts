import mongoose, { Document, Schema, Types } from 'mongoose';

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface ISlot {
  day: DayOfWeek;
  period: number; // 1-12
  sectionCode: string; // e.g. "C101"
  subjectName?: string; // optional personal label (e.g. "Physics", "phy", "P")
}

export interface IStudentTimetable extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId; // ref User
  organizationId: Types.ObjectId; // ref Organization
  year: number; // student's year at save time (1-4)
  slots: ISlot[]; // array of filled slots only (blank = not stored)
  createdAt: Date;
  updatedAt: Date;
}

const SlotSchema = new Schema<ISlot>(
  {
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
    subjectName: {
      type: String,
      trim: true,
      maxlength: 60,
    },
  },
  { _id: false }
);

const StudentTimetableSchema = new Schema<IStudentTimetable>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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
    slots: {
      type: [SlotSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// One timetable per user
StudentTimetableSchema.index({ userId: 1 }, { unique: true });
// For group membership queries
StudentTimetableSchema.index({
  organizationId: 1,
  year: 1,
  'slots.day': 1,
  'slots.period': 1,
  'slots.sectionCode': 1,
});

export const StudentTimetable = mongoose.model<IStudentTimetable>(
  'StudentTimetable',
  StudentTimetableSchema
);
