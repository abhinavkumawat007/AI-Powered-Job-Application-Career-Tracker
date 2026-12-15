/**
 * Single fixed ATS-friendly resume template schema.
 *
 * Architectural foundation for the dedicated Resume Builder phase.
 * Follows a single-column, black-on-white layout with bold uppercase headings,
 * compact spacing, right-aligned dates, and text-selectable PDF export.
 * Never store or hardcode personal reference data in this schema.
 */

export const FIXED_RESUME_TEMPLATE_ID = "ats-single-column-v1";

export const FIXED_RESUME_TEMPLATE_META = {
  id: FIXED_RESUME_TEMPLATE_ID,
  name: "Standard ATS Single-Column",
  layout: "single-column",
  colorMode: "monochrome",
  exportFormat: "text-selectable-pdf",
  sections: [
    "header",
    "summary",
    "education",
    "technicalSkills",
    "projects",
    "certifications",
    "achievements",
    "languages",
  ],
};

export function createEmptyResumeDraft() {
  return {
    templateId: FIXED_RESUME_TEMPLATE_ID,
    header: {
      fullName: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      portfolio: "",
    },
    summary: "",
    education: [
      {
        institution: "",
        degree: "",
        fieldOfStudy: "",
        startDate: "",
        endDate: "",
        grade: "",
        location: "",
      },
    ],
    technicalSkills: [
      {
        category: "Languages",
        items: [],
      },
      {
        category: "Frameworks & Libraries",
        items: [],
      },
      {
        category: "Databases & Tools",
        items: [],
      },
    ],
    projects: [
      {
        title: "",
        role: "",
        duration: "",
        techStack: [],
        githubUrl: "",
        bullets: [""],
      },
    ],
    certifications: [
      {
        name: "",
        issuer: "",
        date: "",
        credentialUrl: "",
      },
    ],
    achievements: [""],
    languages: [""],
  };
}
