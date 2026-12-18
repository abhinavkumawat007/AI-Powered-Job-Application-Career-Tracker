const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { createApp } = require("../src/app");
const Resume = require("../src/models/Resume");

/**
 * In-memory atomic Resume store supporting search/sort/collation/projection,
 * atomic { _id, user, revision } CAS updates, and { user, importIdempotencyKey }
 * partial unique index enforcement for concurrent duplication tests.
 */
function createPhase29ResumeStore() {
  const store = new Map();
  let seq = 0;
  let forceDuplicateRaceOnce = false;

  const clone = (val) => structuredClone(val);

  class QueryChain {
    constructor(execFn) {
      this._exec = execFn;
      this._sortSpec = null;
      this._collation = null;
      this._skip = 0;
      this._limit = null;
    }
    select() {
      return this;
    }
    collation(col) {
      this._collation = col;
      return this;
    }
    sort(spec) {
      this._sortSpec = spec;
      return this;
    }
    skip(n) {
      this._skip = n;
      return this;
    }
    limit(n) {
      this._limit = n;
      return this;
    }
    lean() {
      return this;
    }
    then(resolve, reject) {
      return Promise.resolve()
        .then(() =>
          this._exec({
            sortSpec: this._sortSpec,
            collation: this._collation,
            skip: this._skip,
            limit: this._limit,
          })
        )
        .then(resolve, reject);
    }
  }

  const matchesFilter = (doc, filter = {}) => {
    if (filter._id !== undefined && String(doc._id) !== String(filter._id)) return false;
    if (filter.user !== undefined && String(doc.user) !== String(filter.user)) return false;
    if (filter.importIdempotencyKey !== undefined && doc.importIdempotencyKey !== filter.importIdempotencyKey) {
      return false;
    }
    if (filter.title instanceof RegExp) {
      if (!filter.title.test(doc.title || "")) return false;
    }
    return true;
  };

  const Model = {
    store,
    setForceDuplicateRaceOnce(flag) {
      forceDuplicateRaceOnce = Boolean(flag);
    },
    async create(docData) {
      if (docData.importIdempotencyKey) {
        const dup = [...store.values()].find(
          (r) =>
            String(r.user) === String(docData.user) &&
            r.importIdempotencyKey === docData.importIdempotencyKey
        );
        if (dup) {
          const err = new Error("E11000 duplicate key error collection: resumes index: user_1_importIdempotencyKey_1");
          err.code = 11000;
          throw err;
        }
      }
      seq += 1;
      const now = docData.createdAt ? new Date(docData.createdAt) : new Date(1700000000000 + seq * 1000);
      const id = new mongoose.Types.ObjectId().toString();
      const record = {
        ...clone(docData),
        _id: id,
        user: String(docData.user),
        revision: docData.revision ?? 1,
        createdAt: now.toISOString(),
        updatedAt: (docData.updatedAt ? new Date(docData.updatedAt) : now).toISOString(),
        __v: 0,
      };
      store.set(id, record);
      return clone(record);
    },

    find(filter = {}) {
      return new QueryChain(({ sortSpec, collation, skip, limit }) => {
        let rows = [...store.values()].filter((doc) => matchesFilter(doc, filter));
        if (sortSpec) {
          const compareStrings = (a, b) => {
            const va = String(a || "");
            const vb = String(b || "");
            if (collation?.strength === 2) {
              return va.toLowerCase().localeCompare(vb.toLowerCase(), "en");
            }
            return va < vb ? -1 : va > vb ? 1 : 0;
          };
          rows.sort((a, b) => {
            if (sortSpec.title) {
              const cmp = compareStrings(a.title, b.title) * (sortSpec.title === 1 ? 1 : -1);
              if (cmp !== 0) return cmp;
            }
            if (sortSpec.updatedAt) {
              const diff =
                (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) *
                (sortSpec.updatedAt === 1 ? 1 : -1);
              if (diff !== 0) return diff;
            }
            if (sortSpec.createdAt) {
              const diff =
                (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
                (sortSpec.createdAt === 1 ? 1 : -1);
              if (diff !== 0) return diff;
            }
            if (sortSpec._id) {
              if (a._id !== b._id) {
                return (a._id > b._id ? 1 : -1) * (sortSpec._id === 1 ? 1 : -1);
              }
            }
            return 0;
          });
        }
        rows = rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined);
        return rows.map(clone);
      });
    },

    async countDocuments(filter = {}) {
      return [...store.values()].filter((doc) => matchesFilter(doc, filter)).length;
    },

    findOne(filter = {}) {
      return new QueryChain(() => {
        if (
          forceDuplicateRaceOnce &&
          filter.importIdempotencyKey !== undefined &&
          filter._id === undefined
        ) {
          forceDuplicateRaceOnce = false;
          return null;
        }
        const match = [...store.values()].find((doc) => matchesFilter(doc, filter));
        return match ? clone(match) : null;
      });
    },

    findOneAndUpdate(filter, update) {
      return new QueryChain(() => {
        const doc = store.get(String(filter._id));
        if (!doc) return null;
        if (filter.user && String(doc.user) !== String(filter.user)) return null;
        if (filter.revision !== undefined && doc.revision !== filter.revision) return null;
        seq += 1;
        const next = {
          ...clone(doc),
          ...(update.$set ? clone(update.$set) : {}),
          revision: doc.revision + (update.$inc?.revision || 0),
          updatedAt: new Date(1700000000000 + seq * 1000).toISOString(),
        };
        store.set(String(filter._id), next);
        return clone(next);
      });
    },

    findOneAndDelete(filter) {
      return new QueryChain(() => {
        const doc = store.get(String(filter._id));
        if (!doc) return null;
        if (filter.user && String(doc.user) !== String(filter.user)) return null;
        store.delete(String(filter._id));
        return clone(doc);
      });
    },
  };

  return Model;
}

