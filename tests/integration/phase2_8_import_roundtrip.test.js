import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createEmptyResumeDraft } = await import(
  "../../client/src/lib/resumeTemplateSchema.js"
);
const { generateResumePdfBytes } = await import(
  "../../client/src/lib/resumePdfExport.js"
);

const { extractPdfData } = require("../../server/src/services/ats/pdfExtractionService.js");
const {
  parsePdfToResumeImportPreview,
} = require("../../server/src/services/resumeImport/resumeImportService.js");
const {
  buildValidatedCreatePayload,
} = require("../../server/src/utils/resumeBuilderValidator.js");

function buildRoundTripDraft() {
  const d = createEmptyResumeDraft();
  d.title = "Roundtrip Candidate CV";
  d.personalInfo = {
    fullName: "Neha Kulkarni",
    professionalTitle: "Backend Developer",
    email: "neha.kulkarni@example.com",
    phone: "+91-9000000077",
    location: "Pune, India",
    linkedin: "https://linkedin.com/in/neha-kulkarni",
    github: "https://github.com/neha-kulkarni",
    portfolio: "https://neha-demo.vercel.app",
    additionalLinks: [],
  };
  d.summary =
    "Backend engineer building Node.js microservices and C++ Array<T> libraries with deterministic tests.";
  d.education = [
    {
      id: "edu_1",
      institution: "National Institute of Technology",
      degree: "B.Tech in Computer Science",
      fieldOfStudy: "",
      location: "",
      startDate: "2023-08",
      endDate: "Expected May 2027",
      currentlyStudying: false,
      academicScore: "9.1 CGPA",
      description: "",
    },
  ];
  d.technicalSkills = [
    {
      id: "sk_1",
      category: "Languages",
      items: ["C++", "JavaScript", "TypeScript", "SQL"],
    },
    {
      id: "sk_2",
      category: "Backend",
      items: ["Node.js", "Express.js", "MongoDB"],
    },
  ];
  d.experience = [
    {
      id: "exp_1",
      organization: "Vertex Cloud",
      role: "Backend Intern",
      employmentType: "Internship",
      location: "Pune, India",
      startDate: "2025-05",
      endDate: "Present",
      currentlyWorking: true,
      bullets: [
        "Engineered stateless JWT authentication middleware keeping request latency under 15ms.",
        "Built deterministic schema validators preventing malformed updates.",
      ],
    },
  ];
  d.projects = [
    {
      id: "prj_1",
      projectName: "QueryFlow Engine",
      technologies: ["C++", "Array<T>", "Node.js"],
      startDate: "2024-08",
      endDate: "2024-12",
      repositoryUrl: "https://github.com/neha-kulkarni/queryflow",
      liveUrl: "",
      bullets: [
        "Implemented boundary-safe token matching with C++ Array<T>.",
      ],
    },
  ];
  d.certifications = [
    {
      id: "crt_1",
      certificationName: "MongoDB Node.js Developer",
      issuer: "MongoDB University",
      issueDate: "2025-02",
      expirationDate: "",
      credentialId: "MDB-4021",
      credentialUrl: "https://university.mongodb.com/verify/MDB-4021",
    },
  ];
  d.achievements = [
    { id: "ach_1", text: "1st Place — National Systems Engineering Hackathon 2025" },
  ];
  d.languages = [
    { id: "lng_1", name: "English", proficiency: "Fluent" },
    { id: "lng_2", name: "Marathi", proficiency: "" },
  ];
  d.customSections = [
    {
      id: "sec_pub",
      title: "Publications",
      items: [
        {
          id: "cit_1",
          heading: "Deterministic Resume Parsing Workshop",
          subheading: "IEEE Student Symposium",
          dateLabel: "",
          description: "Presented coordinate-aware PDF line reconstruction.",
          bullets: ["Evaluated single and two-column layouts cleanly."],
        },
      ],
    },
  ];
  d.sectionMeta.order = [
    "summary",
    "education",
    "technicalSkills",
    "experience",
    "projects",
    "certifications",
    "achievements",
    "languages",
    "sec_pub",
  ];
  return d;
}

test("Phase 2.8 CareerAI PDF export -> deterministic import round-trip preserves structure, dates, links, symbols, and schema validity", async () => {
  const sourceDraft = buildRoundTripDraft();
  const { bytes } = await generateResumePdfBytes(sourceDraft);
  const extraction = await extractPdfData(Buffer.from(bytes));

  assert.equal(extraction.readable, true);
  assert.equal(extraction.hasMeaningfulText, true);

  const imported = parsePdfToResumeImportPreview({
    extraction,
    originalFilename: "neha_kulkarni_resume.pdf",
  });
  assert.equal(imported.ok, true);
  assert.equal(imported.hasBlockingIssues, false);
  assert.equal(imported.diagnostics.extractionStatus, "complete");

  const p = imported.proposedDraft;
  assert.equal(p.personalInfo.fullName, "Neha Kulkarni");
  assert.equal(p.personalInfo.email, "neha.kulkarni@example.com");
  assert.equal(p.personalInfo.phone, "+91-9000000077");
  assert.equal(p.personalInfo.linkedin, "https://linkedin.com/in/neha-kulkarni");
  assert.equal(p.personalInfo.github, "https://github.com/neha-kulkarni");
  assert.equal(p.personalInfo.portfolio, "https://neha-demo.vercel.app");

  assert.ok(p.summary.includes("C++ Array<T>"));
  assert.equal(p.education[0].institution, "National Institute of Technology");
  assert.equal(p.education[0].endDate, "Expected May 2027");
  assert.ok(p.technicalSkills.length >= 2);

  assert.equal(p.experience[0].employmentType, "Internship");
  assert.equal(p.experience[0].currentlyWorking, true);
  assert.equal(p.experience[0].bullets.length, 2);

  assert.equal(p.projects[0].projectName, "QueryFlow Engine");
  assert.equal(
    p.projects[0].repositoryUrl,
    "https://github.com/neha-kulkarni/queryflow"
  );
  assert.ok(p.projects[0].technologies.includes("Array<T>"));

  assert.ok(p.achievements[0].text.includes("National Systems Engineering Hackathon 2025"));
  assert.equal(p.languages.length, 2);
  assert.equal(p.languages[0].proficiency, "Fluent");
  assert.equal(p.languages[1].proficiency, "");
  assert.equal(p.customSections[0].title, "Publications");

  // Clean payload must pass backend Resume Builder schema validation directly!
  const validated = buildValidatedCreatePayload(p);
  assert.equal(validated.templateId, "ats-single-column-v1");
});
