const { SKILLS, extractSkills } = require("../../utils/skillUtils");
const { stripBulletPrefix } = require("../resumeQuality/resumeContentParser");

// Section headings in job descriptions
const JD_SECTION_PATTERNS = {
  company_noise:
    /^(about\s+(?:us|the\s+company|our\s+company|team)|who\s+we\s+are|our\s+(?:mission|culture|values|story)|what\s+we\s+offer|benefits(?:\s*(&|and)\s*perks)?|perks|compensation(?:\s*(&|and)\s*benefits)?|equal\s+opportunity(?:\s+employer)?|diversity(?:\s*(&|and)\s*inclusion)?|eeo\s+statement)\b[:\s-]*$/i,
  preferred:
    /^(preferred(?:\s+(?:skills?|qualifications?|requirements?|experience))?|nice\s+to\s+have|bonus(?:\s+skills?)?|desirable(?:\s+(?:skills?|qualifications?))?|optional(?:\s+skills?)?|good\s+to\s+have|plus(?:es)?)\b[:\s-]*$/i,
  required:
    /^(required(?:\s+(?:skills?|qualifications?|experience|technical\s+skills?))?|minimum\s+(?:skills?|qualifications?|requirements?)|basic\s+qualifications?|must\s+have|essential(?:\s+(?:skills?|requirements?|qualifications?))?|mandatory(?:\s+(?:skills?|requirements?|prerequisites?))?|requirements?|technical\s+requirements?|qualifications?|what\s+(?:you\s+bring|we(?:'re|\s+are)\s+looking\s+for)|core\s+skills?|skills?\s+required)\b[:\s-]*$/i,
  responsibilities:
    /^(responsibilities|key\s+responsibilities|role\s*(?:&|and)\s*responsibilities|what\s+you(?:'ll|\s+will)\s+do|in\s+this\s+role|duties|about\s+the\s+role|role\s+overview|day\s+to\s+day)\b[:\s-]*$/i,
  education:
    /^(education(?:\s*(?:&|and)\s*certifications?)?|academic\s+qualifications?)\b[:\s-]*$/i,
};

const INLINE_SECTION_PREFIXES = [
  { key: "company_noise", regex: /^(?:about\s+(?:us|the\s+company)|benefits|perks|equal\s+opportunity)\s*:\s*/i },
  { key: "preferred", regex: /^(?:preferred(?:\s+(?:skills?|qualifications?))?|nice\s+to\s+have|bonus(?:\s+skills?)?|desirable(?:\s+skills?)?|good\s+to\s+have)\s*:\s*/i },
  { key: "required", regex: /^(?:required(?:\s+(?:skills?|qualifications?))?|minimum\s+qualifications?|basic\s+qualifications?|must\s+have|essential\s+requirements?|mandatory(?:\s+prerequisites?)?|requirements?|qualifications?)\s*:\s*/i },
  { key: "responsibilities", regex: /^(?:responsibilities|key\s+responsibilities|what\s+you(?:'ll|\s+will)\s+do|about\s+the\s+role|duties)\s*:\s*/i },
  { key: "education", regex: /^(?:education)\s*:\s*/i },
];

const NON_SKILL_CAPS_STOPWORDS = new Set([
  "JD", "US", "UK", "EU", "EEO", "HR", "IT", "AI", "ML", "API", "APIs", "UI", "UX",
  "BS", "BA", "MS", "MA", "PhD", "CS", "CE", "EE", "STEM", "GPA", "CGPA",
  "AND", "OR", "THE", "FOR", "WITH", "MUST", "HAVE", "PLUS", "NICE", "WHO", "WHAT",
  "OUR", "WE", "YOU", "THIS", "THAT", "ROLE", "JOB", "TEAM", "WORK", "YEARS", "YEAR",
  "REQUIRED", "PREFERRED", "BONUS", "SKILLS", "EXPERIENCE", "BACHELOR", "MASTER",
  "DEGREE", "DIPLOMA", "CERTIFICATE", "CERTIFICATION", "MANDATORY", "OPTIONAL",
]);

const KNOWN_MULTI_CANONICAL = Object.keys(SKILLS);

// Inline modifier signals
const MANDATORY_PREREQ_REGEX =
  /\b(?:must\s+have|mandatory|strictly\s+required|hard\s+prerequisite|essential\s+requirement|non[- ]negotiable|prerequisite)\b/i;

const OPTIONAL_MODIFIER_REGEX =
  /\b(?:is\s+preferred(?:\s+but\s+not\s+required)?|preferred\s+but\s+not\s+required|not\s+required|optional|nice\s+to\s+have|a\s+plus|bonus|good\s+to\s+have|advantageous|desirable)\b/i;

const NEGATION_EXCLUDE_REGEX =
  /\b(?:no\s+need\s+for|not\s+looking\s+for|without\s+requiring|do\s+not\s+need)\b/i;

const NO_PRIOR_EXP_REGEX =
  /\b(?:no\s+prior\s+(?:work\s+)?experience\s+required|0\s*(?:\+|-\s*\d+)?\s*years?\s+(?:of\s+)?experience|freshers?\s+(?:welcome|eligible|may\s+apply)|entry[- ]level\s+(?:no\s+experience|role\s+accepting\s+projects?))\b/i;

const ACCEPTS_PROJECTS_OR_INTERNSHIPS_REGEX =
  /\b(?:(?:(?:personal|academic|college|class)(?:\s*(?:,|\/|or|and)\s*|\s+))*projects?\s*(?:,|\/|\bor\b|\band\b)?\s*(?:internships?)?\s*(?:accepted|count|qualify|equivalent)|equivalent\s+(?:academic|project|internship)\s+(?:experience|work)|strong\s+(?:academic\s+)?projects?\s+in\s+lieu\s+of\s+(?:work\s+)?experience|internships?\s+(?:or|and)\s+projects?\s+accepted)\b/i;

const COMPLETED_GRAD_REQUIRED_REGEX =
  /\b(?:must\s+have\s+already\s+graduated|completed\s+(?:bachelor|master|degree|diploma)|degree\s+must\s+be\s+completed|no\s+current\s+students|graduated\s+candidates?\s+only)\b/i;

const DEGREE_EQUIVALENT_EXP_REGEX =
  /\b(?:or\s+(?:(\d+)\+?\s*years?\s+(?:of\s+)?)?equivalent\s+(?:practical\s+)?experience|or\s+equivalent\s+industry\s+experience)\b/i;

// Known technical certifications (anchored tightly so trailing "and Node.js" isn't consumed)
const CERTIFICATION_PATTERNS = [
  { key: "aws_certified", label: "AWS Certification", regex: /\baws\s+certified(?:\s+(?:solutions\s+architect|developer|sysops\s+administrator|devops\s+engineer|cloud\s+practitioner|machine\s+learning|security|database|data\s+analytics|associate|professional|specialty))*\b/i },
  { key: "azure_certified", label: "Microsoft Azure Certification", regex: /\b(?:microsoft\s+)?azure\s+(?:certified|administrator|developer|solutions\s+architect|fundamentals)\b/i },
  { key: "gcp_certified", label: "Google Cloud Certification", regex: /\b(?:google\s+cloud|gcp)\s+(?:certified|professional|associate)\b/i },
  { key: "ckad_cka", label: "Kubernetes Certification (CKA/CKAD)", regex: /\b(?:ckad|cka|cks|certified\s+kubernetes)\b/i },
  { key: "pmp", label: "PMP Certification", regex: /\bpmp(?:\s+certification|\s+certified)?\b/i },
  { key: "scrum", label: "Scrum Certification", regex: /\b(?:certified\s+scrum\s+master|csm|psm)\b/i },
  { key: "security_plus", label: "CompTIA Security+ / CISSP", regex: /\b(?:comptia\s+security\+|cissp|ceh)\b/i },
  { key: "ccna", label: "Cisco CCNA", regex: /\bccna\b/i },
  { key: "oracle_cert", label: "Oracle Java Certification", regex: /\boracle\s+certified\b/i },
];

// Explicit engineering responsibilities taxonomy (conservative verb-object matching, not broad noun similarity)
const RESPONSIBILITY_ACTIVITIES = [
  {
    key: "api_development",
    label: "Full-stack, web & backend API development",
    jdRegex: /\b(?:build|design|develop|maintain|implement|architect|create)(?:ing)?\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:rest(?:ful)?\s*apis?|graphql\s*apis?|backend\s+(?:services?|systems?|endpoints?|apis?)|microservices?|server[- ]side\s+endpoints?|full[- ]?stack\s+(?:web\s+)?(?:applications?|platforms?|systems?)|web\s+applications?)\b/i,
    resumeRegex: /\b(?:built|designed|developed|engineered|implemented|architected|maintained|created)\s+(?:[a-z0-9+.#-]+\s+){0,6}(?:rest(?:ful)?\s*apis?|graphql\s*apis?|apis?|endpoints?|routes?|backend\s+(?:services?|systems?)|microservices?|full[- ]?stack\s+(?:[a-z0-9-]+\s+){0,3}(?:platform|application|app|system|web\s+app)|web\s+applications?)\b/i,
  },
  {
    key: "database_design",
    label: "Database operations & backend data management",
    jdRegex: /\b(?:design|model|optimize|manage|maintain|implement|perform|work\s+with)(?:ing)?\s+(?:[a-z0-9+.#-]+\s+){0,4}(?:database\s+(?:schemas?|queries|models?|operations?|services?|persistence)|databases?|sql\s+queries|relational\s+databases?|data\s+models?|indexing|crud\s+operations?)\b/i,
    resumeRegex: /\b(?:designed|modeled|normalized|optimized|indexed|migrated|wrote|built|implemented|configured|integrated|queried|managed|worked\s+with)\s+(?:[a-z0-9+.#-]+\s+){0,6}(?:database\s+(?:schemas?|queries|operations?|persistence|services?)|schemas?|databases?|sql\s+queries|queries|data\s+models?|migrations?|row[- ]level\s+security|postgresql|mongodb|mysql|redis|supabase|n\+1)\b/i,
  },
  {
    key: "auth_security",
    label: "Authentication, authorization & access control",
    jdRegex: /\b(?:implement|design|build|manage|secure|integrate)(?:ing)?\s+(?:[a-z0-9+.#-]+\s+){0,4}(?:authentication|authorization|access\s+control|rbac|role[- ]based\s+access|oauth|jwt\s+auth(?:entication)?|user\s+auth(?:entication)?)\b/i,
    resumeRegex: /\b(?:implemented|designed|built|integrated|added|secured|configured)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:authentication|authorization|role[- ]based\s+access(?:\s+control)?|rbac|oauth|jwt(?:\s+auth(?:entication)?)?|email\s+verification\s+auth(?:entication)?|row[- ]level\s+security|password\s+hashing)\b/i,
  },
  {
    key: "frontend_development",
    label: "Frontend UI & component development",
    jdRegex: /\b(?:build|develop|create|implement|craft)(?:ing)?\s+(?:[a-z0-9-]+\s+){0,3}(?:responsive\s+ui|user\s+interfaces?|frontend\s+(?:components?|applications?|pages?)|web\s+interfaces?|dashboards?)\b/i,
    resumeRegex: /\b(?:built|developed|implemented|created|designed)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:frontend|ui|user\s+interfaces?|components?|dashboards?|responsive\s+pages?|views?)\b/i,
  },
  {
    key: "automated_testing",
    label: "Automated testing & quality verification",
    jdRegex: /\b(?:writ(?:e|ing)|build(?:ing)?|maintain(?:ing)?|implement(?:ing)?|run(?:ning)?)\s+(?:[a-z0-9-]+\s+){0,3}(?:unit\s+tests?|integration\s+tests?|end[- ]to[- ]end\s+tests?|e2e|automated\s+tests?|test\s+suites?)\b/i,
    resumeRegex: /\b(?:wrote|built|implemented|added|created|maintained|ran)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:unit\s+tests?|integration\s+tests?|regression\s+(?:test\s+)?suites?|e2e|automated\s+tests?|test\s+suites?)\b/i,
  },
  {
    key: "deployment_cicd",
    label: "Deployment, containers & CI/CD",
    jdRegex: /\b(?:deploy(?:ing)?|containeriz(?:e|ing)|manage|automat(?:e|ing))\s+(?:[a-z0-9-]+\s+){0,3}(?:ci\/cd\s+pipelines?|deployments?|docker\s+containers?|cloud\s+services?|staging|production\s+releases?)\b/i,
    resumeRegex: /\b(?:deployed|containerized|configured|automated|built|shipped)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:ci\/cd|pipelines?|docker|containers?|deployments?|staging|production)\b/i,
  },
  {
    key: "debugging_optimization",
    label: "Debugging, maintenance & performance optimization",
    jdRegex: /\b(?:debug(?:ging)?|troubleshoot(?:ing)?|resolv(?:e|ing)|fix(?:ing)?|optimi(?:z|s)(?:e|ing)|maintain(?:ing)?)(?:\s+(?:and|or)\s+(?:debug(?:ging)?|troubleshoot(?:ing)?|resolv(?:e|ing)|fix(?:ing)?|optimi(?:z|s)(?:e|ing)|maintain(?:ing)?))?\s+(?:[a-z0-9-]+\s+){0,4}(?:performance\s+bottlenecks?|production\s+(?:issues?|services?)|application\s+(?:issues?|modules?)|regression\s+bugs?|bugs?|issues?|latency|memory\s+leaks?|defects?|reliability|existing\s+(?:systems?|codebases?|services?))\b/i,
    resumeRegex: /\b(?:debugged|troubleshot|resolved|fixed|eliminated|optimized|reduced|profiled|maintained|refactored|patched)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:bottlenecks?|race\s+conditions?|deadlocks?|latency|response\s+time|load\s+time|defects?|bugs?|regression\s+bugs?|issues?|memory\s+leaks?|queries|services?|codebases?|endpoints?)\b/i,
  },
  {
    key: "data_analysis",
    label: "Data processing, ETL & analytics",
    jdRegex: /\b(?:clean(?:ing)?|analy(?:z|s)(?:e|ing)|process(?:ing)?|build(?:ing)?)\s+(?:[a-z0-9-]+\s+){0,3}(?:datasets?|data\s+pipelines?|etl\s+workflows?|data\s+analysis|dashboards?|reports?)\b/i,
    resumeRegex: /\b(?:processed|analyzed|cleaned|built|designed|engineered)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:datasets?|data\s+pipelines?|etl|analytics|metrics\s+reports?|dataframes?)\b/i,
  },
  {
    key: "ml_model_training",
    label: "Model training & evaluation",
    jdRegex: /\b(?:train(?:ing)?|evaluat(?:e|ing)|fine[- ]tun(?:e|ing)|deploy(?:ing)?)\s+(?:[a-z0-9-]+\s+){0,3}(?:ml\s+models?|machine\s+learning\s+models?|deep\s+learning|nlp\s+pipelines?|classifiers?)\b/i,
    resumeRegex: /\b(?:trained|evaluated|fine[- ]tuned|benchmarked|built|deployed)\s+(?:[a-z0-9+.#-]+\s+){0,5}(?:models?|classifiers?|neural\s+networks?|nlp\s+pipelines?|cross[- ]validation|f1)\b/i,
  },
];

// Explicit non-dictionary technology tokens conservatively allowed only inside explicit tech-list contexts
const KNOWN_OUT_OF_DICT_TECH_HINT_REGEX =
  /\b(?:elixir|phoenix|erlang|haskell|scala|clojure|groovy|perl|ruby|rails|ruby\s+on\s+rails|laravel|symfony|php|swift|dart|flutter|svelte|solidjs|remix|astro|nuxt|nestjs|trpc|prisma|drizzle|typeorm|hibernate|kafka|rabbitmq|celery|airflow|dbt|snowflake|bigquery|redshift|spark|hadoop|terraform|ansible|pulumi|helm|prometheus|grafana|jenkins|gitlab\s+ci|github\s+actions|nginx|caddy|vhdl|systemverilog|verilog|freertos|matlab|simulink|solidity|hardhat|foundry|grpc|protobuf|storybook|vitest|cypress|locust)\b/gi;

const SOFT_SKILL_PATTERNS = [
  {
    key: "communication",
    name: "Communication",
    regex: /\b(?:(?:strong|good|effective|verbal|written)\s+)?communication(?:\s+skills?)?\b/i,
  },
  {
    key: "teamwork",
    name: "Teamwork & Collaboration",
    regex: /\b(?:teamwork|team\s+player|cross[- ]functional\s+collaboration|collaborat(?:e|ing)\s+with)\b/i,
  },
  {
    key: "leadership",
    name: "Leadership & Mentoring",
    regex: /\b(?:leadership|mentor(?:ing|ship)?|team\s+lead(?:ership)?)\b/i,
  },
  {
    key: "problemSolving",
    name: "Problem Solving",
    regex: /\b(?:problem[- ]solving|analytical\s+thinking)\b/i,
  },
];

/**
 * Segments JD lines into typed sections (`required`, `preferred`, `responsibilities`,
 * `education`, `company_noise`, `general`) while preserving section order and stripping noise.
 */
const segmentJobDescription = (jobDescription) => {
  const preprocessJdText = (rawText) => {
    // Expand explicit inline heading transitions only when preceded by sentence/space delimiter + colon,
    // never on lowercase prose words like "experience with preferred frameworks".
    return String(rawText || "")
      .replace(/[\u00A0\u200B]/g, " ")
      .replace(
        /(^|[.;]\s+|\s{2,})((?:Required|Preferred|Minimum|Basic|Optional|Bonus|Desirable)\s+(?:Skills?|Qualifications?|Requirements?|Experience)|Nice\s+to\s+Have|Good\s+to\s+Have|Responsibilities|Key\s+Responsibilities)\s*:\s*/g,
        "$1\n$2:\n"
      );
  };

  const rawLines = preprocessJdText(jobDescription)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks = {
    general: [],
    required: [],
    preferred: [],
    responsibilities: [],
    education: [],
    company_noise: [],
  };

  let current = "general";

  for (const line of rawLines) {
    // Strip Markdown heading (#), bold/italic wrappers (* / _), leading bullets, and trailing colon spacing
    const strippedLine = line
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-•●▪◦*]+\s*/, "")
      .replace(/[*_]{1,3}/g, "")
      .replace(/\s+:\s*$/, ":")
      .trim();

    const cleanHeading = strippedLine
      .replace(/[:\-–—|]+$/, "")
      .replace(/\s*\([^)]{1,35}\)\s*$/, "")
      .trim();
    let switched = false;

    if (cleanHeading.length <= 60 && !/[.!?]$/.test(cleanHeading)) {
      for (const [secKey, pat] of Object.entries(JD_SECTION_PATTERNS)) {
        if (pat.test(cleanHeading)) {
          current = secKey;
          switched = true;
          break;
        }
      }
    }
    if (switched) {
      // Tag whether heading explicitly declares mandatory hard prerequisites ("Must Have" / "Mandatory")
      blocks._currentHeadingIsMustHave = /\b(?:must\s+have|mandatory|essential\s+requirements?|hard\s+prerequisites?)\b/i.test(
        cleanHeading
      );
      continue;
    }

    // Check inline prefix like "Preferred Skills: Docker, Kubernetes" or "**Preferred Skills :** Docker"
    let matchedInline = false;
    const inlineNormalized = strippedLine.replace(/\s+:/g, ":");
    for (const { key, regex } of INLINE_SECTION_PREFIXES) {
      if (regex.test(inlineNormalized)) {
        const bodyAfterPrefix = inlineNormalized.replace(regex, "").trim();
        current = key;
        blocks._currentHeadingIsMustHave = /\b(?:must\s+have|mandatory|essential\s+requirements?|hard\s+prerequisites?)\b/i.test(
          inlineNormalized.split(":")[0] || ""
        );
        if (bodyAfterPrefix) {
          blocks[key].push({
            text: bodyAfterPrefix,
            sourceSection: key,
            rawLine: line,
            headingMustHave: Boolean(blocks._currentHeadingIsMustHave),
          });
        }
        matchedInline = true;
        break;
      }
    }
    if (matchedInline) continue;

    blocks[current].push({
      text: line,
      sourceSection: current,
      rawLine: line,
      headingMustHave: Boolean(blocks._currentHeadingIsMustHave),
    });
  }

  return { blocks, rawLines };
};

/**
 * Splits a block line into individual sentence/bullet clauses for accurate AND / OR / negation handling.
 */
const splitClauses = (lineText) => {
  const clean = stripBulletPrefix(lineText);
  if (!clean) return [];
  // Split at sentence boundaries or semicolons while keeping decimal numbers / abbreviations intact
  return clean
    .split(/\s*;\s*|\.(?=\s+[A-Z0-9]|$)/)
    .map((c) => c.trim())
    .filter(Boolean);
};

/**
 * Extracts explicit non-dictionary technologies conservatively using curated tech terms
 * OR unambiguous camelCase/PascalCase compound identifiers in explicit tech requirement clauses.
 */
const extractConservativeUnfamiliarTechs = (clauseText) => {
  const found = [];
  const seen = new Set();
  KNOWN_OUT_OF_DICT_TECH_HINT_REGEX.lastIndex = 0;
  let m;
  while ((m = KNOWN_OUT_OF_DICT_TECH_HINT_REGEX.exec(clauseText)) !== null) {
    const val = m[0].trim();
    const lower = val.toLowerCase();
    if (!seen.has(lower) && extractSkills(val).length === 0) {
      seen.add(lower);
      found.push({ type: "custom", key: `custom:${lower}`, name: val });
    }
  }
  return found;
};

/**
 * Parses a clause containing technical skills into requirement group objects:
 * supports ALL, ANY_OF ("Java or Python", "React or Angular, and Node.js"),
 * and MIN_COUNT ("At least one of AWS, Azure or GCP", "At least two of Java, Python and C++").
 */
const parseSkillGroupsFromClause = (clauseText, priority, isMandatoryPrerequisite) => {
  const techCanonicalKeys = extractSkills(clauseText, { category: "technical" });
  const unfamiliarTechs = extractConservativeUnfamiliarTechs(clauseText);

  const resolveItems = (subText) => {
    const canon = extractSkills(subText, { category: "technical" }).map((key) => ({
      type: "canonical",
      key,
      name: SKILLS[key]?.name || key,
    }));
    const custom = extractConservativeUnfamiliarTechs(subText);
    const seenKeys = new Set();
    const merged = [];
    for (const item of [...canon, ...custom]) {
      if (!seenKeys.has(item.key)) {
        seenKeys.add(item.key);
        merged.push(item);
      }
    }
    return merged;
  };

  if (techCanonicalKeys.length === 0 && unfamiliarTechs.length === 0) {
    return [];
  }

  // Pattern 1: "At least one/two/three/2 of A, B, or C"
  const minCountMatch = clauseText.match(
    /\bat\s+least\s+(one|two|three|four|\d+)\s+(?:of|from)\s+([^.;]+)/i
  );
  if (minCountMatch) {
    const wordToNum = { one: 1, two: 2, three: 3, four: 4 };
    const rawNum = minCountMatch[1].toLowerCase();
    const minRequired = wordToNum[rawNum] || Number(rawNum) || 1;
    const listItems = resolveItems(minCountMatch[2]);
    if (listItems.length >= 2) {
      const clampedMin = Math.min(minRequired, listItems.length);
      const groups = [
        {
          operator: clampedMin === 1 ? "ANY_OF" : "MIN_COUNT",
          minRequired: clampedMin,
          items: listItems,
          priority,
          isMandatoryPrerequisite,
          rawText: clauseText,
        },
      ];
      // Also capture skills mentioned outside the "at least N of ..." span cleanly
      const remainderText = clauseText.replace(minCountMatch[0], " ");
      for (const item of resolveItems(remainderText)) {
        if (!listItems.some((li) => li.key === item.key)) {
          groups.push({
            operator: "ALL",
            minRequired: 1,
            items: [item],
            priority,
            isMandatoryPrerequisite,
            rawText: clauseText,
          });
        }
      }
      return groups;
    }
  }

  // Pattern 2: Mixed AND/OR chunks e.g. "React or Angular, and Node.js" or "Java or Python"
  const groups = [];
  // Split top-level conjuncts on ", and " or " and " when an OR exists elsewhere, or ";"
  const andChunks = clauseText.split(/\s*,\s*and\s+|\s+\band\b\s+(?![^,]*\bor\b)/i);

  for (const chunk of andChunks) {
    const chunkItems = resolveItems(chunk);
    if (chunkItems.length === 0) continue;

    // Does this specific chunk express alternatives with "or" / "/"?
    const hasOrSeparator =
      /\b(?:or|either)\b/i.test(chunk) ||
      /[a-z0-9+#.]+\s*\/\s*[a-z0-9+#.]+/i.test(chunk.replace(/ci\/cd|ui\/ux/gi, ""));

    if (hasOrSeparator && chunkItems.length >= 2) {
      // Split carefully on ` and ` inside OR chunks if needed? Wait: if chunk has `A or B` cleanly -> ANY_OF
      // Check sub-clauses split by `,` when not trailing list `A, B, or C`
      const parts = chunk.split(/\s*,\s*(?!or\b|and\b)/i);
      const hasMixedCommaListAndStandalone =
        parts.length >= 2 &&
        parts.some((p) => /\bor\b/i.test(p)) &&
        parts.some((p) => !/\bor\b/i.test(p) && resolveItems(p).length === 1 && !/\b(?:experience|skills?|using|with)\b/i.test(p));

      if (!hasMixedCommaListAndStandalone) {
        groups.push({
          operator: "ANY_OF",
          minRequired: 1,
          items: chunkItems,
          priority,
          isMandatoryPrerequisite,
          rawText: clauseText,
        });
        continue;
      }

      for (const part of parts) {
        const subItems = resolveItems(part);
        if (subItems.length === 0) continue;
        if (/\bor\b/i.test(part) && subItems.length >= 2) {
          groups.push({
            operator: "ANY_OF",
            minRequired: 1,
            items: subItems,
            priority,
            isMandatoryPrerequisite,
            rawText: clauseText,
          });
        } else {
          for (const item of subItems) {
            groups.push({
              operator: "ALL",
              minRequired: 1,
              items: [item],
              priority,
              isMandatoryPrerequisite,
              rawText: clauseText,
            });
          }
        }
      }
    } else {
      for (const item of chunkItems) {
        groups.push({
          operator: "ALL",
          minRequired: 1,
          items: [item],
          priority,
          isMandatoryPrerequisite,
          rawText: clauseText,
        });
      }
    }
  }

  return groups;
};

/**
 * Deduplicates skill groups and resolves duplicate/contradictory priority rules:
 * - Explicit mandatory/required takes precedence over duplicate preferred mentions
 * - Contradictory required-vs-optional modifiers on the SAME single skill inside explicit modifier statements mark it ambiguous/contradictory.
 */
const mergeAndDeduplicateGroups = (rawGroups) => {
  const singleMap = new Map(); // skillKey -> entry
  const compositeGroups = [];
  const seenCompositeSigs = new Set();

  for (const g of rawGroups) {
    if (g.items.length === 1) {
      const k = g.items[0].key;
      const existing = singleMap.get(k);
      if (!existing) {
        singleMap.set(k, { ...g, contradictory: false });
      } else {
        // Explicit modifier conflict (e.g. one line insists mandatory while another says "Docker is optional / not required")
        const explicitConflict =
          (existing.explicitRequiredModifier && g.explicitOptionalModifier) ||
          (existing.explicitOptionalModifier && g.explicitRequiredModifier);

        if (explicitConflict) {
          existing.contradictory = true;
          existing.rawText = `${existing.rawText} | CONFLICT: ${g.rawText}`;
        } else {
          // Non-contradictory duplicate: required takes precedence over preferred
          if (g.priority === "required") existing.priority = "required";
          if (g.isMandatoryPrerequisite) existing.isMandatoryPrerequisite = true;
          if (g.explicitRequiredModifier) existing.explicitRequiredModifier = true;
          if (g.explicitOptionalModifier) existing.explicitOptionalModifier = true;
        }
      }
    } else {
      const sig = `${g.operator}:${g.minRequired}:${g.items
        .map((i) => i.key)
        .sort()
        .join(",")}`;
      if (!seenCompositeSigs.has(sig)) {
        seenCompositeSigs.add(sig);
        compositeGroups.push({ ...g, contradictory: false });
      }
    }
  }

  // Remove standalone duplicates from preferred if covered unambiguously by a required group
  const requiredCoveredSingles = new Set();
  for (const [k, g] of singleMap.entries()) {
    if (g.priority === "required" && !g.contradictory) requiredCoveredSingles.add(k);
  }
  for (const cg of compositeGroups) {
    if (cg.priority === "required") {
      for (const item of cg.items) requiredCoveredSingles.add(item.key);
    }
  }

  const allGroups = [...singleMap.values(), ...compositeGroups];
  const requiredSkillGroups = allGroups.filter((g) => g.priority === "required" || g.contradictory);
  const preferredSkillGroups = allGroups.filter(
    (g) =>
      g.priority === "preferred" &&
      !g.contradictory &&
      !(g.items.length === 1 && requiredCoveredSingles.has(g.items[0].key))
  );

  return { requiredSkillGroups, preferredSkillGroups };
};

/**
 * Extracts explicit years of professional experience requirement from JD clauses.
 */
const parseExperienceExpectation = (jdText, requiredAndGeneralLines) => {
  if (NO_PRIOR_EXP_REGEX.test(jdText)) {
    return {
      mode: "none_required",
      minYears: 0,
      acceptsProjectsOrInternships: true,
      rawText: jdText.match(NO_PRIOR_EXP_REGEX)?.[0] || "No prior experience required",
    };
  }

  const acceptsProjectsOrInternships = ACCEPTS_PROJECTS_OR_INTERNSHIPS_REGEX.test(jdText);

  let minYears = null;
  let minMonthsExplicit = null;
  let sourceLine = null;
  const YEAR_REQ_PATTERNS = [
    /\b(?:minimum(?:\s+of)?|at\s+least|min\.?)\s+(\d+)\+?\s*years?\s+(?:of\s+)?(?:[a-z0-9+/.-]+\s+){0,4}experience\b/i,
    /\b(\d+)\+\s*years?\s+(?:of\s+)?(?:[a-z0-9+/.-]+\s+){0,4}experience\b/i,
    /\b(\d+)\s*[-–—to]+\s*\d+\s*years?\s+(?:of\s+)?(?:[a-z0-9+/.-]+\s+){0,4}experience\b/i,
    /\bexperience\s*(?::|of)\s*(\d+)\+?\s*years?\b/i,
  ];
  const MONTH_REQ_REGEX =
    /\b(?:minimum(?:\s+of)?|at\s+least|min\.?)\s+(\d+)\+?\s*months?\s+(?:of\s+)?(?:[a-z0-9+/.-]+\s+){0,4}experience\b/i;

  for (const line of requiredAndGeneralLines) {
    // Skip company overview lines ("10 years of industry leadership")
    if (/\b(?:our\s+company|we\s+have\s+been|founded|for\s+over)\b/i.test(line)) continue;
    // Skip degree-or-equivalent-experience clauses (handled cleanly in qualificationMatcher)
    if (DEGREE_EQUIVALENT_EXP_REGEX.test(line) && /\b(?:bachelor|master|phd|degree|diploma)\b/i.test(line)) {
      continue;
    }
    for (const pat of YEAR_REQ_PATTERNS) {
      const m = line.match(pat);
      if (m) {
        const yrs = Number(m[1]);
        if (Number.isFinite(yrs) && yrs > 0 && yrs <= 25) {
          if (minYears === null || yrs > minYears) {
            minYears = yrs;
            sourceLine = line;
          }
        }
      }
    }
    const mm = line.match(MONTH_REQ_REGEX);
    if (mm && minYears === null) {
      const mos = Number(mm[1]);
      if (Number.isFinite(mos) && mos > 0 && mos <= 120) {
        if (minMonthsExplicit === null || mos > minMonthsExplicit) {
          minMonthsExplicit = mos;
          sourceLine = line;
        }
      }
    }
  }

  if (minYears === null && minMonthsExplicit === null) {
    return {
      mode: acceptsProjectsOrInternships ? "projects_accepted" : "unspecified",
      minYears: null,
      minMonths: null,
      acceptsProjectsOrInternships,
      rawText: null,
    };
  }

  return {
    mode: "explicit_years",
    minYears: minYears !== null ? minYears : Math.round((minMonthsExplicit / 12) * 100) / 100,
    minMonths: minYears !== null ? minYears * 12 : minMonthsExplicit,
    acceptsProjectsOrInternships,
    rawText: sourceLine,
  };
};

/**
 * Extracts structured education, field, equivalent pathway, graduation, and cert expectations.
 */
const parseQualificationExpectations = (clauses) => {
  let requiredDegreeLevel = null; // "phd" | "master" | "bachelor" | "associate_diploma"
  let targetFields = [];
  let allowsRelatedFields = false;
  let allowsEquivalentExperience = false;
  let equivalentExperienceYears = null;
  let requiresCompletedGraduation = false;
  let degreeRawText = null;
  let priority = "required";

  const certifications = [];
  const seenCerts = new Set();

  for (const item of clauses) {
    if (item.sourceSection === "company_noise") continue;
    const text = item.text;

    // Degree requirements
    const hasDegreeMention =
      /\b(?:phd|doctorate|master(?:'s)?|m\.?tech|m\.?s\.?|mba|bachelor(?:'s)?|b\.?tech|b\.?e\.?|b\.?sc|bca|b\.?\s?a\.?|associate\s+degree|diploma|university\s+degree)\b/i.test(
        text
      );

    if (hasDegreeMention) {
      const isOptionalDegree = OPTIONAL_MODIFIER_REGEX.test(text) || item.sourceSection === "preferred";
      if (!isOptionalDegree || requiredDegreeLevel === null) {
        priority = isOptionalDegree ? "preferred" : "required";
        degreeRawText = text;
        if (/\b(?:phd|doctorate)\b/i.test(text)) requiredDegreeLevel = "phd";
        else if (/\b(?:master(?:'s)?|m\.?tech|m\.?s\.?|mba)\b/i.test(text)) requiredDegreeLevel = "master";
        else if (/\b(?:bachelor(?:'s)?|b\.?tech|b\.?e\.?|b\.?sc|bca|b\.?\s?a\.?|undergraduate|college\s+degree|university\s+degree)\b/i.test(text)) {
          requiredDegreeLevel = "bachelor";
        } else {
          requiredDegreeLevel = "associate_diploma";
        }

        const eqMatch = text.match(DEGREE_EQUIVALENT_EXP_REGEX);
        if (eqMatch) {
          allowsEquivalentExperience = true;
          if (eqMatch[1]) equivalentExperienceYears = Number(eqMatch[1]);
        }

        if (COMPLETED_GRAD_REQUIRED_REGEX.test(text)) {
          requiresCompletedGraduation = true;
        }

        if (
          /\b(?:or\s+(?:a\s+)?related(?:\s+(?:technical|engineering|scientific|quantitative|computing))?\s+(?:field|discipline|major|degree|branch)|related(?:\s+(?:technical|engineering|scientific|quantitative|computing))?\s+(?:field|discipline|major|degree|branch)|similar\s+(?:technical\s+)?field|equivalent\s+technical\s+degree)\b/i.test(
            text
          )
        ) {
          allowsRelatedFields = true;
        }

        const textWithoutCompoundEng = text.replace(
          /\b(?:computer\s+science\s+(?:&|and)\s+engineering|software\s+engineering|information\s+science\s+(?:&|and)\s+engineering)\b/gi,
          " "
        );
        const fieldPatterns = [
          { field: "computer_science", regex: /\b(?:computer\s+science|cs\b|cse\b|software\s+engineering|computing|computational\s+science)\b/i },
          { field: "information_technology", regex: /\b(?:information\s+technology|it\b|information\s+systems)\b/i },
          { field: "data_science", regex: /\b(?:data\s+science|artificial\s+intelligence|machine\s+learning|statistics)\b/i },
          { field: "electrical_electronics", regex: /\b(?:electrical(?:\s+engineering)?|electronics(?:\s+and\s+communication)?|ece\b|eee\b)\b/i },
        ];
        for (const fp of fieldPatterns) {
          if (fp.regex.test(text) && !targetFields.includes(fp.field)) {
            targetFields.push(fp.field);
          }
        }
        if (
          /\b(?:engineering|mathematics|math|quantitative|stem)\b/i.test(textWithoutCompoundEng) &&
          !targetFields.includes("engineering_stem")
        ) {
          targetFields.push("engineering_stem");
        }
      }
    }

    if (COMPLETED_GRAD_REQUIRED_REGEX.test(text)) {
      requiresCompletedGraduation = true;
    }

    // Certifications
    for (const cert of CERTIFICATION_PATTERNS) {
      if (cert.regex.test(text) && !seenCerts.has(cert.key)) {
        seenCerts.add(cert.key);
        const isPref =
          OPTIONAL_MODIFIER_REGEX.test(text) || item.sourceSection === "preferred";
        const isMandatory =
          !isPref &&
          (MANDATORY_PREREQ_REGEX.test(text) || item.sourceSection === "required");
        certifications.push({
          key: cert.key,
          label: cert.label,
          mandatory: isMandatory,
          priority: isPref ? "preferred" : "required",
          rawText: text,
        });
      }
    }
  }

  return {
    degreeRequirement: requiredDegreeLevel
      ? {
          level: requiredDegreeLevel,
          targetFields,
          allowsRelatedFields,
          allowsEquivalentExperience,
          equivalentExperienceYears,
          requiresCompletedGraduation,
          priority,
          rawText: degreeRawText,
        }
      : null,
    certifications,
  };
};

/**
 * Main Job Description parser returning deterministic requirement groups,
 * experience/qualification criteria, responsibilities, soft skills, and sparsity metadata.
 */
const parseJobRequirements = (jobDescription) => {
  const { blocks, rawLines } = segmentJobDescription(jobDescription);
  const allActiveClauses = [];

  for (const [secKey, lineObjs] of Object.entries(blocks)) {
    if (secKey === "company_noise" || !Array.isArray(lineObjs)) continue;
    for (const lineObj of lineObjs) {
      for (const clause of splitClauses(lineObj.text)) {
        allActiveClauses.push({
          text: clause,
          sourceSection: secKey,
          headingMustHave: Boolean(lineObj.headingMustHave),
        });
      }
    }
  }

  const rawSkillGroups = [];
  const ambiguousNotes = [];

  for (const clause of allActiveClauses) {
    const text = clause.text;
    // Skip company marketing prose disguised inside general intro lines
    if (
      clause.sourceSection === "general" &&
      /\b(?:our\s+platform\s+serves|we\s+offer\s+competitive|we\s+are\s+a\s+fast[- ]growing|fortune\s+500|join\s+our\s+mission)\b/i.test(
        text
      ) &&
      !MANDATORY_PREREQ_REGEX.test(text)
    ) {
      continue;
    }

    if (NEGATION_EXCLUDE_REGEX.test(text)) {
      ambiguousNotes.push(`Excluded negated requirement phrase: "${text.slice(0, 80)}"`);
      continue;
    }

    const explicitOpt = OPTIONAL_MODIFIER_REGEX.test(text);
    const explicitReq = MANDATORY_PREREQ_REGEX.test(text) || Boolean(clause.headingMustHave);

    // Inside unheaded general text, do not auto-classify casual prose unless action/skill cue exists
    let priority = clause.sourceSection === "preferred" ? "preferred" : "required";
    if (explicitOpt && !explicitReq) {
      priority = "preferred";
    } else if (explicitReq) {
      priority = "required";
    }

    const isMandatoryPrerequisite =
      explicitReq && !explicitOpt;

    // Strip certification titles (e.g. "AWS Certified Solutions Architect") before
    // extracting technical skill groups so a certification requirement isn't
    // double-counted as a separate mandatory AWS skill prerequisite.
    let skillClauseText = text;
    for (const cert of CERTIFICATION_PATTERNS) {
      skillClauseText = skillClauseText.replace(new RegExp(cert.regex.source, "gi"), " ");
    }

    const groups = parseSkillGroupsFromClause(
      skillClauseText.trim(),
      priority,
      isMandatoryPrerequisite
    );
    for (const g of groups) {
      g.explicitOptionalModifier = explicitOpt;
      g.explicitRequiredModifier = explicitReq;
      rawSkillGroups.push(g);
    }
  }

  const { requiredSkillGroups, preferredSkillGroups } =
    mergeAndDeduplicateGroups(rawSkillGroups);

  // Extract responsibilities from responsibilities, required, and general blocks (excluding company_noise)
  const nonNoiseText = allActiveClauses.map((c) => c.text).join("\n");
  const responsibilities = [];
  for (const act of RESPONSIBILITY_ACTIVITIES) {
    if (act.jdRegex.test(nonNoiseText)) {
      responsibilities.push({
        key: act.key,
        label: act.label,
        resumeRegex: act.resumeRegex,
      });
    }
  }

  // Extract explicitly requested soft skills outside company_noise
  const requestedSoftSkills = SOFT_SKILL_PATTERNS.filter((s) =>
    s.regex.test(nonNoiseText)
  ).map((s) => ({
    key: s.key,
    name: s.name,
  }));

  const experienceLines = allActiveClauses
    .filter((c) => c.sourceSection !== "preferred")
    .map((c) => c.text);
  const experienceExpectation = parseExperienceExpectation(
    nonNoiseText,
    experienceLines
  );

  const qualificationExpectation = parseQualificationExpectations(allActiveClauses);

  const totalExtractableSignals =
    requiredSkillGroups.length +
    preferredSkillGroups.length +
    responsibilities.length +
    requestedSoftSkills.length +
    (experienceExpectation.minYears !== null ? 1 : 0) +
    (qualificationExpectation.degreeRequirement ? 1 : 0) +
    qualificationExpectation.certifications.length;

  const jdWordCount = String(jobDescription || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  // Concise JDs with real actionable requirements pass! Only empty/marketing-only JDs with 0 requirements fail.
  const hasAssessableJdContent =
    String(jobDescription || "").trim().length > 0 &&
    totalExtractableSignals >= 1;

  const isSparseJd =
    hasAssessableJdContent &&
    totalExtractableSignals <= 3 &&
    preferredSkillGroups.length === 0 &&
    responsibilities.length === 0 &&
    jdWordCount < 35;

  return {
    blocks,
    rawLines,
    jdWordCount,
    hasAssessableJdContent,
    isSparseJd,
    sparseJdNotice: isSparseJd
      ? "Sparse job description provides only a narrow set of explicit criteria; high coverage of these criteria does not establish comprehensive role suitability."
      : null,
    requiredSkillGroups,
    preferredSkillGroups,
    responsibilities,
    requestedSoftSkills,
    experienceExpectation,
    qualificationExpectation,
    ambiguousNotes,
    knownCanonicalCount: KNOWN_MULTI_CANONICAL.length,
  };
};

module.exports = {
  parseJobRequirements,
  segmentJobDescription,
  RESPONSIBILITY_ACTIVITIES,
};
