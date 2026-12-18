import test from "node:test";
import assert from "node:assert/strict";

import { createEmptyResumeDraft } from "../src/lib/resumeTemplateSchema.js";
import {
  analyzeBuilderJobMatchPdf,
  analyzeBuilderResumePdf,
  computeAssessmentDraftFingerprint,
  computeJobDescriptionFingerprint,
  createPdfByteCache,
  getAssessmentFreshness,
  getOrBuildAssessmentPdf,
  getRecommendationTargets,
  MAX_PDF_UPLOAD_BYTES,
  requestBuilderJobMatchFeedback,
  requestBuilderResumeFeedback,
} from "../src/lib/resumeBuilderAssessment.js";

function createSampleDraft() {
  const draft = createEmptyResumeDraft();
  draft._id = "res_p27_1";
  draft.revision = 2;
  draft.updatedAt = "2026-12-18T10:00:00.000Z";
  draft.title = "Backend Systems Engineer";
  draft.personalInfo = {
    fullName: "Samira Patel",
    email: "samira.test@example.com",
    phone: "+91-9000000044",
    location: "Pune, India",
    linkedin: "https://linkedin.com/in/samira-test",
    github: "https://github.com/samira-test",
    portfolio: "",
    additionalLinks: [],
  };
  draft.summary = "Built scalable Node.js services with deterministic test coverage.";
  draft.education = [
    {
      id: "edu_1",
      institution: "Institute of Technology",
      degree: "B.Tech",
      fieldOfStudy: "Computer Science",
      startDate: "2022-08",
      endDate: "2026-05",
    },
  ];
  draft.technicalSkills = [
    { id: "sk_1", category: "Backend", items: ["Node.js", "MongoDB", "JavaScript"] },
  ];
  draft.experience = [
    {
      id: "exp_1",
      organization: "CloudScale Labs",
      role: "Backend Intern",
      employmentType: "Internship",
      startDate: "2025-05",
      endDate: "2025-08",
      bullets: ["Developed REST APIs in Node.js reducing query overhead cleanly."],
    },
  ];
  draft.projects = [
    {
      id: "prj_1",
      projectName: "VectorKV",
      technologies: ["C++", "Array<T>"],
      bullets: ["Implemented lock-free Array<T> ring buffer in C++."],
    },
  ];
  draft.achievements = [{ id: "ach_1", text: "1st Place — Systems Hackathon 2025" }];
  draft.sectionMeta.hiddenSections = ["achievements"];
  return draft;
}

test("Fingerprints isolate rendered PDF changes from persistence metadata, UI state, and hidden sections", () => {
  const base = createSampleDraft();
  const fpBase = computeAssessmentDraftFingerprint(base);
  assert.ok(fpBase.startsWith("pdf_"));

  // Persistence & metadata changes (revision, updatedAt, _id) keep exact same fingerprint
  const afterSave = structuredClone(base);
  afterSave.revision = 9;
  afterSave.updatedAt = "2026-12-18T12:45:00.000Z";
  assert.equal(computeAssessmentDraftFingerprint(afterSave), fpBase);

  // Editing content inside a currently hidden section does NOT change exported PDF or fingerprint
  const editedHidden = structuredClone(base);
  editedHidden.achievements[0].text = "Secret note inside hidden section";
  assert.equal(computeAssessmentDraftFingerprint(editedHidden), fpBase);

  // Editing visible content changes fingerprint cleanly
  const editedVisible = structuredClone(base);
  editedVisible.summary = "Built scalable Node.js and Express APIs.";
  assert.notEqual(computeAssessmentDraftFingerprint(editedVisible), fpBase);

  // Changing formatting settings changes fingerprint cleanly
  const formatted = structuredClone(base);
  formatted.templateSettings.fontSize = 11.5;
  assert.notEqual(computeAssessmentDraftFingerprint(formatted), fpBase);

  // Unhiding a populated section changes exported PDF and fingerprint
  const unhidden = structuredClone(base);
  unhidden.sectionMeta.hiddenSections = [];
  assert.notEqual(computeAssessmentDraftFingerprint(unhidden), fpBase);
});

