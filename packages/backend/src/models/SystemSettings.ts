import mongoose, { Document, Schema, Types } from 'mongoose';

export type LogoutPlacement = 'SETTINGS' | 'SIDEBAR';
export type MobileNavPlacement = 'BOTTOM' | 'SIDEBAR';

export interface DashboardStatToggles {
  classGroups: boolean;
  todaysClasses: boolean;
  myYear: boolean;
}

export interface DashboardStatsConfig {
  desktop: DashboardStatToggles;
  mobile: DashboardStatToggles;
}

export interface ISystemSettings extends Document {
  key: string;
  spaceEnabled: boolean;
  logoutPlacement: LogoutPlacement;
  mobileNavPlacement: MobileNavPlacement;
  dashboardStats: DashboardStatsConfig;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const DashboardStatTogglesSchema = new Schema<DashboardStatToggles>(
  {
    classGroups: { type: Boolean, default: true },
    todaysClasses: { type: Boolean, default: true },
    myYear: { type: Boolean, default: true },
  },
  { _id: false }
);

const SystemSettingsSchema = new Schema<ISystemSettings>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global',
    },
    spaceEnabled: {
      type: Boolean,
      default: true, // Enabled by default for everyone across all universities
    },
    logoutPlacement: {
      type: String,
      enum: ['SETTINGS', 'SIDEBAR'],
      default: 'SETTINGS', // Sign Out lives inside Settings by default
    },
    mobileNavPlacement: {
      type: String,
      enum: ['BOTTOM', 'SIDEBAR'],
      default: 'BOTTOM', // Instagram-style bottom bar on mobile by default
    },
    dashboardStats: {
      desktop: { type: DashboardStatTogglesSchema, default: () => ({}) },
      mobile: { type: DashboardStatTogglesSchema, default: () => ({}) },
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

export const SystemSettings = mongoose.model<ISystemSettings>(
  'SystemSettings',
  SystemSettingsSchema
);

