const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { createApp } = require("../../src/app");
const Resume = require("../../src/models/Resume");

async function requestJson(server, method, path, { body, headers = {}, user = "A" } = {}) {
  const addr = server.address();
  const response = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      "x-test-user": user,
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

test("MongoDB integration: readiness, unique partial index, atomic import/duplication idempotency, conflicts & ownership", async () => {
  const uri = process.env.MONGODB_URI;
  assert.ok(uri && uri.trim().length > 0, "MONGODB_URI must be set when running server/tests/mongodb");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const ping = await mongoose.connection.db.admin().ping();
  assert.equal(ping.ok, 1, "MongoDB readiness ping must succeed");

  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();

  const app = createApp({
    silentDiagnostics: true,
    resumeModel: Resume,
    authMiddleware: (req, _res, next) => {
      req.user = { _id: req.headers["x-test-user"] === "B" ? userB : userA };
      next();
    },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    // 1. Verify schema indexes including partial unique idempotency index & list compound index
    await Resume.syncIndexes();
    const indexes = await Resume.collection.indexes();
    const idempIndex = indexes.find(
      (idx) =>
        idx.unique === true &&
        idx.key?.user === 1 &&
        idx.key?.importIdempotencyKey === 1 &&
        idx.partialFilterExpression?.importIdempotencyKey?.$type === "string"
    );
    assert.ok(idempIndex, "Unique partial index { user: 1, importIdempotencyKey: 1 } must exist");

    const listIndex = indexes.find(
      (idx) => idx.key?.user === 1 && idx.key?.updatedAt === -1 && idx.key?._id === -1
    );
    assert.ok(listIndex, "List compound index { user: 1, updatedAt: -1, _id: -1 } must exist");

    // 2. Atomic concurrent import creation with identical Idempotency-Key
    const importKey = `ci_imp_${Date.now()}`;
    const [imp1, imp2] = await Promise.all([
      requestJson(server, "POST", "/api/resumes", {
        user: "A",
        body: { title: "Atomic CI Import", summary: "Built Node.js & Go APIs" },
        headers: { "Idempotency-Key": importKey },
      }),
      requestJson(server, "POST", "/api/resumes", {
        user: "A",
        body: { title: "Atomic CI Import", summary: "Built Node.js & Go APIs" },
        headers: { "Idempotency-Key": importKey },
      }),
    ]);
    assert.deepEqual([imp1.status, imp2.status].sort((a, b) => a - b), [200, 201]);
    assert.equal(imp1.data.resume._id, imp2.data.resume._id);
    const sourceId = imp1.data.resume._id;

    // 3. Mismatched payload with same Idempotency-Key -> 409 IDEMPOTENCY_KEY_CONFLICT; User B same key allowed
    const impMismatch = await requestJson(server, "POST", "/api/resumes", {
      user: "A",
      body: { title: "Mismatched Payload" },
      headers: { "Idempotency-Key": importKey },
    });
    assert.equal(impMismatch.status, 409);
    assert.equal(impMismatch.data.code, "IDEMPOTENCY_KEY_CONFLICT");

    const impUserB = await requestJson(server, "POST", "/api/resumes", {
      user: "B",
      body: { title: "Atomic CI Import", summary: "Built Node.js & Go APIs" },
      headers: { "Idempotency-Key": importKey },
    });
    assert.equal(impUserB.status, 201);
    assert.notEqual(impUserB.data.resume._id, sourceId);

    // 4. Atomic concurrent duplication idempotency + replay after source revision change
    const dupKey = `ci_dup_${Date.now()}`;
    const [dup1, dup2] = await Promise.all([
      requestJson(server, "POST", `/api/resumes/${sourceId}/duplicate`, {
        user: "A",
        body: { expectedRevision: 1 },
        headers: { "Idempotency-Key": dupKey },
      }),
      requestJson(server, "POST", `/api/resumes/${sourceId}/duplicate`, {
        user: "A",
        body: { expectedRevision: 1 },
        headers: { "Idempotency-Key": dupKey },
      }),
    ]);
    assert.deepEqual([dup1.status, dup2.status].sort((a, b) => a - b), [200, 201]);
    assert.equal(dup1.data.resume._id, dup2.data.resume._id);

    // 5. Real atomic PATCH concurrency: two concurrent PATCHes from revision 1 -> one 200 (rev 2), one 409
    const [p1, p2] = await Promise.all([
      requestJson(server, "PATCH", `/api/resumes/${sourceId}`, {
        user: "A",
        body: { baseRevision: 1, title: "Winner Branch A" },
      }),
      requestJson(server, "PATCH", `/api/resumes/${sourceId}`, {
        user: "A",
        body: { baseRevision: 1, title: "Loser Branch B" },
      }),
    ]);
    assert.deepEqual([p1.status, p2.status].sort((a, b) => a - b), [200, 409]);

    // Retrying original duplicate after source reached revision 2 must still return 200 replay!
    const dupReplayPostRev = await requestJson(server, "POST", `/api/resumes/${sourceId}/duplicate`, {
      user: "A",
      body: { expectedRevision: 1 },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(dupReplayPostRev.status, 200);
    assert.equal(dupReplayPostRev.data.idempotentReplay, true);
    assert.equal(dupReplayPostRev.data.resume._id, dup1.data.resume._id);

    // 6. Cross-user ownership enforcement -> 404 across GET, PATCH, DUPLICATE, DELETE
    assert.equal((await requestJson(server, "GET", `/api/resumes/${sourceId}`, { user: "B" })).status, 404);
    assert.equal(
      (await requestJson(server, "PATCH", `/api/resumes/${sourceId}`, {
        user: "B",
        body: { baseRevision: 2, title: "Hijack Attempt" },
      })).status,
      404
    );
    assert.equal((await requestJson(server, "POST", `/api/resumes/${sourceId}/duplicate`, { user: "B" })).status, 404);
    assert.equal((await requestJson(server, "DELETE", `/api/resumes/${sourceId}`, { user: "B" })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await Resume.deleteMany({ user: { $in: [userA, userB] } });
    assert.equal(await Resume.countDocuments({ user: { $in: [userA, userB] } }), 0, "Fixtures cleaned up");
    await mongoose.disconnect();
  }
});
