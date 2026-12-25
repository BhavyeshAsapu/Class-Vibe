/**
 * Message content moderation utility
 * Detects links, personal contact info, and potentially unsafe content
 * 
 * IMPORTANT: Moderation rules are enforced SERVER-SIDE only.
 * Never expose the exact rules to clients.
 */

// URL detection patterns
const URL_PATTERNS = [
  // Standard HTTP(S) URLs
  /https?:\/\/[^\s<>"']+/gi,
  // WWW URLs without protocol
  /\bwww\.[a-zA-Z0-9][-a-zA-Z0-9]{0,62}\.[a-zA-Z]{2,}(?:\/[^\s]*)?\b/gi,
  // IP-based URLs
  /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/[^\s]*)?\b/gi,
  // Obfuscated URLs (spaces/dots replaced)
  /\b[a-zA-Z0-9][-a-zA-Z0-9]*(?:\s*\[\s*\.\s*\]\s*|\s*\(\s*\.\s*\)\s*|\s*dot\s*)[a-zA-Z]{2,}\b/gi,
];

// Messaging platform link patterns
const MESSAGING_PATTERNS = [
  /t\.me\/[^\s]+/gi,
  /telegram\.me\/[^\s]+/gi,
  /wa\.me\/[^\s]+/gi,
  /api\.whatsapp\.com\/[^\s]+/gi,
  /discord\.(gg|com\/invite)\/[^\s]+/gi,
  /instagram\.com\/[^\s]+/gi,
  /twitter\.com\/[^\s]+/gi,
  /x\.com\/[^\s]+/gi,
  /facebook\.com\/[^\s]+/gi,
  /snapchat\.com\/[^\s]+/gi,
  /tiktok\.com\/@[^\s]+/gi,
  /linkedin\.com\/[^\s]+/gi,
];

// Phone number patterns (various formats)
const PHONE_PATTERNS = [
  /(?:^|\s)(?:\+?(?:91|0)[\s-]?)?[6-9]\d{9}(?:\s|$)/g, // Indian mobile
  /(?:^|\s)\+?(?:1|44|91|61|81)[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?:\s|$)/g, // International
  /(?:^|\s)(?:\+?\d[\s.-]?){10,14}(?:\s|$)/g, // Generic long number
];

// Personal email (non-org email shared in chat)
const PERSONAL_EMAIL_PATTERNS = [
  /[a-zA-Z0-9._%+-]+@(?:gmail|yahoo|hotmail|outlook|protonmail|icloud|live|msn)\.(?:com|co\.in|net|org)/gi,
];

// Social media handle patterns
const SOCIAL_HANDLE_PATTERNS = [
  /(?:^|\s)@[a-zA-Z0-9_.]{3,30}(?:\s|$)/g, // Generic @handle
  /(?:my\s+)?(?:telegram|whatsapp|snap|insta|instagram|fb|discord)\s*(?:is|:)\s*[@]?[a-zA-Z0-9_.]+/gi,
];

export interface ContentAnalysisResult {
  isBlocked: boolean;
  violations: ContentViolation[];
  severity: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface ContentViolation {
  type: 'URL' | 'MESSAGING_LINK' | 'PHONE_NUMBER' | 'PERSONAL_EMAIL' | 'SOCIAL_HANDLE';
  description: string;
  // Never expose the matched content to the user in the violation description
}

export function analyzeMessageContent(content: string): ContentAnalysisResult {
  const violations: ContentViolation[] = [];

  // Check for URLs
  for (const pattern of URL_PATTERNS) {
    pattern.lastIndex = 0; // Reset regex state
    if (pattern.test(content)) {
      violations.push({
        type: 'URL',
        description: 'Links are not permitted in this chat',
      });
      break; // Only report once per category
    }
  }

  // Check for messaging platform links
  for (const pattern of MESSAGING_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) {
      violations.push({
        type: 'MESSAGING_LINK',
        description: 'External messaging platform links are not permitted',
      });
      break;
    }
  }

  // Check for phone numbers (only flag strong matches to avoid false positives)
  for (const pattern of PHONE_PATTERNS) {
    pattern.lastIndex = 0;
    const matches = content.match(pattern);
    if (matches && matches.length > 0) {
      // Avoid false positives: check if it looks like a real phone number
      const cleanMatch = matches[0].replace(/[\s.-]/g, '');
      if (cleanMatch.replace(/\D/g, '').length >= 10) {
        violations.push({
          type: 'PHONE_NUMBER',
          description: 'Phone numbers should not be shared in public chats',
        });
        break;
      }
    }
  }

  // Check for personal email addresses
  for (const pattern of PERSONAL_EMAIL_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) {
      violations.push({
        type: 'PERSONAL_EMAIL',
        description: 'Personal email addresses should not be shared in chats',
      });
      break;
    }
  }

  // Check for social handles (with context — just @handle alone is less suspicious)
  for (const pattern of SOCIAL_HANDLE_PATTERNS) {
    pattern.lastIndex = 0;
    // Only flag if combined with social platform mention
    if (pattern.test(content) && /telegram|whatsapp|snap|insta|instagram|fb|discord/i.test(content)) {
      violations.push({
        type: 'SOCIAL_HANDLE',
        description: 'Sharing social media handles is not permitted',
      });
      break;
    }
  }

  // Determine severity
  let severity: ContentAnalysisResult['severity'] = 'NONE';
  if (violations.length > 0) {
    const hasHigh = violations.some(
      (v) =>
        v.type === 'MESSAGING_LINK' ||
        v.type === 'URL' ||
        v.type === 'PHONE_NUMBER'
    );
    severity = hasHigh ? 'HIGH' : 'MEDIUM';
  }

  return {
    isBlocked: violations.length > 0,
    violations,
    severity,
  };
}

/**
 * Sanitize message content — remove detected violations
 * Returns sanitized content and whether it was modified
 */
export function sanitizeMessageContent(content: string): {
  sanitized: string;
  wasModified: boolean;
} {
  let sanitized = content;
  let wasModified = false;

  // Remove URLs
  for (const pattern of URL_PATTERNS) {
    pattern.lastIndex = 0;
    const newContent = sanitized.replace(pattern, '[link removed]');
    if (newContent !== sanitized) {
      sanitized = newContent;
      wasModified = true;
    }
  }

  // Remove messaging links
  for (const pattern of MESSAGING_PATTERNS) {
    pattern.lastIndex = 0;
    const newContent = sanitized.replace(pattern, '[link removed]');
    if (newContent !== sanitized) {
      sanitized = newContent;
      wasModified = true;
    }
  }

  return { sanitized, wasModified };
}

/**
 * Check password strength
 */
export function validatePasswordStrength(password: string): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }
  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
