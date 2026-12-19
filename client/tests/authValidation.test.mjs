import test from "node:test";
import assert from "node:assert/strict";

import {
  BCRYPT_MAX_BYTES,
  MIN_PASSWORD_LENGTH,
  evaluatePasswordStrength,
  formatAuthError,
  getUtf8ByteLength,
  isValidEmailFormat,
  validateNewPassword,
} from "../src/utils/authValidation.js";

test("isValidEmailFormat validates clean emails and rejects malformed ones", () => {
  assert.equal(isValidEmailFormat("alice.dev@example.com"), true);
  assert.equal(isValidEmailFormat("  BOB@sub.domain.org "), true);
  assert.equal(isValidEmailFormat("not-an-email"), false);
  assert.equal(isValidEmailFormat("missing@tld"), false);
  assert.equal(isValidEmailFormat(""), false);
});

test("validateNewPassword and evaluatePasswordStrength enforce 6-char min and 72-byte UTF-8 ceiling", () => {
  assert.equal(validateNewPassword(""), "Password is required.");
  assert.equal(
    validateNewPassword("12345"),
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
  );
  assert.equal(validateNewPassword("Valid1!"), "");

  const asciiTooLong = "A".repeat(BCRYPT_MAX_BYTES + 1);
  assert.equal(
    validateNewPassword(asciiTooLong),
    `Password must not exceed ${BCRYPT_MAX_BYTES} bytes.`
  );

  const emojiTooLong = "🔒".repeat(19); // 19 * 4 = 76 UTF-8 bytes
  assert.equal(getUtf8ByteLength(emojiTooLong), 76);
  assert.equal(
    validateNewPassword(emojiTooLong),
    `Password must not exceed ${BCRYPT_MAX_BYTES} bytes.`
  );

  const strength = evaluatePasswordStrength("StrongPass#2026");
  assert.equal(strength.exceedsMaxBytes, false);
  assert.equal(strength.score >= 3, true);
});

test("formatAuthError extracts server message cleanly without throwing on malformed objects", () => {
  assert.equal(
    formatAuthError({ response: { data: { message: "Custom server error" } } }, "Fallback"),
    "Custom server error"
  );
  assert.equal(formatAuthError(null, "Fallback message"), "Fallback message");
});
