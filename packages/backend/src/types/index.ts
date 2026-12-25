// Shared TypeScript types and enums for the backend

export enum UserRole {
  ADMIN   = 'ADMIN',
  STUDENT = 'STUDENT',
}

export enum AccountStatus {
  ACTIVE               = 'ACTIVE',
  SUSPENDED            = 'SUSPENDED',
  BANNED               = 'BANNED',
  DEACTIVATED          = 'DEACTIVATED',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
}

export enum FriendRequestStatus {
  PENDING   = 'PENDING',
  ACCEPTED  = 'ACCEPTED',
  REJECTED  = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum AcademicHelpStatus {
  PENDING   = 'PENDING',
  ACCEPTED  = 'ACCEPTED',
  REJECTED  = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum NotificationType {
  ACADEMIC_HELP_REQUEST   = 'ACADEMIC_HELP_REQUEST',
  ACADEMIC_HELP_ACCEPTED  = 'ACADEMIC_HELP_ACCEPTED',
  ACADEMIC_HELP_REJECTED  = 'ACADEMIC_HELP_REJECTED',
  NEW_CLASS_GROUP_MESSAGE = 'NEW_CLASS_GROUP_MESSAGE',
  ACCOUNT_STATUS_CHANGE   = 'ACCOUNT_STATUS_CHANGE',
  SECURITY_ALERT          = 'SECURITY_ALERT',
  SYSTEM                  = 'SYSTEM',
  ADMIN_ANNOUNCEMENT      = 'ADMIN_ANNOUNCEMENT',
}

export enum AuditAction {
  USER_LOGIN              = 'USER_LOGIN',
  USER_LOGOUT             = 'USER_LOGOUT',
  USER_LOGIN_FAILED       = 'USER_LOGIN_FAILED',
  PASSWORD_CHANGED        = 'PASSWORD_CHANGED',
  PASSWORD_RESET          = 'PASSWORD_RESET',
  USER_REGISTERED         = 'USER_REGISTERED',
  USER_SUSPENDED          = 'USER_SUSPENDED',
  USER_BANNED             = 'USER_BANNED',
  USER_RESTORED           = 'USER_RESTORED',
  USER_UNLOCKED           = 'USER_UNLOCKED',
  USER_DELETED            = 'USER_DELETED',
  ORGANIZATION_CREATED    = 'ORGANIZATION_CREATED',
  ORGANIZATION_UPDATED    = 'ORGANIZATION_UPDATED',
  TIMETABLE_CONFIGURED    = 'TIMETABLE_CONFIGURED',
}

// API response types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    cursor?: string;
  };
}

export interface PaginationOptions {
  limit: number;
  cursor?: string;
  page?: number;
}

// JWT Payload
export interface JwtPayload {
  sub: string; // userId
  organizationId?: string;
  role: UserRole;
  sessionId: string;
  iat?: number;
  exp?: number;
}
