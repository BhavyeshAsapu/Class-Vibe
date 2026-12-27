import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IOrganization extends Document {
  _id:      Types.ObjectId;
  name:     string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationSchema = new Schema<IOrganization>(
  {
    name: {
      type:      String,
      required:  true,
      trim:      true,
      maxlength: 200,
      unique:    true,
      index:     true,
    },
    isActive: {
      type:    Boolean,
      default: true,
      index:   true,
    },
  },
  {
    timestamps: true,
    toJSON:   { virtuals: true },
    toObject: { virtuals: true },
  }
);

OrganizationSchema.index({ name: 'text' });

export const Organization = mongoose.model<IOrganization>('Organization', OrganizationSchema);
