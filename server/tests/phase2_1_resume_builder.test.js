const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const { createApp } = require("../src/app");
const Resume = require("../src/models/Resume");

/**
 * In-memory atomic Resume model mock preserving Mongoose query chaining,
 * atomic { _id, user, revision } CAS updates, and deterministic sorting
 * without requiring an external MongoDB daemon in CI.
 */
function createInMemoryResumeStore() {
  const store = new Map();
  let seq = 0;

  const clone = (val) => structuredClone(val);

  class InMemoryQuery {
    constructor(execFn) {
      this._exec = execFn;
      this._sortSpec = null;
      this._skip = 0;
      this._limit = null;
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
    select() {
      return this;
    }
    lean() {
      return this;
    }
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => this._exec({ sortSpec: this._sortSpec, skip: this._skip, limit: this._limit }))
        .then(resolve, reject);
    }
  }

  const Model = {
    store,
    async create(docData) {
      seq += 1;
      const now = docData.createdAt ? new Date(docData.createdAt) : new Date(Date.now() + seq);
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
      return new InMemoryQuery(({ sortSpec, skip, limit }) => {
        let rows = [...store.values()].filter(
          (doc) => !filter.user || String(doc.user) === String(filter.user)
        );
        if (sortSpec) {
          rows.sort((a, b) => {
            if (sortSpec.updatedAt) {
              const diff =
                (new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()) *
                (sortSpec.updatedAt === -1 ? 1 : -1);
              if (diff !== 0) return diff;
            }
            if (sortSpec._id) {
              if (b._id !== a._id) {
                return (b._id > a._id ? 1 : -1) * (sortSpec._id === -1 ? 1 : -1);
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
      return [...store.values()].filter(
        (doc) => !filter.user || String(doc.user) === String(filter.user)
      ).length;
    },

    findOne(filter = {}) {
      return new InMemoryQuery(() => {
        const doc = store.get(String(filter._id));
        if (!doc) return null;
        if (filter.user && String(doc.user) !== String(filter.user)) return null;
        return clone(doc);
      });
    },

    findOneAndUpdate(filter, update) {
      return new InMemoryQuery(() => {
        const doc = store.get(String(filter._id));
        if (!doc) return null;
        if (filter.user && String(doc.user) !== String(filter.user)) return null;
        if (filter.revision !== undefined && doc.revision !== filter.revision) {
          return null;
        }
        seq += 1;
        const next = {
          ...clone(doc),
          ...(update.$set ? clone(update.$set) : {}),
          revision: doc.revision + (update.$inc?.revision || 0),
          updatedAt: new Date(Date.now() + seq).toISOString(),
        };
        store.set(String(filter._id), next);
        return clone(next);
      });
    },

    findOneAndDelete(filter = {}) {
      return new InMemoryQuery(() => {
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

const makeUserAuth = (defaultUserId) => (req, res, next) => {
  const hdr = req.headers.authorization || "";
  if (!hdr.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  const token = hdr.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  req.user = { _id: token === "default" ? defaultUserId : token };
  return next();
};

async function withServer(runFn) {
  const userA = new mongoose.Types.ObjectId().toString();
  const userB = new mongoose.Types.ObjectId().toString();
  const resumeModel = createInMemoryResumeStore();

  const app = createApp({
    silentDiagnostics: true,
    resumeModel,
    authMiddleware: makeUserAuth(userA),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const request = async (method, path, { token = userA, body, rawBody } = {}) => {
    const headers = {};
    if (token !== null) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (rawBody !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = rawBody;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: payload,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  try {
    await runFn({ request, userA, userB, resumeModel });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Mongoose Resume schema enforces strictness, unshared defaults, compound index, and _id:false entries", () => {
  const userId = new mongoose.Types.ObjectId();
  const d1 = new Resume({ user: userId });
  const d2 = new Resume({ user: userId });

  assert.equal(d1.title, "Untitled Resume");
  assert.equal(d1.templateId, "ats-single-column-v1");
  assert.equal(d1.schemaVersion, "resume-builder-v1");
  assert.equal(d1.revision, 1);
  assert.equal(d1.templateSettings.pageSize, "A4");
  assert.equal(d1.templateSettings.fontFamily, "helvetica");
  assert.equal(d1.templateSettings.accentColor, "#000000");

  // Defaults must not share mutable references
  assert.notEqual(d1.education, d2.education);
  assert.notEqual(d1.sectionMeta.order, d2.sectionMeta.order);

  // Strict schema throws on unexpected properties and disables nested _id generation
  assert.throws(() => new Resume({ user: userId, unexpectedTop: "bad" }), /strict mode/i);
  assert.throws(
    () => d1.personalInfo.set("secretRole", "admin"),
    /strict mode/i
  );

  const nestedDoc = new Resume({
    user: userId,
    projects: [{ id: "prj_1", projectName: "Demo" }],
  });
  assert.equal(nestedDoc.toObject().projects[0]._id, undefined);

  // Compound index check: { user: 1, updatedAt: -1, _id: -1 }
  const indexes = Resume.schema.indexes();
  assert.ok(
    indexes.some(
      ([fields]) =>
        fields.user === 1 && fields.updatedAt === -1 && fields._id === -1
    )
  );
});

test("POST / GET / DELETE /api/resumes: empty draft, populated resume, ownership isolation, pagination sorting & metadata projection", async () => {
  await withServer(async ({ request, userA, userB, resumeModel }) => {
    // Unauthenticated rejected
    const unauth = await request("GET", "/api/resumes", { token: null });
    assert.equal(unauth.status, 401);

    // Empty draft
    const emptyRes = await request("POST", "/api/resumes", { body: {} });
    assert.equal(emptyRes.status, 201);
    assert.equal(emptyRes.data.resume.title, "Untitled Resume");
    assert.equal(emptyRes.data.resume.revision, 1);
    assert.equal(emptyRes.data.resume.templateId, "ats-single-column-v1");
    assert.equal(emptyRes.data.resume.templateSettings.pageSize, "A4");
    assert.equal(emptyRes.data.resume.user, undefined);

    // Populated resume with programming syntax preservation
    const techSummary =
      "Built C++ / C# & TypeScript Array<T> engine where latency <= 5ms && throughput >= 1k req/s.";
    const popRes = await request("POST", "/api/resumes", {
      body: {
        title: "Backend Developer Resume",
        personalInfo: {
          fullName: "Jordan Alex",
          email: "jordan@example.com",
          github: "https://github.com/jordanalex",
        },
        summary: techSummary,
        experience: [
          {
            organization: "Acme Tech",
            role: "Software Engineer",
            employmentType: "Internship",
            startDate: "2025-05",
            currentlyWorking: true,
            bullets: ["Designed REST API endpoints for user analytics."],
          },
        ],
        projects: [
          {
            id: "proj_custom_1",
            projectName: "QueryFlow",
            technologies: ["Node.js", "MongoDB"],
            startDate: "2024",
            endDate: "Present",
            repositoryUrl: "https://github.com/jordanalex/queryflow",
            bullets: ["Implemented query planner in Node.js."],
          },
        ],
        education: [
          {
            institution: "State University",
            degree: "B.Tech",
            fieldOfStudy: "Computer Science",
            startDate: "2023-08",
            endDate: "Expected May 2027",
            currentlyStudying: true,
          },
        ],
      },
    });
    assert.equal(popRes.status, 201);
    assert.equal(popRes.data.resume.summary, techSummary);
    assert.equal(popRes.data.resume.projects[0].id, "proj_custom_1");
    assert.ok(popRes.data.resume.experience[0].id.startsWith("exp_"));

    // User B creates a resume (should be isolated from User A)
    const userBRes = await request("POST", "/api/resumes", {
      token: userB,
      body: { title: "User B Private Draft" },
    });
    assert.equal(userBRes.status, 201);

    // Insert equal-timestamp documents to test deterministic _id secondary pagination sort
    const sameTime = "2026-10-01T12:00:00.000Z";
    const tieA = await resumeModel.create({
      user: userA,
      title: "Tie 1",
      createdAt: sameTime,
      updatedAt: sameTime,
      revision: 1,
    });
    const tieB = await resumeModel.create({
      user: userA,
      title: "Tie 2",
      createdAt: sameTime,
      updatedAt: sameTime,
      revision: 1,
    });

    const listRes = await request("GET", "/api/resumes?page=1&limit=10");
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.pagination.total, 4);
    assert.equal(listRes.data.resumes.length, 4);
    // Excluded heavy / private fields on list
    for (const item of listRes.data.resumes) {
      assert.equal(item.personalInfo, undefined);
      assert.equal(item.summary, undefined);
      assert.equal(item.experience, undefined);
      assert.equal(item.user, undefined);
      assert.equal(typeof item.sectionCount, "number");
    }
    const populatedMeta = listRes.data.resumes.find(
      (r) => r._id === popRes.data.resume._id
    );
    assert.equal(populatedMeta.sectionCount, 4);
    const emptyMeta = listRes.data.resumes.find(
      (r) => r._id === emptyRes.data.resume._id
    );
    assert.equal(emptyMeta.sectionCount, 0);

    // Tie ordering check: higher _id sorts before lower _id for identical updatedAt
    const tieIds = listRes.data.resumes
      .filter((r) => r._id === tieA._id || r._id === tieB._id)
      .map((r) => r._id);
    assert.deepEqual(
      tieIds,
      tieA._id > tieB._id ? [tieA._id, tieB._id] : [tieB._id, tieA._id]
    );

    // Pagination validation
    assert.equal((await request("GET", "/api/resumes?limit=51")).status, 400);
    assert.equal((await request("GET", "/api/resumes?page=0")).status, 400);

    // Invalid ObjectId rejected with 400
    assert.equal((await request("GET", "/api/resumes/not-an-id")).status, 400);

    // Cross-user GET and DELETE rejected with 404
    const crossGet = await request("GET", `/api/resumes/${userBRes.data.resume._id}`);
    assert.equal(crossGet.status, 404);
    const crossDel = await request("DELETE", `/api/resumes/${userBRes.data.resume._id}`);
    assert.equal(crossDel.status, 404);

    // Owned GET and DELETE succeed
    const ownedGet = await request("GET", `/api/resumes/${popRes.data.resume._id}`);
    assert.equal(ownedGet.status, 200);
    const ownedDel = await request("DELETE", `/api/resumes/${emptyRes.data.resume._id}`);
    assert.equal(ownedDel.status, 200);
    const afterDelGet = await request("GET", `/api/resumes/${emptyRes.data.resume._id}`);
    assert.equal(afterDelGet.status, 404);
  });
});

test("PATCH semantics, partial nested merge, entry IDs, sectionMeta reconciliation, and no-op vs empty PATCH", async () => {
  await withServer(async ({ request }) => {
    const createRes = await request("POST", "/api/resumes", {
      body: {
        title: "Fullstack Draft",
        personalInfo: {
          fullName: "Jordan Alex",
          email: "jordan@example.com",
          github: "https://github.com/jordanalex",
        },
        templateSettings: {
          pageSize: "LETTER",
          marginPreset: "compact",
          fontSize: 11,
        },
        projects: [
          {
            id: "prj_keep_1",
            projectName: "Tracker",
            bullets: ["Built API"],
          },
        ],
        customSections: [
          {
            id: "custom_volunteering",
            title: "Volunteering",
            items: [{ id: "cit_1", heading: "OSS Mentor" }],
          },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    const id = createRes.data.resume._id;
    assert.ok(createRes.data.resume.sectionMeta.order.includes("custom_volunteering"));

    // 1. Partial nested update preserves unmentioned personalInfo & templateSettings subfields
    const patch1 = await request("PATCH", `/api/resumes/${id}`, {
      body: {
        baseRevision: 1,
        personalInfo: { fullName: "Jordan M. Alex" },
        templateSettings: { lineSpacing: 1.4 },
      },
    });
    assert.equal(patch1.status, 200);
    assert.equal(patch1.data.resume.revision, 2);
    assert.equal(patch1.data.resume.personalInfo.fullName, "Jordan M. Alex");
    assert.equal(patch1.data.resume.personalInfo.email, "jordan@example.com");
    assert.equal(patch1.data.resume.personalInfo.github, "https://github.com/jordanalex");
    assert.equal(patch1.data.resume.templateSettings.pageSize, "LETTER");
    assert.equal(patch1.data.resume.templateSettings.marginPreset, "compact");
    assert.equal(patch1.data.resume.templateSettings.lineSpacing, 1.4);

    // 2. Replace array while preserving existing entry ID, hiding section without losing content
    const patch2 = await request("PATCH", `/api/resumes/${id}`, {
      body: {
        baseRevision: 2,
        projects: [
          { id: "prj_keep_1", projectName: "Tracker v2", bullets: ["Updated bullet"] },
          { projectName: "CLI Tool", bullets: ["New entry gets ID"] },
        ],
        sectionMeta: {
          hiddenSections: ["projects"],
          customTitles: { summary: "Career Overview" },
        },
      },
    });
    assert.equal(patch2.status, 200);
    assert.equal(patch2.data.resume.revision, 3);
    assert.equal(patch2.data.resume.projects.length, 2);
    assert.equal(patch2.data.resume.projects[0].id, "prj_keep_1");
    assert.ok(patch2.data.resume.projects[1].id.startsWith("prj_"));
    assert.deepEqual(patch2.data.resume.sectionMeta.hiddenSections, ["projects"]);
    assert.equal(patch2.data.resume.sectionMeta.customTitles.summary, "Career Overview");

    // 3. Restoring section preserves underlying data; deleting custom section prunes sectionMeta cleanly
    const patch3 = await request("PATCH", `/api/resumes/${id}`, {
      body: {
        baseRevision: 3,
        customSections: [],
        sectionMeta: { hiddenSections: [] },
      },
    });
    assert.equal(patch3.status, 200);
    assert.equal(patch3.data.resume.revision, 4);
    assert.equal(patch3.data.resume.projects.length, 2);
    assert.equal(
      patch3.data.resume.sectionMeta.order.includes("custom_volunteering"),
      false
    );

    // 4. Explicit empty array removes entries from that section
    const patch4 = await request("PATCH", `/api/resumes/${id}`, {
      body: {
        baseRevision: 4,
        projects: [],
      },
    });
    assert.equal(patch4.status, 200);
    assert.equal(patch4.data.resume.revision, 5);
    assert.deepEqual(patch4.data.resume.projects, []);

    // 5. No-op PATCH does NOT increment revision; empty PATCH rejected with 400
    const noopPatch = await request("PATCH", `/api/resumes/${id}`, {
      body: { baseRevision: 5, title: "Fullstack Draft" },
    });
    assert.equal(noopPatch.status, 200);
    assert.equal(noopPatch.data.unchanged, true);
    assert.equal(noopPatch.data.resume.revision, 5);

    const emptyPatch = await request("PATCH", `/api/resumes/${id}`, {
      body: { baseRevision: 5 },
    });
    assert.equal(emptyPatch.status, 400);
  });
});

test("Concurrent PATCH with identical baseRevision allows one and returns 409 REVISION_CONFLICT on the other, plus cross-user 404 isolation", async () => {
  await withServer(async ({ request, userB }) => {
    const createRes = await request("POST", "/api/resumes", {
      body: { title: "Concurrent Draft" },
    });
    const id = createRes.data.resume._id;

    // Fire two concurrent updates with baseRevision: 1
    const [r1, r2] = await Promise.all([
      request("PATCH", `/api/resumes/${id}`, {
        body: { baseRevision: 1, title: "Tab 1 Edit" },
      }),
      request("PATCH", `/api/resumes/${id}`, {
        body: { baseRevision: 1, title: "Tab 2 Edit" },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const winner = r1.status === 200 ? r1 : r2;
    const loser = r1.status === 409 ? r1 : r2;
    assert.equal(winner.data.resume.revision, 2);
    assert.equal(loser.data.code, "REVISION_CONFLICT");
    assert.equal(loser.data.currentRevision, 2);

    // Cross-user PATCH even with stale revision returns 404 and reveals zero revision metadata
    const crossPatch = await request("PATCH", `/api/resumes/${id}`, {
      token: userB,
      body: { baseRevision: 99, title: "Hijack" },
    });
    assert.equal(crossPatch.status, 404);
    assert.equal(crossPatch.data.currentRevision, undefined);
    assert.equal(crossPatch.data.code, undefined);
  });
});

test("Validation & security rejections: identifiers, dates, sectionMeta, protected fields, injection, URLs, templates, and 256KB payload limit", async () => {
  await withServer(async ({ request }) => {
    // 1. Protected fields & operator / prototype injection
    assert.equal(
      (await request("POST", "/api/resumes", { body: { user: "other" } })).status,
      400
    );
    assert.equal(
      (await request("POST", "/api/resumes", { body: { _id: "65a111111111111111111111" } }))
        .status,
      400
    );
    assert.equal(
      (await request("POST", "/api/resumes", { body: { revision: 9 } })).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          rawBody: '{"title":"Ok","personalInfo":{"$ne":""}}',
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          rawBody: '{"title":"Ok","__proto__":{"polluted":true}}',
        })
      ).status,
      400
    );

    // 2. Duplicate / malformed entry IDs & custom section collisions
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: {
            projects: [
              { id: "dup_1", projectName: "A" },
              { id: "dup_1", projectName: "B" },
            ],
          },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { projects: [{ id: "bad id!", projectName: "A" }] },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { customSections: [{ id: "Experience", title: "Collision" }] },
        })
      ).status,
      400
    );

    // 3. SectionMeta duplicates, unknown keys, missing active sections
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { sectionMeta: { order: ["summary", "unknownSection"] } },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { sectionMeta: { order: ["summary", "education"] } },
        })
      ).status,
      400
    );

    // 4. Date & current-status flag conflicts
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { experience: [{ startDate: "2024-13" }] },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { certifications: [{ issueDate: "Present" }] },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: {
            experience: [{ startDate: "2025-05", endDate: "2024-01" }],
          },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: {
            experience: [
              { startDate: "2023-01", endDate: "2024-05", currentlyWorking: true },
            ],
          },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: {
            experience: [
              { startDate: "2023-01", endDate: "Present", currentlyWorking: false },
            ],
          },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: {
            education: [
              { startDate: "2018-08", endDate: "2022-05", currentlyStudying: true },
            ],
          },
        })
      ).status,
      400
    );

    // 5. Unsafe URLs & embedded credentials
    for (const badUrl of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "ftp://example.com/file.pdf",
      "https://user:secret@github.com/u",
    ]) {
      assert.equal(
        (
          await request("POST", "/api/resumes", {
            body: { personalInfo: { portfolio: badUrl } },
          })
        ).status,
        400
      );
    }

    // 6. Unsupported template / design settings
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { templateId: "creative-two-column" },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { templateSettings: { fontFamily: "roboto" } },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { templateSettings: { accentColor: "#2563eb" } },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", "/api/resumes", {
          body: { templateSettings: { fontSize: 16 } },
        })
      ).status,
      400
    );

    // 7. Body size boundary: > 100kb (global express.json default) succeeds up to 256kb; > 256kb returns 413
    const valid140kbProjects = Array.from({ length: 25 }, (_, idx) => ({
      projectName: `Project ${idx}`,
      bullets: Array.from({ length: 12 }, () => "B".repeat(480)),
    }));
    const mediumRes = await request("POST", "/api/resumes", {
      body: { title: "Large Valid Draft", projects: valid140kbProjects },
    });
    assert.equal(mediumRes.status, 201);

    const oversizedRaw = JSON.stringify({
      title: "Too Huge",
      summary: "X".repeat(270 * 1024),
    });
    const tooLargeRes = await request("POST", "/api/resumes", {
      rawBody: oversizedRaw,
    });
    assert.equal(tooLargeRes.status, 413);
    assert.equal(tooLargeRes.data.code, "PAYLOAD_TOO_LARGE");
  });
});
