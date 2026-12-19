const mongoose = require("mongoose");
const User = require("../src/models/User");

/**
 * Safely backfill structural auth defaults on legacy user documents without
 * falsely marking legacy email addresses as verified.
 *
 * Never sets `emailVerified: true`; users missing `emailVerified` remain in
 * `verificationStatus: "unknown"` until they complete email verification.
 */
async function migrateAuthUsers({ UserModel = User } = {}) {
  const tokenVersionRes = await UserModel.updateMany(
    { tokenVersion: { $exists: false } },
    { $set: { tokenVersion: 0 } }
  );

  const hasPasswordTrueRes = await UserModel.updateMany(
    {
      hasLocalPassword: { $exists: false },
      password: { $type: "string", $ne: "" },
    },
    { $set: { hasLocalPassword: true } }
  );

  const hasPasswordFalseRes = await UserModel.updateMany(
    {
      hasLocalPassword: { $exists: false },
      $or: [{ password: { $exists: false } }, { password: null }, { password: "" }],
    },
    { $set: { hasLocalPassword: false } }
  );

  if (typeof UserModel.syncIndexes === "function") {
    await UserModel.syncIndexes();
  }

  return {
    tokenVersionBackfilled: tokenVersionRes?.modifiedCount || 0,
    hasLocalPasswordTrueBackfilled: hasPasswordTrueRes?.modifiedCount || 0,
    hasLocalPasswordFalseBackfilled: hasPasswordFalseRes?.modifiedCount || 0,
  };
}

if (require.main === module) {
  require("dotenv").config();
  (async () => {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      console.error("MONGODB_URI is required to run migration.");
      process.exit(1);
    }
    try {
      await mongoose.connect(uri);
      const result = await migrateAuthUsers();
      console.log("Auth user migration completed:", result);
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error("Auth user migration failed:", err?.name || "Error");
      try {
        await mongoose.disconnect();
      } catch {
        // ignore disconnect failure
      }
      process.exit(1);
    }
  })();
}

module.exports = {
  migrateAuthUsers,
};
