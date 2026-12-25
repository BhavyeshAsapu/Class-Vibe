// ─── Shared TypeScript types for ClassVibe frontend ──────────────────────────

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

// ─── Core entities ────────────────────────────────────────────────────────────

export interface Organization {
  _id: string
  id:  string
  name: string
  isActive: boolean
  createdAt: string
}

export interface User {
  _id:            string
  id:             string
  fullName:       string
  email:          string
  role:           UserRole
  accountStatus:  AccountStatus
  organization:   Organization | string | null
  organizationId: string | null
  year?:          number           // 1 | 2 | 3 | 4
  profileImageUrl?: string
  bio?:           string
  department?:    string
  spaceStatus?:   string
  isOnline?:      boolean
  lastSeen?:      string
  mustChangePassword: boolean
  privacySettings:     PrivacySettings
  notificationSettings: NotificationSettings
  hasSpaceAccess?: boolean
  isSpaceBlocked?: boolean
  spaceBlockedAt?: string
  helpKarma?:     number
  helpfulCount?:  number
  createdAt:      string
}

export interface PrivacySettings {
  whoCanSendFriendRequests: 'EVERYONE' | 'SAME_COURSE' | 'SAME_CLASS' | 'NOBODY'
  whoCanSendMessages:       'EVERYONE' | 'FRIENDS_ONLY' | 'SAME_COURSE' | 'NOBODY'
  allowAcademicHelpRequests: boolean
  showOnlineStatus:          boolean
  showLastSeen:              boolean
  participateInOrgChat:      boolean
  profileVisibility:         'EVERYONE' | 'SAME_ORG' | 'FRIENDS_ONLY'
}

export interface NotificationSettings {
  messages:               boolean
  friendRequests:         boolean
  academicHelp:           boolean
  mentions:               boolean
  organizationChat:       boolean
  securityNotifications:  boolean
}

// ─── Timetable ────────────────────────────────────────────────────────────────

// Full day names — stored in DB and sent over the API
export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday'

export interface TimetableSlot {
  day:         DayOfWeek
  period:      number      // 1–12
  sectionCode: string      // e.g. "C101"
}

export interface StudentTimetable {
  _id:            string
  userId:         string
  organizationId: string
  year:           number
  slots:          TimetableSlot[]
  createdAt:      string
  updatedAt:      string
}

export interface SectionCode {
  _id:            string
  organizationId: string
  code:           string
  isActive:       boolean
}

// ─── Class Groups ─────────────────────────────────────────────────────────────

export interface ClassGroup {
  _id:            string
  organizationId: string
  year:           number
  day:            DayOfWeek
  period:         number
  sectionCode:    string
  memberCount:    number
  unreadCount?:   number
  createdAt:      string
}

export interface ClassGroupMessage {
  _id:       string
  groupId:   string
  senderId:  User | string
  content:   string
  createdAt: string
}

// ─── Personal / Direct Chats ──────────────────────────────────────────────────

export interface GroupMember {
  _id:             string
  id:              string
  fullName:        string
  email:           string
  profileImageUrl?: string
  year?:           number
  bio?:            string
  isOnline?:       boolean
  lastSeen?:       string
}

export interface DirectChat {
  _id:            string
  organizationId?: string
  participants:   User[]
  lastMessage?:   string
  lastMessageAt?: string
  lastSenderId?:  string
  unreadCount?:   number
  createdAt:      string
  updatedAt:      string
}

export interface DirectChatMessage {
  _id:         string
  chatId:      string
  senderId:    User | string
  recipientId: User | string
  content:     string
  isRead:      boolean
  createdAt:   string
}

// ─── Academic Help ────────────────────────────────────────────────────────────

export type HelpStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'

export interface AcademicHelpRequest {
  _id:            string
  requesterId:    User | string
  organizationId: string
  year:           number
  targetUserId?:  User | string | null
  subject:        string
  topic:          string
  message:        string
  day?:           string
  period?:        number
  sectionCode?:   string
  status:         HelpStatus
  respondedAt?:   string
  requesterSeenAt?: string
  isResolved?:    boolean
  resolvedAt?:    string
  rating?:        'HELPFUL' | 'VERY_HELPFUL'
  createdAt:      string
  updatedAt:      string
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface Notification {
  _id:           string
  type:          string
  title:         string
  body:          string
  actorId?:      User | string
  resourceType?: string
  resourceId?:   string
  isRead:        boolean
  isSecurity:    boolean
  createdAt:     string
}

// ─── API response wrapper ─────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: {
    code:    string
    message: string
    details?: unknown
  }
  meta?: {
    total?:  number
    page?:   number
    limit?:  number
    cursor?: string
  }
}
