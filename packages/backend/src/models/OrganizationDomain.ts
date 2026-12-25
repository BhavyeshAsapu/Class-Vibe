import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IOrganizationDomain extends Document {
  organizationId: Types.ObjectId;
  domain: string; // e.g. "kluniversity.in"
  isActive: boolean;
  isPrimary: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationDomainSchema = new Schema<IOrganizationDomain>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 253,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// NOTE: { domain: 1 } unique index is already created by the `unique: true`
// field-level option above. Declaring it again here was causing Mongoose's
// "duplicate schema index" warning, so only the compound index is listed here.
OrganizationDomainSchema.index({ organizationId: 1, isPrimary: 1 });

export const OrganizationDomain = mongoose.model<IOrganizationDomain>(
  'OrganizationDomain',
  OrganizationDomainSchema
);
