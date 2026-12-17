const SKILLS = {
  // Programming Languages
  c: {
    name: "C",
    category: "technical",
    aliases: ["c"],
  },
  cpp: {
    name: "C++",
    category: "technical",
    aliases: ["c++", "cpp"],
  },
  csharp: {
    name: "C#",
    category: "technical",
    aliases: ["c#", "c-sharp", "csharp"],
  },
  java: {
    name: "Java",
    category: "technical",
    aliases: ["java"],
  },
  python: {
    name: "Python",
    category: "technical",
    aliases: ["python"],
  },
  javascript: {
    name: "JavaScript",
    category: "technical",
    aliases: ["javascript", "java script", "java-script", "js", "ecmascript"],
  },
  typescript: {
    name: "TypeScript",
    category: "technical",
    aliases: ["typescript", "type script", "type-script", "ts"],
  },
  go: {
    name: "Go",
    category: "technical",
    aliases: ["golang", "go"],
  },
  rust: {
    name: "Rust",
    category: "technical",
    aliases: ["rust"],
  },
  kotlin: {
    name: "Kotlin",
    category: "technical",
    aliases: ["kotlin"],
  },
  r: {
    name: "R",
    category: "technical",
    aliases: ["r programming", "r language", "r"],
  },

  // Frontend
  html: {
    name: "HTML",
    category: "technical",
    aliases: ["html5", "html"],
  },
  css: {
    name: "CSS",
    category: "technical",
    aliases: ["css3", "css"],
  },
  react: {
    name: "React.js",
    category: "technical",
    aliases: ["react.js", "reactjs", "react js", "react"],
  },
  angular: {
    name: "Angular",
    category: "technical",
    aliases: ["angularjs", "angular.js", "angular"],
  },
  vue: {
    name: "Vue.js",
    category: "technical",
    aliases: ["vue.js", "vuejs", "vue js", "vue"],
  },
  nextjs: {
    name: "Next.js",
    category: "technical",
    aliases: ["next.js", "nextjs", "next js"],
  },
  tailwind: {
    name: "Tailwind CSS",
    category: "technical",
    aliases: ["tailwind css", "tailwindcss", "tailwind"],
  },
  bootstrap: {
    name: "Bootstrap",
    category: "technical",
    aliases: ["bootstrap"],
  },

  // Backend
  nodejs: {
    name: "Node.js",
    category: "technical",
    aliases: ["node.js", "nodejs", "node js"],
  },
  express: {
    name: "Express.js",
    category: "technical",
    aliases: ["express.js", "expressjs", "express js", "express"],
  },
  django: {
    name: "Django",
    category: "technical",
    aliases: ["django"],
  },
  flask: {
    name: "Flask",
    category: "technical",
    aliases: ["flask"],
  },
  fastapi: {
    name: "FastAPI",
    category: "technical",
    aliases: ["fastapi", "fast api"],
  },
  springboot: {
    name: "Spring Boot",
    category: "technical",
    aliases: ["spring boot", "springboot"],
  },

  // Databases
  sql: {
    name: "SQL",
    category: "technical",
    aliases: ["sql"],
  },
  mysql: {
    name: "MySQL",
    category: "technical",
    aliases: ["mysql"],
  },
  postgresql: {
    name: "PostgreSQL",
    category: "technical",
    aliases: ["postgresql", "postgres"],
  },
  mongodb: {
    name: "MongoDB",
    category: "technical",
    aliases: ["mongodb", "mongo db"],
  },
  redis: {
    name: "Redis",
    category: "technical",
    aliases: ["redis"],
  },
  sqlite: {
    name: "SQLite",
    category: "technical",
    aliases: ["sqlite3", "sqlite"],
  },

  // Cloud & DevOps
  aws: {
    name: "AWS",
    category: "technical",
    aliases: ["amazon web services", "aws"],
  },
  azure: {
    name: "Azure",
    category: "technical",
    aliases: ["microsoft azure", "azure"],
  },
  gcp: {
    name: "GCP",
    category: "technical",
    aliases: ["google cloud platform", "google cloud", "gcp"],
  },
  docker: {
    name: "Docker",
    category: "technical",
    aliases: ["docker"],
  },
  kubernetes: {
    name: "Kubernetes",
    category: "technical",
    aliases: ["kubernetes", "k8s"],
  },
  cicd: {
    name: "CI/CD",
    category: "technical",
    aliases: [
      "ci/cd",
      "ci / cd",
      "continuous integration",
      "continuous deployment",
    ],
  },
  linux: {
    name: "Linux",
    category: "technical",
    aliases: ["linux"],
  },

  // Data Science & ML
  numpy: {
    name: "NumPy",
    category: "technical",
    aliases: ["numpy"],
  },
  pandas: {
    name: "Pandas",
    category: "technical",
    aliases: ["pandas"],
  },
  matplotlib: {
    name: "Matplotlib",
    category: "technical",
    aliases: ["matplotlib"],
  },
  seaborn: {
    name: "Seaborn",
    category: "technical",
    aliases: ["seaborn"],
  },
  scikitlearn: {
    name: "Scikit-learn",
    category: "technical",
    aliases: ["scikit-learn", "scikit learn", "sklearn"],
  },
  tensorflow: {
    name: "TensorFlow",
    category: "technical",
    aliases: ["tensorflow"],
  },
  pytorch: {
    name: "PyTorch",
    category: "technical",
    aliases: ["pytorch"],
  },
  streamlit: {
    name: "Streamlit",
    category: "technical",
    aliases: ["streamlit"],
  },
  machineLearning: {
    name: "Machine Learning",
    category: "technical",
    aliases: ["machine learning", "machine-learning"],
  },
  dataScience: {
    name: "Data Science",
    category: "technical",
    aliases: ["data science"],
  },
  nlp: {
    name: "NLP",
    category: "technical",
    aliases: ["natural language processing", "nlp"],
  },
  deepLearning: {
    name: "Deep Learning",
    category: "technical",
    aliases: ["deep learning", "deep-learning"],
  },

  // Testing
  jest: {
    name: "Jest",
    category: "technical",
    aliases: ["jest"],
  },
  pytest: {
    name: "Pytest",
    category: "technical",
    aliases: ["pytest"],
  },
  playwright: {
    name: "Playwright",
    category: "technical",
    aliases: ["playwright"],
  },
  selenium: {
    name: "Selenium",
    category: "technical",
    aliases: ["selenium"],
  },

  // Core Concepts & Tools
  dataStructures: {
    name: "Data Structures & Algorithms",
    category: "technical",
    aliases: [
      "data structures and algorithms",
      "data structures & algorithms",
      "data structures",
      "dsa",
    ],
  },
  oop: {
    name: "OOP",
    category: "technical",
    aliases: [
      "object-oriented programming",
      "object oriented programming",
      "oops",
      "oop",
    ],
  },
  dbms: {
    name: "DBMS",
    category: "technical",
    aliases: [
      "database management systems",
      "database management system",
      "dbms",
    ],
  },
  operatingSystems: {
    name: "Operating Systems",
    category: "technical",
    aliases: ["operating systems", "operating system"],
  },
  computerNetworks: {
    name: "Computer Networks",
    category: "technical",
    aliases: ["computer networks", "computer networking"],
  },
  restApis: {
    name: "REST APIs",
    category: "technical",
    aliases: ["restful apis", "restful api", "rest apis", "rest api"],
  },
  jwt: {
    name: "JWT",
    category: "technical",
    aliases: ["json web tokens", "json web token", "jwt"],
  },
  git: {
    name: "Git",
    category: "technical",
    aliases: ["git"],
  },
  github: {
    name: "GitHub",
    category: "technical",
    aliases: ["github"],
  },
  postman: {
    name: "Postman",
    category: "technical",
    aliases: ["postman"],
  },

  // Soft skills
  problemSolving: {
    name: "Problem Solving",
    category: "soft",
    aliases: ["problem solving", "problem-solving", "problem solving skills"],
  },
  communication: {
    name: "Communication Skills",
    category: "soft",
    aliases: [
      "communication skills",
      "good communication",
      "strong communication",
      "verbal communication",
      "written communication",
    ],
  },
};

