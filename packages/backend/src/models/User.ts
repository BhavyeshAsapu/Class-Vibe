import mongoose, { Document, Schema, Types } from 'mongoose';
import bcrypt from 'bcrypt';
import { UserRole, AccountStatus } from '../types/index';

export interface IPrivacySettings {
  whoCanSendFriendRequests?: 'EVERYONE' | 'SAME_COURSE' | 'SAME_CLASS' | 'NOBODY';
  whoCanSendMessages: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
  allowAcademicHelpRequests: boolean;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  profileVisibility: 'EVERYONE' | 'SAME_ORG' | 'FRIENDS_ONLY';
}

export interface INotificationSettings {
  academicHelp: boolean;
  classGroupMessages: boolean;
  securityNotifications: boolean; // Cannot be disabled completely
  messages?: boolean;
  friendRequests?: boolean;
  mentions?: boolean;
}

export interface IUser extends Document {
  _id: Types.ObjectId;

  // Core identity
  fullName: string;
  email: string;
  password: string;
  studentId?: string;
  organizationId?: Types.ObjectId;

  // Role and status
  role: UserRole;
  accountStatus: AccountStatus;

  // Student year (1-4)
  year?: number;
  currentYear?: number; // kept for backward compat — treat year as primary

  // Profile
  profileImageUrl?: string;
  bio?: string;
  department?: string;
  spaceStatus?: string;

  // Auth
  emailVerified: boolean;
  passwordChangedAt?: Date;
  mustChangePassword: boolean;
  failedLoginAttempts: number;
  lockedUntil?: Date;

  // Privacy & Notifications
  privacySettings: IPrivacySettings;
  notificationSettings: INotificationSettings;
  blockedUsers?: Types.ObjectId[];
  blockedGroups?: Types.ObjectId[];

  // Space feature access (admin-granted global discovery)
  hasSpaceAccess: boolean;

  // Peer Reputation & Help Karma
  helpKarma: number;
  helpfulCount: number;

  // Online status
  isOnline: boolean;
  lastSeen?: Date;

  // Timestamps
  createdAt: Date;
  updatedAt: Date;

  // Methods
  comparePassword(candidatePassword: string): Promise<boolean>;
  isAccountLocked(): boolean;
  incrementFailedLogins(): Promise<void>;
  resetFailedLogins(): Promise<void>;
}

const PrivacySettingsSchema = new Schema<IPrivacySettings>(
  {
    whoCanSendFriendRequests: {
      type: String,
      enum: ['EVERYONE', 'SAME_COURSE', 'SAME_CLASS', 'NOBODY'],
      default: 'EVERYONE',
    },
    whoCanSendMessages: {
      type: String,
      enum: ['EVERYONE', 'FRIENDS_ONLY', 'SAME_COURSE', 'NOBODY'],
      default: 'EVERYONE',
    },
    allowAcademicHelpRequests: { type: Boolean, default: true },
    showOnlineStatus: { type: Boolean, default: true },
    showLastSeen: { type: Boolean, default: true },
    profileVisibility: {
      type: String,
      enum: ['EVERYONE', 'SAME_ORG', 'FRIENDS_ONLY'],
      default: 'SAME_ORG',
    },
  },
  { _id: false }
);

const NotificationSettingsSchema = new Schema<INotificationSettings>(
  {
    academicHelp: { type: Boolean, default: true },
    classGroupMessages: { type: Boolean, default: true },
    securityNotifications: { type: Boolean, default: true },
    messages: { type: Boolean, default: true },
    friendRequests: { type: Boolean, default: true },
    mentions: { type: Boolean, default: true },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 320,
    },
    password: {
      type: String,
      required: true,
      select: false, // Never return password in queries by default
      minlength: 8,
    },
    studentId: {
      type: String,
      trim: true,
      maxlength: 50,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      index: true,
    },

    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.STUDENT,
      index: true,
    },
    accountStatus: {
      type: String,
      enum: Object.values(AccountStatus),
      default: AccountStatus.PENDING_VERIFICATION,
      index: true,
    },

    // Primary year field (1-4)
    year: {
      type: Number,
      min: 1,
      max: 4,
    },
    // Kept for backward compatibility — year is primary
    currentYear: {
      type: Number,
      min: 1,
      max: 4,
    },

    profileImageUrl: String,
    bio: {
      type: String,
      maxlength: 500,
    },
    department: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    spaceStatus: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    emailVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    passwordChangedAt: Date,
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockedUntil: {
      type: Date,
      select: false,
    },

    privacySettings: {
      type: PrivacySettingsSchema,
      default: () => ({}),
    },
    notificationSettings: {
      type: NotificationSettingsSchema,
      default: () => ({}),
    },

    isOnline: {
      type: Boolean,
      default: false,
      index: true,
    },
    lastSeen: Date,
    hasSpaceAccess: {
      type: Boolean,
      default: true,
      index: true,
    },
    helpKarma: {
      type: Number,
      default: 0,
      index: true,
    },
    helpfulCount: {
      type: Number,
      default: 0,
    },
    blockedUsers: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    blockedGroups: [
      {
        type: Schema.Types.ObjectId,
        ref: 'DirectChat',
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      transform(_, ret) {
        // Never expose sensitive fields
        const sanitized = ret as Record<string, unknown>;
        sanitized.password = undefined;
        sanitized.failedLoginAttempts = undefined;
        sanitized.lockedUntil = undefined;
        return sanitized;
      },
      virtuals: true,
    },
    toObject: { virtuals: true },
  }
);

// Compound indexes for org-scoped queries
UserSchema.index({ organizationId: 1, role: 1 });
UserSchema.index({ organizationId: 1, accountStatus: 1 });
UserSchema.index({ organizationId: 1, isOnline: 1 });
UserSchema.index({ organizationId: 1, year: 1 });
UserSchema.index({ organizationId: 1, currentYear: 1 });
// Full-text search
UserSchema.index({ fullName: 'text', email: 'text' });

// Pre-save: Hash password
UserSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  const saltRounds = 12;
  this.password = await bcrypt.hash(this.password, saltRounds);
  this.passwordChangedAt = new Date();
});

// Instance methods
UserSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  if (!this.password || !candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

UserSchema.methods.isAccountLocked = function (): boolean {
  // Account lockout disabled — always allow login attempts
  return false;
};

UserSchema.methods.incrementFailedLogins = async function (): Promise<void> {
  // Account lockout disabled — no-op
};

UserSchema.methods.resetFailedLogins = async function (): Promise<void> {
  // Account lockout disabled — no-op
};

export const User = mongoose.model<IUser>('User', UserSchema);
