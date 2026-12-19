export const MIN_PASSWORD_LENGTH = 6;
export const BCRYPT_MAX_BYTES = 72;
export const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getUtf8ByteLength(value) {
  if (typeof value !== "string") return 0;
  return new TextEncoder().encode(value).length;
}

export function isValidEmailFormat(email) {
  return typeof email === "string" && BASIC_EMAIL_REGEX.test(email.trim());
}

export function validateNewPassword(password) {
  if (typeof password !== "string" || !password) {
    return "Password is required.";
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (getUtf8ByteLength(password) > BCRYPT_MAX_BYTES) {
    return `Password must not exceed ${BCRYPT_MAX_BYTES} bytes.`;
  }
  return "";
}

export function evaluatePasswordStrength(password) {
  if (typeof password !== "string" || !password) {
    return {
      score: 0,
      label: "Empty",
      bytes: 0,
      exceedsMaxBytes: false,
      meetsMinLength: false,
      hasLetterAndNumber: false,
      hasSpecialOrMixedCase: false,
    };
  }

  const bytes = getUtf8ByteLength(password);
  const meetsMinLength = password.length >= MIN_PASSWORD_LENGTH;
  const exceedsMaxBytes = bytes > BCRYPT_MAX_BYTES;
  const hasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const hasSpecialOrMixedCase =
    (/[a-z]/.test(password) && /[A-Z]/.test(password)) ||
    /[^A-Za-z0-9]/.test(password);

  let score = 0;
  if (meetsMinLength) score += 1;
  if (password.length >= 10) score += 1;
  if (hasLetterAndNumber) score += 1;
  if (hasSpecialOrMixedCase) score += 1;

  const labels = ["Too short", "Fair", "Good", "Strong", "Very strong"];

  return {
    score,
    label: exceedsMaxBytes ? "Too long (>72 bytes)" : labels[score] || "Fair",
    bytes,
    exceedsMaxBytes,
    meetsMinLength,
    hasLetterAndNumber,
    hasSpecialOrMixedCase,
  };
}

export function formatAuthError(error, fallbackMessage) {
  const data = error?.response?.data;
  if (data?.message && typeof data.message === "string") {
    return data.message;
  }
  return fallbackMessage || "Something went wrong. Please try again.";
}