test("Freshness separates JD changes (Job Match only) from draft & date changes", () => {
  const draft = createSampleDraft();
  const fp = computeAssessmentDraftFingerprint(draft);
  const jdA = computeJobDescriptionFingerprint("Seeking Node.js Backend Engineer.");
  const jdB = computeJobDescriptionFingerprint("Seeking Python Data Engineer.");

  const resumeRec = {
    draftFingerprint: fp,
    analyzedDateKey: "2026-12-18",
  };
  const jobRec = {
    draftFingerprint: fp,
    jdFingerprint: jdA,
    analyzedDateKey: "2026-12-18",
  };

  // Same draft & JD & date -> Current
  assert.equal(
    getAssessmentFreshness(resumeRec, fp, { currentDateKey: "2026-12-18" }).isOutdated,
    false
  );
  assert.equal(
    getAssessmentFreshness(jobRec, fp, {
      currentDateKey: "2026-12-18",
      currentJdFingerprint: jdA,
    }).isOutdated,
    false
  );

  // Changing JD ONLY marks Job Match outdated; Resume Assessment stays Current
  assert.equal(
    getAssessmentFreshness(resumeRec, fp, {
      currentDateKey: "2026-12-18",
      currentJdFingerprint: jdB,
    }).isOutdated,
    false
  );
  const jdStale = getAssessmentFreshness(jobRec, fp, {
    currentDateKey: "2026-12-18",
    currentJdFingerprint: jdB,
  });
  assert.equal(jdStale.isOutdated, true);
  assert.deepEqual(jdStale.reasons, ["jd_changed"]);

  // Calendar day rollover marks date-sensitive assessments outdated
  const dateStale = getAssessmentFreshness(resumeRec, fp, {
    currentDateKey: "2026-12-19",
  });
  assert.equal(dateStale.isOutdated, true);
  assert.deepEqual(dateStale.reasons, ["date_changed"]);
});

test("Bounded in-memory PDF byte cache isolates epochs/resumes, blocks stale writes, reuses unchanged bytes & enforces 5 MB limit", async () => {
  const cache = createPdfByteCache();
  const draft = createSampleDraft();
  const fp = computeAssessmentDraftFingerprint(draft);

  let buildCount = 0;
  const mockGenerator = async () => {
    buildCount += 1;
    return {
      bytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 51]),
      pageCount: 1,
    };
  };

  const first = await getOrBuildAssessmentPdf({
    draftSnapshot: draft,
    draftFingerprint: fp,
    resumeId: "res_1",
    sessionEpoch: 1,
    cache,
    generatePdfBytesFn: mockGenerator,
  });
  assert.equal(first.reusedPdfBytes, false);
  assert.equal(buildCount, 1);

  // Same epoch + resume + fingerprint -> reused without regenerating PDF
  const second = await getOrBuildAssessmentPdf({
    draftSnapshot: draft,
    draftFingerprint: fp,
    resumeId: "res_1",
    sessionEpoch: 1,
    cache,
    generatePdfBytesFn: mockGenerator,
  });
  assert.equal(second.reusedPdfBytes, true);
  assert.equal(buildCount, 1);

  // Different sessionEpoch or resumeId misses cache cleanly
  assert.equal(cache.get({ sessionEpoch: 2, resumeId: "res_1", draftFingerprint: fp }), null);
  assert.equal(cache.get({ sessionEpoch: 1, resumeId: "res_2", draftFingerprint: fp }), null);

  // Stale async completion (isStillValid -> false) cannot overwrite cache
  let cancelled = false;
  await assert.rejects(
    () =>
      getOrBuildAssessmentPdf({
        draftSnapshot: draft,
        draftFingerprint: "pdf_newer",
        resumeId: "res_1",
        sessionEpoch: 1,
        cache,
        isStillValid: () => !cancelled,
        generatePdfBytesFn: async () => {
          cancelled = true;
          return { bytes: new Uint8Array([1, 2, 3]), pageCount: 1 };
        },
      }),
    (err) => err.code === "EXPORT_CANCELLED"
  );
  assert.equal(cache.get({ sessionEpoch: 1, resumeId: "res_1", draftFingerprint: "pdf_newer" }), null);

  // Oversized PDF > 5 MB rejected cleanly
  await assert.rejects(
    () =>
      getOrBuildAssessmentPdf({
        draftSnapshot: draft,
        draftFingerprint: "pdf_huge",
        resumeId: "res_1",
        sessionEpoch: 1,
        cache,
        generatePdfBytesFn: async () => ({
          bytes: new Uint8Array(MAX_PDF_UPLOAD_BYTES + 1),
          pageCount: 25,
        }),
      }),
    (err) => err.code === "PDF_TOO_LARGE"
  );

  cache.clear();
  assert.equal(cache.hasEntry(), false);
});

