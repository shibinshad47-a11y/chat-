export const INDIAN_PHONE_PREFIX = "+91";
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const FULL_INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * Strips non-digits and optional leading 91/0 prefix when pasting,
 * capped at 10 digits for the input field.
 */
export function sanitizeIndianDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    return digits.slice(2, 12);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

export function isValidIndianDigits(digits: string): boolean {
  return INDIAN_MOBILE_REGEX.test(digits);
}

export function toE164Indian(digits: string): string {
  const clean = sanitizeIndianDigits(digits);
  if (!isValidIndianDigits(clean)) {
    throw new Error("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
  }
  return `${INDIAN_PHONE_PREFIX}${clean}`;
}

export function formatIndianPhone(e164: string): string {
  const clean = e164.replace(/^\+91/, "");
  if (clean.length === 10) {
    return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
  }
  return e164;
}

export function buildInviteUrl(origin?: string): string {
  const base =
    origin ||
    (typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL) ||
    "http://localhost:3000";
  return `${base}/login`;
}

export function buildInviteMessage(inviterName?: string, origin?: string): string {
  const url = buildInviteUrl(origin);
  const who = inviterName?.trim() ? `${inviterName.trim()} invited` : "I invited";
  return `${who} you to chat on Chat — a clean, private chat app for India. Join here: ${url}`;
}
