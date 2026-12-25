import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ISectionCode extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId; // ref Organization
  code: string; // e.g. "C101", "C102"
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SectionCodeSchema = new Schema<ISectionCode>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 20,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Unique section code per organization
SectionCodeSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const SectionCode = mongoose.model<ISectionCode>('SectionCode', SectionCodeSchema);
