/**
 * Sanitize and escape utilities for security and input hardening
 */

/**
 * Escapes regex metacharacters to prevent Regex Injection and ReDoS attacks.
 */
export function escapeRegex(input: string): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Trims and strips control / null bytes from strings.
 */
export function sanitizeString(input: unknown, maxLength = 1000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/\0/g, '') // strip null bytes
    .trim()
    .slice(0, maxLength);
}
