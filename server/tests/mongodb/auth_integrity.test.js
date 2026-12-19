const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("../../src/models/User");
const authController = require("../../src/controllers/authController");
const emailService = require("../../src/services/emailService");
const { migrateAuthUsers } = require("../../scripts/migrateAuthUsers");

const MONGODB_URI = process.env.MONGODB_URI;

test(
  "MongoDB auth integrity: partial unique googleSub index, concurrent atomic token consume & non-verifying migration",
  { skip: !MONGODB_URI && "MONGODB_URI not set; skipping MongoDB auth integration test" },
  async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "mongo_auth_test_secret_123456";
    const testDbSuffix = `auth_${Date.now()}`;

    await mongoose.connect(MONGODB_URI);
    await User.syncIndexes();

    const cleanupEmails = [
      `${testDbSuffix}_local1@example.com`,
      `${testDbSuffix}_local2@example.com`,
      `${testDbSuffix}_race@example.com`,
      `${testDbSuffix}_legacy@example.com`,
    ];

    const sentEmails = [];
    emailService.setEmailTransportOverride({
      sendMail: async (msg) => {
        sentEmails.push(msg);
        return { messageId: `mongo-${sentEmails.length}` };
      },
    });

    try {
      const hash = await bcrypt.hash("MongoPass123!", 10);

      // 1. Multiple local users without googleSub must not collide on partial unique index
      const u1 = await User.create({
        name: "Local One",
        email: cleanupEmails[0],
        password: hash,
        hasLocalPassword: true,
        emailVerified: true,
      });
      const u2 = await User.create({
        name: "Local Two",
        email: cleanupEmails[1],
        password: hash,
        hasLocalPassword: true,
        emailVerified: true,
      });
      assert.ok(u1._id && u2._id);

      // Duplicate googleSub strings MUST fail with 11000
      await User.findByIdAndUpdate(u1._id, { $set: { googleSub: `${testDbSuffix}_sub` } });
      await assert.rejects(
        () => User.findByIdAndUpdate(u2._id, { $set: { googleSub: `${testDbSuffix}_sub` } }),
        (err) => err?.code === 11000
      );

      // 2. Concurrent single-use email verification against real MongoDB
      const regRes = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      await authController.register(
        { body: { name: "Race User", email: cleanupEmails[2], password: "RacePassword1!" } },
        regRes
      );
      assert.equal(regRes.statusCode, 202);
      const token = String(sentEmails[0].text).match(/token=([a-f0-9]+)/i)[1];

      const resA = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      const resB = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      await Promise.all([
        authController.verifyEmail({ body: { token, password: "RacePassword1!" } }, resA),
        authController.verifyEmail({ body: { token, password: "RacePassword1!" } }, resB),
      ]);
      const statuses = [resA.statusCode, resB.statusCode].sort();
      assert.deepEqual(statuses, [200, 400]);

      // 3. Raw legacy document migration preserves missing emailVerified (never marks verified!)
      await User.collection.insertOne({
        name: "Legacy Raw",
        email: cleanupEmails[3],
        password: hash,
      });
      await migrateAuthUsers({ UserModel: User });
      const migratedLegacy = await User.findOne({ email: cleanupEmails[3] }).lean();
      assert.equal(migratedLegacy.tokenVersion, 0);
      assert.equal(migratedLegacy.hasLocalPassword, true);
      assert.equal(migratedLegacy.emailVerified, undefined);
    } finally {
      emailService.resetEmailTransportOverride();
      await User.deleteMany({ email: { $in: cleanupEmails } });
      await mongoose.disconnect();
    }
  }
);
