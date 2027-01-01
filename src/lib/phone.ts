export const INDIAN_PHONE_PREFIX = "+91";
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const FULL_INDIAN_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

export type NormalizedPhoneResult =
  | { isValid: true; digits: string; e164: string; error: null }
  | { isValid: false; digits: string; e164: null; error: string };

/**
 * Strips non-digits and normalizes Indian mobile numbers entered with or without
 * +91, 91, 0091, leading 0, spaces, hyphens, or parentheses.
 */
export function normalizeIndianPhoneInput(raw: string): NormalizedPhoneResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      isValid: false,
      digits: "",
      e164: null,
      error: "Please enter a mobile number.",
    };
  }

  // Reject letters or unexpected characters early
  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      isValid: false,
      digits: "",
      e164: null,
      error: "Phone number should contain digits only (with optional +91 prefix).",
    };
  }

  let digits = trimmed.replace(/\D/g, "");

  if (digits.length === 14 && digits.startsWith("0091")) {
    digits = digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.length > 10 && digits.startsWith("91")) {
    // Reject overly long numbers like 9198765432101
    return {
      isValid: false,
      digits,
      e164: null,
      error: "Enter a valid 10-digit Indian mobile number (with or without +91).",
    };
  }

  if (!INDIAN_MOBILE_REGEX.test(digits)) {
    return {
      isValid: false,
      digits,
      e164: null,
      error: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
    };
  }

  return {
    isValid: true,
    digits,
    e164: `${INDIAN_PHONE_PREFIX}${digits}`,
    error: null,
  };
}

/**
 * Strips non-digits and optional leading 91/0/0091 prefix when pasting/typing,
 * capped at 10 digits for a controlled input field.
 */
export function sanitizeIndianDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length >= 14 && digits.startsWith("0091")) {
    digits = digits.slice(4);
  } else if (digits.length > 10 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianDigits(digits: string): boolean {
  return INDIAN_MOBILE_REGEX.test(digits);
}

export function toE164Indian(input: string): string {
  const result = normalizeIndianPhoneInput(input);
  if (!result.isValid) {
    throw new Error(result.error);
  }
  return result.e164;
}

export function formatIndianPhone(e164: string | null | undefined): string {
  if (!e164) return "";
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