function startHarness() {
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();
  const ResumeModel = createPhase29ResumeStore();
  const app = createApp({
    silentDiagnostics: true,
    resumeModel: ResumeModel,
    authMiddleware: (req, _res, next) => {
      const headerUser = req.headers["x-test-user"];
      req.user = { _id: headerUser === "B" ? userB : userA };
      next();
    },
  });

  const server = http.createServer(app);
  return { server, userA, userB, ResumeModel };
}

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
  const data = await response.json();
  return { status: response.status, data };
}

test("Phase 2.9: server-side search escapes regex, sorts across all owned resumes, paginates deterministically & returns metadata only", async () => {
  const { server, ResumeModel } = startHarness();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    await ResumeModel.create({
      user: "other",
      title: "Senior Node.js (2025) - Someone Else",
    });

    const userId = (await requestJson(server, "POST", "/api/resumes", {
      body: { title: "zetaBackend (Node.js) v1" },
    })).data.resume;

    // Seed directly with explicit timestamps to test all sort modes & cross-page matching
    const owner = ResumeModel.store.get(userId._id).user;
    ResumeModel.store.clear();

    await ResumeModel.create({
      user: owner,
      title: "alpha Backend",
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-05T10:00:00.000Z",
      summary: "Alpha summary should not leak in list",
      personalInfo: { fullName: "Private Name" },
    });
    await ResumeModel.create({
      user: owner,
      title: "Beta C++ [Core]",
      createdAt: "2026-01-03T10:00:00.000Z",
      updatedAt: "2026-01-03T10:00:00.000Z",
    });
    await ResumeModel.create({
      user: owner,
      title: "gamma C++ Engineer",
      createdAt: "2026-01-02T10:00:00.000Z",
      updatedAt: "2026-01-10T10:00:00.000Z",
    });

    // Reject unsupported sort & invalid search length / type
    const badSort = await requestJson(server, "GET", "/api/resumes?sort=arbitrary_field");
    assert.equal(badSort.status, 400);

    const longSearch = "x".repeat(101);
    const badSearch = await requestJson(server, "GET", `/api/resumes?search=${longSearch}`);
    assert.equal(badSearch.status, 400);

    // Search with regex metacharacters (`C++ [Core]`) matches literal title safely across all resumes before pagination
    const q = encodeURIComponent("C++ [Core]");
    const literalMatch = await requestJson(server, "GET", `/api/resumes?search=${q}&limit=1&page=1`);
    assert.equal(literalMatch.status, 200);
    assert.equal(literalMatch.data.pagination.total, 1);
    assert.equal(literalMatch.data.resumes[0].title, "Beta C++ [Core]");
    assert.equal(literalMatch.data.resumes[0].summary, undefined);
    assert.equal(literalMatch.data.resumes[0].personalInfo, undefined);

    // Case-insensitive alphabetical title_asc sorting across pages
    const page1 = await requestJson(server, "GET", "/api/resumes?sort=title_asc&limit=2&page=1");
    const page2 = await requestJson(server, "GET", "/api/resumes?sort=title_asc&limit=2&page=2");
    assert.deepEqual(
      [...page1.data.resumes.map((r) => r.title), ...page2.data.resumes.map((r) => r.title)],
      ["alpha Backend", "Beta C++ [Core]", "gamma C++ Engineer"]
    );

    // Created ascending order
    const createdAsc = await requestJson(server, "GET", "/api/resumes?sort=created_asc&limit=10");
    assert.deepEqual(
      createdAsc.data.resumes.map((r) => r.title),
      ["alpha Backend", "gamma C++ Engineer", "Beta C++ [Core]"]
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Phase 2.9: POST /api/resumes/:id/duplicate preserves hidden sections & nested IDs, checks ownership & expectedRevision, and isolates edits", async () => {
  const { server } = startHarness();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const createRes = await requestJson(server, "POST", "/api/resumes", {
      body: {
        title: "Full Stack Architect",
        personalInfo: {
          fullName: "Neha Rao",
          email: "neha@example.com",
          additionalLinks: [{ id: "lnk_1001", label: "Blog", url: "https://example.com" }],
        },
        experience: [
          {
            id: "exp_1001",
            organization: "Acme Corp",
            role: "Engineer",
            employmentType: "Full-time",
            bullets: ["Built C++ & Node.js service cleanly"],
          },
        ],
        sectionMeta: {
          order: ["experience", "summary", "education", "technicalSkills", "projects", "certifications", "achievements", "languages"],
          hiddenSections: ["experience"],
          customTitles: { experience: "Industry Work" },
        },
        templateSettings: { pageSize: "LETTER", fontSize: 11, marginPreset: "compact" },
      },
      headers: { "Idempotency-Key": "import_src_key_123456" },
    });
    assert.equal(createRes.status, 201);
    const source = createRes.data.resume;

    // Cross-user attempt -> 404
    const crossUserDup = await requestJson(server, "POST", `/api/resumes/${source._id}/duplicate`, {
      user: "B",
    });
    assert.equal(crossUserDup.status, 404);

    // Stale expectedRevision -> 409 REVISION_CONFLICT
    const staleDup = await requestJson(server, "POST", `/api/resumes/${source._id}/duplicate`, {
      body: { expectedRevision: 99 },
    });
    assert.equal(staleDup.status, 409);
    assert.equal(staleDup.data.code, "REVISION_CONFLICT");

    // Matching expectedRevision -> 201 independent deep copy
    const dupRes = await requestJson(server, "POST", `/api/resumes/${source._id}/duplicate`, {
      body: { expectedRevision: source.revision },
    });
    assert.equal(dupRes.status, 201);
    const copy = dupRes.data.resume;
    assert.notEqual(copy._id, source._id);
    assert.equal(copy.revision, 1);
    assert.equal(copy.title, "Full Stack Architect (Copy)");
    assert.equal(copy.personalInfo.fullName, "Neha Rao");
    assert.equal(copy.personalInfo.additionalLinks[0].id, "lnk_1001");
    assert.equal(copy.experience[0].id, "exp_1001");
    assert.deepEqual(copy.sectionMeta.hiddenSections, ["experience"]);
    assert.equal(copy.sectionMeta.customTitles.experience, "Industry Work");
    assert.equal(copy.templateSettings.pageSize, "LETTER");
    assert.equal(copy.templateSettings.fontSize, 11);

    // Mutate copy and confirm original remains unchanged; verify rename validation & 409 conflict
    const invalidRename = await requestJson(server, "PATCH", `/api/resumes/${copy._id}`, {
      body: { baseRevision: 1, title: "X".repeat(121) },
    });
    assert.equal(invalidRename.status, 400);

    const patchCopy = await requestJson(server, "PATCH", `/api/resumes/${copy._id}`, {
      body: { baseRevision: 1, title: "Independent Copy v2", summary: "Updated only on copy" },
    });
    assert.equal(patchCopy.status, 200);
    assert.equal(patchCopy.data.resume.revision, 2);

    const staleRename = await requestJson(server, "PATCH", `/api/resumes/${copy._id}`, {
      body: { baseRevision: 1, title: "Stale Rename" },
    });
    assert.equal(staleRename.status, 409);
    assert.equal(staleRename.data.code, "REVISION_CONFLICT");

    const checkOrig = await requestJson(server, "GET", `/api/resumes/${source._id}`);
    assert.equal(checkOrig.data.resume.title, "Full Stack Architect");
    assert.equal(checkOrig.data.resume.summary, "");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Phase 2.9: duplicate Idempotency-Key survives source revision change & deletion, handles races, rejects 409 mismatch, and isolates users", async () => {
  const { server, ResumeModel } = startHarness();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const srcA = (
      await requestJson(server, "POST", "/api/resumes", {
        user: "A",
        body: { title: "Source A" },
      })
    ).data.resume;
    const srcB = (
      await requestJson(server, "POST", "/api/resumes", {
        user: "B",
        body: { title: "Source B" },
      })
    ).data.resume;

    const dupKey = "dup_retry_key_99887766";

    // Initial duplicate call
    const first = await requestJson(server, "POST", `/api/resumes/${srcA._id}/duplicate`, {
      user: "A",
      body: { expectedRevision: 1 },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(first.status, 201);
    const createdCopyId = first.data.resume._id;

    // Cross-user same key must succeed independently for User B
    const userBDup = await requestJson(server, "POST", `/api/resumes/${srcB._id}/duplicate`, {
      user: "B",
      body: { expectedRevision: 1 },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(userBDup.status, 201);
    assert.notEqual(userBDup.data.resume._id, createdCopyId);

    // Mutate source A to rev 2
    const patchedSrc = await requestJson(server, "PATCH", `/api/resumes/${srcA._id}`, {
      user: "A",
      body: { baseRevision: 1, title: "Source A Revised" },
    });
    assert.equal(patchedSrc.status, 200);

    // Retry original duplicate request EVEN AFTER source revision increased -> 200 replay!
    const replayAfterEdit = await requestJson(server, "POST", `/api/resumes/${srcA._id}/duplicate`, {
      user: "A",
      body: { expectedRevision: 1 },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(replayAfterEdit.status, 200);
    assert.equal(replayAfterEdit.data.idempotentReplay, true);
    assert.equal(replayAfterEdit.data.resume._id, createdCopyId);

    // Delete source A completely
    const delRes = await requestJson(server, "DELETE", `/api/resumes/${srcA._id}`, { user: "A" });
    assert.equal(delRes.status, 200);

    // Retry original duplicate request EVEN AFTER source deletion -> 200 replay!
    const replayAfterDelete = await requestJson(server, "POST", `/api/resumes/${srcA._id}/duplicate`, {
      user: "A",
      body: { expectedRevision: 1 },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(replayAfterDelete.status, 200);
    assert.equal(replayAfterDelete.data.idempotentReplay, true);
    assert.equal(replayAfterDelete.data.resume._id, createdCopyId);

    // Reuse same key with different title/payload -> 409 IDEMPOTENCY_KEY_CONFLICT
    const mismatch = await requestJson(server, "POST", `/api/resumes/${srcA._id}/duplicate`, {
      user: "A",
      body: { expectedRevision: 1, title: "Different Title" },
      headers: { "Idempotency-Key": dupKey },
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.data.code, "IDEMPOTENCY_KEY_CONFLICT");

    // Atomic 11000 race condition during simultaneous duplicate creation
    const freshCopyRes = await requestJson(server, "POST", `/api/resumes/${createdCopyId}/duplicate`, {
      user: "A",
      headers: { "Idempotency-Key": "concurrent_dup_key_123" },
    });
    assert.equal(freshCopyRes.status, 201);

    ResumeModel.setForceDuplicateRaceOnce(true);
    const raceReplay = await requestJson(server, "POST", `/api/resumes/${createdCopyId}/duplicate`, {
      user: "A",
      headers: { "Idempotency-Key": "concurrent_dup_key_123" },
    });
    assert.equal(raceReplay.status, 200);
    assert.equal(raceReplay.data.idempotentReplay, true);
    assert.equal(raceReplay.data.resume._id, freshCopyRes.data.resume._id);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
