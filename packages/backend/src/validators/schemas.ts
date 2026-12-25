import { z } from 'zod';

// === Auth Validators ===

export const registerSchema = z.object({
  email: z.string().email().max(320).toLowerCase(),
  fullName: z.string().min(2, 'Name must be at least 2 characters').max(200).trim(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  confirmPassword: z.string().optional(), // optional for API calls; frontend always sends it
  currentYear: z.number().int().min(1).max(4).optional(),
  year: z.number().int().min(1).max(4).optional(),
  organizationId: z.string().optional(),
  academicYear: z.string().max(20).optional(),
});

export const loginSchema = z.object({
  emailOrStudentId: z.string().max(320).trim().optional(),
  email: z.string().max(320).trim().optional(),
  password: z.string().min(1, 'Password is required').max(128),
}).refine((d) => d.emailOrStudentId || d.email, {
  message: 'Email is required',
  path: ['email'],
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
  confirmPassword: z.string(),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(320).toLowerCase(),
});

export const resetPasswordSchema = z.object({
  email: z.string().email().max(320).toLowerCase(),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string(),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

// === Message Validators ===

export const sendMessageSchema = z.object({
  content: z.string()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message is too long')
    .trim(),
  replyToId: z.string().optional(),
});

// === Friend Request Validators ===

export const friendRequestSchema = z.object({
  receiverId: z.string().min(1, 'Receiver ID is required'),
  message: z.string().max(200).optional(),
});

// === Academic Help Validators ===

export const academicHelpSchema = z.object({
  courseId: z.string().min(1, 'Course is required'),
  classSectionId: z.string().optional(),
  targetUserId: z.string().optional(),
  dayOfWeek: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']).optional(),
  periodNumber: z.number().int().min(1).max(12).optional(),
  date: z.string().datetime().optional(),
  startTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).optional(),
  endTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).optional(),
  reason: z.string().min(5, 'Please provide a reason').max(1000),
  note: z.string().max(2000).optional(),
});

// === Timetable Validators ===

const timetableEntrySchema = z.object({
  day: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']),
  periodNumber: z.number().int().min(1).max(12),
  startTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
  endTime: z.string().regex(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/),
  courseId: z.string().min(1),
  room: z.string().max(50).optional(),
  type: z.enum(['LECTURE', 'LAB', 'TUTORIAL']).optional(),
});

export const saveTimetableSchema = z.object({
  academicYear: z.string().min(1),
  semester: z.string().min(1),
  classSectionId: z.string().optional(),
  entries: z.array(timetableEntrySchema).min(1).max(60), // max 60 entries reasonable
  verifiedByUser: z.boolean(),
});

// === Profile Validators ===

export const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(200).trim().optional(),
  bio: z.string().max(500).optional(),
  currentYear: z.number().int().min(1).max(6).optional(),
  currentClass: z.string().optional(),
});

// === Settings Validators ===

export const privacySettingsSchema = z.object({
  whoCanSendFriendRequests: z.enum(['EVERYONE', 'SAME_COURSE', 'SAME_CLASS', 'NOBODY']).optional(),
  whoCanSendMessages: z.enum(['EVERYONE', 'FRIENDS_ONLY', 'SAME_COURSE', 'NOBODY']).optional(),
  allowAcademicHelpRequests: z.boolean().optional(),
  showOnlineStatus: z.boolean().optional(),
  showLastSeen: z.boolean().optional(),
  participateInOrgChat: z.boolean().optional(),
  profileVisibility: z.enum(['EVERYONE', 'SAME_ORG', 'FRIENDS_ONLY']).optional(),
});

export const notificationSettingsSchema = z.object({
  messages: z.boolean().optional(),
  friendRequests: z.boolean().optional(),
  academicHelp: z.boolean().optional(),
  mentions: z.boolean().optional(),
  organizationChat: z.boolean().optional(),
  // securityNotifications cannot be disabled via this schema
});

// === Report Validators ===

export const reportSchema = z.object({
  targetType: z.enum(['USER', 'MESSAGE']),
  targetUserId: z.string().optional(),
  targetMessageId: z.string().optional(),
  targetChatId: z.string().optional(),
  category: z.enum([
    'HARASSMENT', 'BULLYING', 'SPAM', 'ADULT_CONTENT',
    'THREAT', 'SCAM', 'PERSONAL_INFORMATION', 'SUSPICIOUS_LINK', 'OTHER'
  ]),
  description: z.string().max(1000).optional(),
});

// === Group Chat Validators ===

export const createGroupSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  description: z.string().max(500).optional(),
  memberIds: z.array(z.string()).min(1).max(50),
});

// === Admin Validators ===

export const createOrganizationSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  shortName: z.string().min(2).max(50).trim(),
  description: z.string().max(1000).optional(),
  websiteUrl: z.string().url().optional(),
  domains: z.array(z.string().min(4).max(253)).min(1),
  studentIdPattern: z.string().optional(),
  currentAcademicYear: z.string().optional(),
  currentSemester: z.string().optional(),
});

export const updateOrgSettingsSchema = z.object({
  temporaryMessages: z.boolean().optional(),
  messageExpiryHours: z.number().int().min(1).max(168).optional(),
  orgChatEnabled: z.boolean().optional(),
  orgChatPostPolicy: z.enum(['ALL', 'ADMINS_ONLY', 'MODERATED']).optional(),
  allowOnlineStatus: z.boolean().optional(),
  currentAcademicYear: z.string().optional(),
  currentSemester: z.string().optional(),
});

export const createCourseSchema = z.object({
  courseCode: z.string().min(2).max(20).trim().toUpperCase(),
  courseName: z.string().min(2).max(200).trim(),
  description: z.string().max(1000).optional(),
  credits: z.number().min(0).max(10).optional(),
  year: z.number().int().min(1).max(6).optional(),
  semester: z.string().optional(),
  academicYear: z.string().min(1),
});

export const createClassSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  section: z.string().min(1).max(10).trim(),
  year: z.number().int().min(1).max(6),
  branch: z.string().max(50).optional(),
  academicYear: z.string().min(1),
  semester: z.string().min(1),
  maxStudents: z.number().int().min(1).optional(),
});

export const moderationActionSchema = z.object({
  targetUserId: z.string().min(1),
  action: z.enum(['WARN', 'REMOVE_CONTENT', 'MUTE', 'SUSPEND', 'BAN', 'RESTORE', 'DISMISS_REPORT', 'ESCALATE']),
  reason: z.string().min(5).max(1000),
  targetMessageId: z.string().optional(),
  reportId: z.string().optional(),
  suspendDays: z.number().int().min(1).max(365).optional(),
  muteDays: z.number().int().min(1).max(30).optional(),
  notes: z.string().max(2000).optional(),
});

// Type exports
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type AcademicHelpInput = z.infer<typeof academicHelpSchema>;
export type SaveTimetableInput = z.infer<typeof saveTimetableSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
export type ModerationActionInput = z.infer<typeof moderationActionSchema>;