test("Conservative recommendation navigation skips hidden sections, avoids guesswork, and preserves unavailable states", async () => {
  const draft = createSampleDraft();

  // Hidden section (`achievements`) must NEVER be exposed as a navigation target
  const achTargets = getRecommendationTargets("ach_concrete_outcomes", "", draft);
  assert.equal(achTargets.some((t) => t.sectionKey === "achievements"), false);
  assert.ok(achTargets.some((t) => t.sectionKey === "experience"));
  assert.ok(achTargets.some((t) => t.sectionKey === "projects"));

  // Reliable direct mappings
  assert.equal(getRecommendationTargets("cnt_phone", "", draft)[0].sectionKey, "personalInfo");
  assert.equal(getRecommendationTargets("edu_degree_pathway", "", draft)[0].sectionKey, "education");

  // Uncertain criteria produce empty targets (displayed as general recommendations)
  assert.deepEqual(getRecommendationTargets("wrt_grammar_nuance", "Polish tense", draft), []);
  assert.deepEqual(getRecommendationTargets("dt_valid_formats", "Use consistent dates", draft), []);

  // Partial 400 unavailable diagnostics preserved without fabricating zero scores
  const err400 = {
    response: {
      data: {
        message: "Insufficient text extracted.",
        atsCompatibility: {
          version: "ats-compatibility-v1.4.1",
          score: null,
          scoreRange: null,
          assessmentStatus: "unreadable",
          assessmentCoverage: 25,
          checks: [],
        },
      },
    },
  };
  const partial = await analyzeBuilderResumePdf({
    pdfBytes: new Uint8Array([37, 80, 68, 70]),
    postFn: async () => {
      throw err400;
    },
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.partialDiagnostics, true);
  assert.equal(partial.deterministic.atsCompatibility.score, null);
  assert.equal(partial.deterministic.atsCompatibility.scoreRange, null);

  // Explicit optional AI feedback forwards exact analyzed snapshot & handles failure cleanly
  let sentPayload = null;
  const fb = await requestBuilderResumeFeedback({
    analyzedDeterministic: {
      resumeContext: "Snapshot text",
      skills: ["Node.js"],
      profileTrack: "fresher",
      structuredFactsToken: "hmac_tok_123",
    },
    postFn: async (url, body) => {
      sentPayload = { url, body };
      return {
        data: {
          feedback: {
            summary: "Clear projects.",
            strengths: ["Node.js service built"],
            weaknesses: [],
            missingSkills: ["TypeScript"],
            suggestions: [],
            provider: "Groq",
          },
        },
      };
    },
  });
  assert.equal(sentPayload.url, "/api/resume/feedback");
  assert.equal(sentPayload.body.structuredFactsToken, "hmac_tok_123");
  assert.equal(fb.provider, "Groq");

  // Empty JD refused before network request
  await assert.rejects(
    () => analyzeBuilderJobMatchPdf({ pdfBytes: new Uint8Array([1]), jobDescription: "   " }),
    /job description/i
  );

  // Request Builder Job Match Feedback validates context cleanly
  let jmSent = null;
  const jmFb = await requestBuilderJobMatchFeedback({
    analyzedJobMatch: {
      resumeContext: "Snapshot text",
      requiredSkills: ["Node.js"],
      matchedSkills: ["Node.js"],
      missingSkills: [],
      jobMatchAssessment: { score: 85, assessmentCoverage: 100, eligibility: { status: "Eligible" } },
      structuredFactsToken: "hmac_jm_456",
    },
    analyzedJobDescription: "Node.js Developer",
    postFn: async (url, body) => {
      jmSent = { url, body };
      return {
        data: {
          feedback: {
            summary: "Strong fit.",
            keywordGaps: [],
            recommendations: ["Clarify API scope."],
            provider: "Groq",
          },
        },
      };
    },
  });
  assert.equal(jmSent.url, "/api/job-match/feedback");
  assert.equal(jmSent.body.structuredFactsToken, "hmac_jm_456");
  assert.equal(jmFb.summary, "Strong fit.");
});
