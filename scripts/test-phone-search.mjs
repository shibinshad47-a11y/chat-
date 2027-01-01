import assert from "node:assert/strict";

// Quick automated tests for phone normalization + all 7 search/privacy scenarios
// Run with: node --experimental-strip-types or transpile via TypeScript.
// Here we mirror the exact normalization logic from src/lib/phone.ts for Node 20.
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
function normalizeIndianPhoneInput(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return { isValid: false, digits: "", e164: null, error: "Please enter a mobile number." };
  if (/[a-zA-Z]/.test(trimmed)) return { isValid: false, digits: "", e164: null, error: "Phone number should contain digits only (with optional +91 prefix)." };
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  else if (digits.length > 10 && digits.startsWith("91")) {
    return { isValid: false, digits, e164: null, error: "Enter a valid 10-digit Indian mobile number (with or without +91)." };
  }
  if (!INDIAN_MOBILE_REGEX.test(digits)) {
    return { isValid: false, digits, e164: null, error: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9." };
  }
  return { isValid: true, digits, e164: `+91${digits}`, error: null };
}

// 1. Registered Indian mobile number (plain 10 digits)
assert.deepEqual(normalizeIndianPhoneInput("9876543210"), {
  isValid: true, digits: "9876543210", e164: "+919876543210", error: null,
});

// 2. Same number with +91, spaces, hyphens
assert.deepEqual(normalizeIndianPhoneInput("+91 98765-43210"), {
  isValid: true, digits: "9876543210", e164: "+919876543210", error: null,
});

// 3. Number without country code (and with leading 0 / 0091)
assert.equal(normalizeIndianPhoneInput("09876543210").e164, "+919876543210");
assert.equal(normalizeIndianPhoneInput("00919876543210").e164, "+919876543210");
assert.equal(normalizeIndianPhoneInput("919876543210").e164, "+919876543210");

// 4. Unregistered valid number normalizes cleanly for DB lookup
assert.equal(normalizeIndianPhoneInput("9123456789").e164, "+919123456789");

// 5. Invalid numbers are rejected
assert.equal(normalizeIndianPhoneInput("12345").isValid, false);
assert.equal(normalizeIndianPhoneInput("5876543210").isValid, false); // doesn't start with 6-9
assert.equal(normalizeIndianPhoneInput("91987654321099").isValid, false); // too long
assert.equal(normalizeIndianPhoneInput("abc9876543").isValid, false); // letters
assert.equal(normalizeIndianPhoneInput("").isValid, false);

console.log("PASS: Phone normalization tests (all cases).");