// Non-SKILLS compounds that should be masked before matching short tokens
const NON_SKILL_COMPOUNDS = [
  "gitlab",
  "gitea",
  "objective-c",
  "usb-c",
  "type-c",
  "b2c",
  "c-level",
  "c-suite",
  "r&d",
  "h&r",
];

const normalizeTextPreservingCase = (text) => {
  return String(text || "")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
};

const normalizeText = (text) => {
  return normalizeTextPreservingCase(text).toLowerCase();
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Build longest-first list of { key, alias } entries once at module load
const SORTED_ALIAS_ENTRIES = Object.entries(SKILLS)
  .flatMap(([key, skill]) =>
    skill.aliases.map((alias) => ({
      key,
      alias: alias.toLowerCase(),
    }))
  )
  .sort((a, b) => b.alias.length - a.alias.length);

const buildAliasRegex = (alias) => {
  if (alias === "c") {
    return /(^|[\s,;|(/])c(?=$|[\s,;|)/]|\.(?=\s|$))/gi;
  }

  if (alias === "go") {
    // Match capitalized "Go" only in tech/list contexts, avoiding "Go to", "on the go", etc.
    return /(?:^|[\s,;|(/])Go(?=(?:\s*(?:,|\/|\||;|:|\)|$|\band\b|\bor\b|\bdeveloper\b|\bengineer\b|\bbackend\b|\bmicroservices\b|\blang\b|\bprogramming\b|\busing\b|\bwith\b|\bin\b)))(?!\s+(?:to|through|beyond|ahead|live|for|back|on|up|down|out|into|over|around|away)\b)/g;
  }

  if (alias === "r") {
    // Match uppercase "R" only in clear technical/list contexts
    return /(?:^|[\s,;|(/])R(?=(?:\s*(?:,|\/|\||;|:|\)|$|\band\b|\bor\b|\bprogramming\b|\blanguage\b|\bscript|\bshiny|\bggplot)))/g;
  }

  if (alias === "express") {
    return /(^|[^a-z0-9+#.-])express(?=$|[^a-z0-9+#-])(?!\s+(?:my|our|interest|gratitude|appreciation|concern|thoughts|thanks)\b)/gi;
  }

  const escaped = escapeRegex(alias);
  return new RegExp(`(^|[^a-z0-9+#.-])${escaped}(?=$|[^a-z0-9+#-])`, "gi");
};

const maskMatchedSpan = (str, start, end) => {
  return str.slice(0, start) + " ".repeat(end - start) + str.slice(end);
};

const maskNonSkillCompounds = (text) => {
  let masked = text;
  for (const compound of NON_SKILL_COMPOUNDS) {
    const regex = new RegExp(
      `(^|[^a-z0-9+#-])${escapeRegex(compound)}(?=$|[^a-z0-9+#-])`,
      "gi"
    );
    masked = masked.replace(regex, (full, prefix) => {
      return prefix + " ".repeat(full.length - prefix.length);
    });
  }
  return masked;
};

/**
 * Finds all matching skill spans using longest-phrase-first masking.
 * Returns matched keys in canonical SKILLS order.
 */
const scanSkillsWithMasking = (text) => {
  const originalNormalized = normalizeTextPreservingCase(text);
  if (!originalNormalized) {
    return { matchedKeys: new Set(), matchedAliases: new Set() };
  }

  let working = maskNonSkillCompounds(originalNormalized);
  const matchedKeys = new Set();
  const matchedAliases = new Set();

  for (const entry of SORTED_ALIAS_ENTRIES) {
    const regex = buildAliasRegex(entry.alias);
    let match;

    // Collect matches for this alias on the current masked working string
    const spans = [];
    while ((match = regex.exec(working)) !== null) {
      const fullMatch = match[0];
      const leadingSep =
        entry.alias === "go" || entry.alias === "r"
          ? fullMatch.length - 1 - (entry.alias === "go" ? 1 : 0)
          : match[1]?.length || 0;
      const start = match.index + leadingSep;
      const end = match.index + fullMatch.length;
      spans.push([start, end]);

      if (regex.lastIndex === match.index) {
        regex.lastIndex++;
      }
    }

    if (spans.length > 0) {
      matchedKeys.add(entry.key);
      matchedAliases.add(entry.alias);
      for (const [start, end] of spans) {
        working = maskMatchedSpan(working, start, end);
      }
    }
  }

  return { matchedKeys, matchedAliases };
};

/**
 * Word-safe, phrase-precedence-aware alias check.
 */
const containsSkill = (text, alias) => {
  const normalizedAlias = normalizeText(alias);
  if (!normalizedAlias) return false;

  const { matchedKeys, matchedAliases } = scanSkillsWithMasking(text);

  if (matchedAliases.has(normalizedAlias)) {
    return true;
  }

  // If the alias belongs to a canonical skill key, check if that key matched via another alias?
  // No: preserve direct alias semantics while respecting phrase masking!
  for (const entry of SORTED_ALIAS_ENTRIES) {
    if (entry.alias === normalizedAlias) {
      return matchedKeys.has(entry.key) && matchedAliases.has(normalizedAlias);
    }
  }

  // Fallback for custom non-dictionary aliases (e.g. keywordAlreadyCovered)
  const working = maskNonSkillCompounds(normalizeTextPreservingCase(text));
  const regex = buildAliasRegex(normalizedAlias);
  return regex.test(working);
};

const extractSkills = (text, { category } = {}) => {
  const { matchedKeys } = scanSkillsWithMasking(text);
  const detected = [];

  for (const [key, skill] of Object.entries(SKILLS)) {
    if (category && skill.category !== category) {
      continue;
    }
    if (matchedKeys.has(key)) {
      detected.push(key);
    }
  }

  return detected;
};

const displaySkills = (skillKeys) => {
  const seen = new Set();
  const names = [];

  for (const key of skillKeys) {
    const name = SKILLS[key]?.name || key;
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }

  return names;
};

const getSkillEvidence = (resumeText, skillKey) => {
  if (!SKILLS[skillKey]) return null;

  const lines = String(resumeText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const lineSkills = extractSkills(line);
    if (lineSkills.includes(skillKey)) {
      return line.replace(/^[-•●▪◦]\s*/, "").trim();
    }
  }

  return null;
};

module.exports = {
  SKILLS,
  normalizeText,
  containsSkill,
  extractSkills,
  displaySkills,
  getSkillEvidence,
};
