const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

const PHONE_LABEL_CONTEXT_REGEX =
  /(?:phone|ph|tel|telephone|mobile|mob|cell|contact|call|whatsapp)\s*[:\-–]?\s*$/i;

const REJECTED_ID_CONTEXT_REGEX =
  /(?:reg(?:istration)?\s*(?:no|number|id)?|roll\s*(?:no|number)?|student\s*id|enrollment|cert(?:ificate|ification)?\s*(?:no|id)?|license\s*(?:no|id)?|credential\s*(?:id)?|tracking|order|invoice|isbn|ssn|pan|aadhaar|id)\s*[:#\-–]?\s*$/i;

const REJECTED_METRIC_SUFFIX_REGEX =
  /^\s*(?:records|users|requests|rows|items|transactions|clients|ms|kb|mb|gb)/i;

const RAW_URL_TOKEN_REGEX =
  /\b(?:(?:https?|ftp):\/\/|(?:mailto|javascript|data|file|vbscript):)[^\s<>")\]}]+|\b(?:www\.)?(?:linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_.-]+|github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?)\/?/gi;

const MALFORMED_URL_REGEX =
  /\b(?:https?:\/\/\s*$|https?:\/\/[^\s.]+(?:\s|$)|(?:linkedin|github)\.com\/\s*$)/i;

const EXPLICIT_SCHEME_REGEX = /^([a-z][a-z0-9+.-]*):/i;

const GITHUB_RESERVED_PATHS = new Set([
  "features", "enterprise", "marketplace", "explore", "topics", "collections",
  "events", "sponsors", "settings", "notifications", "issues", "pulls",
  "organizations", "orgs", "login", "signup", "join", "about", "pricing",
  "security", "blog", "readme", "search", "trending", "apps", "codespaces",
  "copilot", "actions", "packages", "customer-stories", "solutions", "team",
  "site", "contact", "terms", "privacy", "resources", "why-github",
]);

const OTHER_REPO_HOSTS = new Set([
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
  "huggingface.co",
  "sourceforge.net",
]);

const CERTIFICATION_EXACT_HOSTS = new Set([
  "credly.com",
  "www.credly.com",
  "youracclaim.com",
  "www.youracclaim.com",
  "credential.net",
  "www.credential.net",
  "badgr.com",
  "cp.certmetrics.com",
  "verify.skilljar.com",
  "coursera.org",
  "www.coursera.org",
  "udemy.com",
  "www.udemy.com",
  "edx.org",
  "courses.edx.org",
  "freecodecamp.org",
  "www.freecodecamp.org",
  "hackerrank.com",
  "www.hackerrank.com",
]);

const CERTIFICATION_PATH_RULES = {
  "coursera.org": /^\/(?:account\/accomplishments|verify)\b/i,
  "udemy.com": /^\/certificate\b/i,
  "edx.org": /^\/certificates?\b/i,
  "courses.edx.org": /^\/certificates?\b/i,
  "freecodecamp.org": /^\/certification\b/i,
  "hackerrank.com": /^\/certificates\b/i,
  "learn.microsoft.com": /^\/(?:[a-z-]+\/)?(?:users\/[^/]+\/credentials|certifications)\b/i,
};

const PORTFOLIO_HOST_SUFFIXES = [
  ".github.io",
  ".gitlab.io",
  ".vercel.app",
  ".netlify.app",
  ".pages.dev",
  ".onrender.com",
  ".web.app",
];

const NON_PORTFOLIO_HOSTS = new Set([
  "google.com", "bing.com", "duckduckgo.com", "wikipedia.org", "en.wikipedia.org",
  "stackoverflow.com", "medium.com", "dev.to", "hashnode.dev", "youtube.com",
  "youtu.be", "x.com", "twitter.com", "facebook.com", "instagram.com",
  "reddit.com", "npmjs.com", "pypi.org", "mozilla.org", "developer.mozilla.org",
  "w3.org", "docs.python.org", "nodejs.org", "reactjs.org", "react.dev",
  "amazon.com", "aws.amazon.com", "cloud.google.com", "azure.microsoft.com",
  "example.com", "localhost",
]);

const isLikelyDateDigits = (digits) => {
  if (digits.length === 8) {
    // YYYYMMDD or DDMMYYYY
    const y1 = Number(digits.slice(0, 4));
    const y2 = Number(digits.slice(4, 8));
    if ((y1 >= 1950 && y1 <= 2099) || (y2 >= 1950 && y2 <= 2099)) {
      return true;
    }
  }
  return false;
};

const normalizeContactUnicode = (str) =>
  String(str || "")
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g, " ");

const isValidCountryPrefixedPhone = (digits) => {
  if (digits.startsWith("91")) {
    return /^91[6-9]\d{9}$/.test(digits);
  }
  if (digits.startsWith("1")) {
    return /^1[2-9]\d{2}[2-9]\d{6}$/.test(digits);
  }
  if (digits.startsWith("44")) {
    return /^44[1-9]\d{8,9}$/.test(digits);
  }
  if (digits.startsWith("61") || digits.startsWith("65") || digits.startsWith("971")) {
    return digits.length >= 10 && digits.length <= 13;
  }
  return digits.length >= 10 && digits.length <= 15;
};

const extractPhoneCandidates = (resumeText, headerLines = []) => {
  const normalizedText = normalizeContactUnicode(resumeText);
  const lines = normalizedText.split(/\r?\n/);
  const headerText = normalizeContactUnicode(headerLines.join("\n"));
  const validPhones = [];
  const rejectedNumericTokens = [];
  const seenDigits = new Set();

  // 1a. Explicit international prefixed phones (+CC-XXXXXXXXXX, +CC XXXXXXXXXX, +CC (XXX) XXX-XXXX, +CC XXXXX XXXXX)
  const intlRegex =
    /(?:^|[\s|,;:(])(\+\d{1,3}(?:[\s.-]?\(?\d{2,5}\)?){1,4}(?:[\s.-]?\d{2,6}){0,3})(?=$|[\s|,;.)])/g;

  // 1b. Non-international grouped/parenthesized numbers ((555) 234-5678, 98765-43210, 98765 43210)
  const groupedLocalRegex =
    /(?:^|[\s|,;:(])((?:\(\d{2,5}\)[\s.-]?|\d{3,5}[\s.-])\d{3,5}[\s.-]?\d{3,5})(?=$|[\s|,;.)])/g;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const inHeader = lineIdx < Math.max(headerLines.length, 6);

    const evaluateCandidate = (rawMatch, candidate, isInternational) => {
      const digits = candidate.replace(/\D/g, "");
      const startOffset = rawMatch.index + rawMatch[0].indexOf(candidate);
      const prefixContext = line.slice(Math.max(0, startOffset - 35), startOffset);
      const suffixContext = line.slice(rawMatch.index + rawMatch[0].length);

      if (digits.length < 10 || digits.length > 15) return;
      if (isLikelyDateDigits(digits)) {
        rejectedNumericTokens.push("date-like numeric pattern");
        return;
      }
      if (REJECTED_ID_CONTEXT_REGEX.test(prefixContext)) {
        rejectedNumericTokens.push("identifier context");
        return;
      }
      if (REJECTED_METRIC_SUFFIX_REGEX.test(suffixContext)) {
        rejectedNumericTokens.push("metric context");
        return;
      }

      if (isInternational) {
        if (!isValidCountryPrefixedPhone(digits)) {
          rejectedNumericTokens.push("invalid country-specific phone format");
          return;
        }
      } else {
        const hasPhoneCue =
          /\(\d{2,5}\)/.test(candidate) ||
          PHONE_LABEL_CONTEXT_REGEX.test(prefixContext) ||
          inHeader;
        if (!hasPhoneCue) {
          rejectedNumericTokens.push("unlabeled formatted number outside contact header");
          return;
        }
      }

      if (!seenDigits.has(digits)) {
        seenDigits.add(digits);
        validPhones.push({
          type: isInternational ? "international" : "formatted",
          inHeader,
        });
      }
    };

    let match;
    while ((match = intlRegex.exec(line)) !== null) {
      evaluateCandidate(match, match[1].trim(), true);
    }

    while ((match = groupedLocalRegex.exec(line)) !== null) {
      // Skip if overlapped already as international
      const candidate = match[1].trim();
      if (candidate.startsWith("+")) continue;
      evaluateCandidate(match, candidate, false);
    }

    // 2. Plain 10-digit Indian mobile numbers (e.g. 9876543210) — ONLY when
    // supported by contact-header placement or explicit Phone/Mobile label context,
    // and never when preceded by Reg/Roll/Cert/ID context.
    const plainTenDigitRegex = /(?:^|[\s|,;:(])([6-9]\d{9})(?=$|[\s|,;.)])/g;
    while ((match = plainTenDigitRegex.exec(line)) !== null) {
      const candidate = match[1];
      const startOffset = match.index + match[0].indexOf(candidate);
      const prefixContext = line.slice(Math.max(0, startOffset - 35), startOffset);
      const suffixContext = line.slice(match.index + match[0].length);

      if (REJECTED_ID_CONTEXT_REGEX.test(prefixContext)) {
        rejectedNumericTokens.push("registration/ID prefix");
        continue;
      }
      if (REJECTED_METRIC_SUFFIX_REGEX.test(suffixContext)) {
        rejectedNumericTokens.push("metric suffix");
        continue;
      }

      const hasPhoneLabel = PHONE_LABEL_CONTEXT_REGEX.test(prefixContext);
      const isInHeaderText = inHeader || headerText.includes(candidate);

      if (!hasPhoneLabel && !isInHeaderText) {
        rejectedNumericTokens.push("unlabeled 10-digit number outside contact header");
        continue;
      }

      if (!seenDigits.has(candidate)) {
        seenDigits.add(candidate);
        validPhones.push({
          type: "plain_10_digit_in",
          inHeader: isInHeaderText,
          labeled: hasPhoneLabel,
        });
      }
    }
  }

  return {
    phonesFoundCount: validPhones.length,
    phoneTypes: [...new Set(validPhones.map((p) => p.type))],
    rejectedCount: rejectedNumericTokens.length,
  };
};

/**
 * Validates scheme safely BEFORE any normalization:
 * rejects dangerous schemes (javascript:, data:, file:, vbscript:, ftp:) cleanly
 * and handles mailto: separately from HTTP/HTTPS URLs.
 */
const parseAndValidateUrl = (rawUrl) => {
  const trimmed = String(rawUrl || "")
    .trim()
    .replace(/[.,;>)\]]+$/, "");
  if (!trimmed) return { valid: false, reason: "empty" };

  const schemeMatch = trimmed.match(EXPLICIT_SCHEME_REGEX);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme === "mailto") {
      const addr = trimmed.slice(7).split("?")[0].trim();
      EMAIL_REGEX.lastIndex = 0;
      if (EMAIL_REGEX.test(addr)) {
        EMAIL_REGEX.lastIndex = 0;
        return { valid: true, isMailto: true, email: addr.toLowerCase(), dedupKey: `mailto:${addr.toLowerCase()}` };
      }
      EMAIL_REGEX.lastIndex = 0;
      return { valid: false, reason: "invalid_mailto" };
    }
    if (scheme !== "http" && scheme !== "https") {
      return { valid: false, reason: "unsafe_scheme", scheme };
    }
  }

  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.username || parsed.password) {
      return { valid: false, reason: "credentials_disallowed" };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || !hostname.includes(".") || hostname.startsWith(".") || hostname.endsWith(".")) {
      return { valid: false, reason: "invalid_host" };
    }
    const normalizedHost = hostname.replace(/^www\./, "");
    const normalizedPath = parsed.pathname.replace(/\/+$/, "") || "/";
    const dedupKey = `${normalizedHost}${normalizedPath === "/" ? "" : normalizedPath}${parsed.search}`.toLowerCase();

    return {
      valid: true,
      isMailto: false,
      parsed,
      hostname,
      normalizedHost,
      segments: parsed.pathname.split("/").filter(Boolean),
      dedupKey,
    };
  } catch {
    return { valid: false, reason: "malformed_url" };
  }
};

const isSyntacticallyValidUrl = (urlStr) => parseAndValidateUrl(urlStr).valid;

/**
 * Classifies a validated HTTP/HTTPS URL using exact hostnames, path structures,
 * reserved-path guards, and explicit portfolio/certification rules without guessing.
 */
const classifyHttpUrl = (parsedInfo, labelText = "") => {
  const host = parsedInfo.normalizedHost;
  const segments = parsedInfo.segments || [];
  const lowerSegs = segments.map((s) => s.toLowerCase());
  const path = parsedInfo.parsed.pathname || "/";
  const cleanLabel = String(labelText || "").trim();

  // 1. LinkedIn profile (strict exact domain match, never lookalikes like evil-linkedin.com)
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
    if ((lowerSegs[0] === "in" || lowerSegs[0] === "pub") && segments[1]) {
      return "linkedin_profile";
    }
    return "other";
  }

  // 2. GitHub profile vs repository vs reserved system route
  if (host === "github.com") {
    if (segments.length === 0) return "other";
    const owner = lowerSegs[0];
    if (GITHUB_RESERVED_PATHS.has(owner)) {
      return "other";
    }
    if (segments.length === 1) {
      return "github_profile";
    }
    // User profile tabs remain profiles unless pointing to an actual repository slug
    const profileTabs = new Set(["followers", "following", "stars", "repositories", "projects", "packages"]);
    if (segments.length === 2 && profileTabs.has(lowerSegs[1])) {
      return "github_profile";
    }
    return "github_repository";
  }

  // 3. Other supported repository hosts
  if (OTHER_REPO_HOSTS.has(host)) {
    const reservedOther = new Set(["explore", "search", "help", "about", "users", "pricing", "login"]);
    if (segments.length >= 2 && !reservedOther.has(lowerSegs[0])) {
      return "other_repository";
    }
    return "other";
  }

  // 4. Certification verification links
  if (CERTIFICATION_EXACT_HOSTS.has(parsedInfo.hostname) || CERTIFICATION_EXACT_HOSTS.has(host) || host === "learn.microsoft.com") {
    const pathRule = CERTIFICATION_PATH_RULES[host] || CERTIFICATION_PATH_RULES[parsedInfo.hostname];
    if (!pathRule || pathRule.test(path)) {
      return "certification";
    }
  }

  // 5. Personal portfolio (requires developer-site host or explicit portfolio cue; never arbitrary websites)
  const isDeveloperSiteHost = PORTFOLIO_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  const hasExplicitPortfolioCue =
    /\b(?:portfolio|personal[- ]site|my[- ]website)\b/i.test(cleanLabel) ||
    /^portfolio\./i.test(host) ||
    /\/(?:portfolio)\b/i.test(path);

  if (isDeveloperSiteHost || (!NON_PORTFOLIO_HOSTS.has(host) && hasExplicitPortfolioCue)) {
    return "personal_portfolio";
  }

  return "other";
};

/**
 * Extracts and validates contact & hyperlink signal presence without exposing raw PII
 * or making outbound HTTP requests. Distinguishes plain-text vs annotation-only origin.
 */
const extractContactSignals = ({
  resumeText,
  headerLines = [],
  pdfLinks = [],
  linkExtractionAvailable = null,
}) => {
  const text = normalizeContactUnicode(resumeText);
  const rawAnnotations = Array.isArray(pdfLinks) ? pdfLinks : [];

  // Emails (text + mailto: PDF annotations)
  const textEmails = text.match(EMAIL_REGEX) || [];
  const uniqueEmails = new Set(textEmails.map((e) => e.toLowerCase()));

  // Phones
  const phoneSummary = extractPhoneCandidates(text, headerLines);

  // Unified hyperlink inventory deduplicating plain-text URLs and PDF annotations
  const linksByKey = new Map();
  let rejectedUnsafeSchemeCount = 0;

  const registerCandidate = (rawUrl, source, label = "") => {
    const parsed = parseAndValidateUrl(rawUrl);
    if (!parsed.valid) {
      if (parsed.reason === "unsafe_scheme") {
        rejectedUnsafeSchemeCount += 1;
      }
      return;
    }

    if (parsed.isMailto) {
      uniqueEmails.add(parsed.email);
      if (!linksByKey.has(parsed.dedupKey)) {
        linksByKey.set(parsed.dedupKey, {
          category: "email",
          inPlainText: source === "plain_text",
          inAnnotation: source === "annotation",
        });
      } else {
        const prev = linksByKey.get(parsed.dedupKey);
        if (source === "plain_text") prev.inPlainText = true;
        if (source === "annotation") prev.inAnnotation = true;
      }
      return;
    }

    const category = classifyHttpUrl(parsed, label);
    const existing = linksByKey.get(parsed.dedupKey);
    if (!existing) {
      linksByKey.set(parsed.dedupKey, {
        category,
        inPlainText: source === "plain_text",
        inAnnotation: source === "annotation",
      });
    } else {
      if (source === "plain_text") existing.inPlainText = true;
      if (source === "annotation") existing.inAnnotation = true;
      // Upgrade classification if annotation label provided portfolio context
      if (existing.category === "other" && category !== "other") {
        existing.category = category;
      }
    }
  };

  RAW_URL_TOKEN_REGEX.lastIndex = 0;
  for (const match of text.match(RAW_URL_TOKEN_REGEX) || []) {
    registerCandidate(match, "plain_text");
  }

  for (const annot of rawAnnotations) {
    const url = typeof annot === "string" ? annot : annot?.url;
    const label = typeof annot === "string" ? "" : annot?.text || "";
    if (url) registerCandidate(url, "annotation", label);
  }

  let linkedInProfileCount = 0;
  let gitHubProfileCount = 0;
  let githubRepositoryCount = 0;
  let otherRepositoryCount = 0;
  let portfolioCount = 0;
  let certificationLinkCount = 0;
  let emailLinkCount = 0;
  let otherLinkCount = 0;
  let plainTextLinkCount = 0;
  let annotationOnlyLinkCount = 0;

  for (const entry of linksByKey.values()) {
    if (entry.inPlainText) plainTextLinkCount += 1;
    else if (entry.inAnnotation) annotationOnlyLinkCount += 1;

    switch (entry.category) {
      case "linkedin_profile":
        linkedInProfileCount += 1;
        break;
      case "github_profile":
        gitHubProfileCount += 1;
        break;
      case "github_repository":
        githubRepositoryCount += 1;
        break;
      case "other_repository":
        otherRepositoryCount += 1;
        break;
      case "personal_portfolio":
        portfolioCount += 1;
        break;
      case "certification":
        certificationLinkCount += 1;
        break;
      case "email":
        emailLinkCount += 1;
        break;
      default:
        otherLinkCount += 1;
        break;
    }
  }

  const emailCount = uniqueEmails.size;
  const projectRepositoryCount = githubRepositoryCount + otherRepositoryCount;
  const hasLinkedInProfile = linkedInProfileCount > 0;
  const hasGitHubProfile = gitHubProfileCount > 0;
  const hasPortfolioLink = portfolioCount > 0;
  const hasMalformedUrl = MALFORMED_URL_REGEX.test(text);

  // Relevant career profile/project links (LinkedIn, GitHub profile, repo, portfolio, cert)
  const profileLinkCount =
    linkedInProfileCount +
    gitHubProfileCount +
    projectRepositoryCount +
    portfolioCount +
    certificationLinkCount;

  const extractionStatus =
    linkExtractionAvailable === false
      ? "unavailable"
      : linkExtractionAvailable === true || rawAnnotations.length > 0
        ? "extracted"
        : "partial";

  const structuredFacts = {
    emailStatus: emailCount > 0 ? "present" : "not_detected",
    phoneStatus: phoneSummary.phonesFoundCount > 0 ? "present" : "not_detected",
    linkedInProfileStatus: hasLinkedInProfile
      ? "present"
      : extractionStatus === "unavailable"
        ? "unknown"
        : "not_detected",
    gitHubProfileStatus: hasGitHubProfile
      ? "present"
      : extractionStatus === "unavailable"
        ? "unknown"
        : "not_detected",
    hasLinkedInProfile,
    hasGitHubProfile,
    projectRepositoryCount,
    githubRepositoryCount,
    otherRepositoryCount,
    hasPortfolioLink,
    certificationLinkCount,
    emailLinkCount,
    otherLinkCount,
    plainTextLinkCount,
    annotationOnlyLinkCount,
    totalUniqueLinks: linksByKey.size,
    rejectedUnsafeSchemeCount,
    linkExtractionStatus: extractionStatus,
  };

  return {
    hasEmail: emailCount > 0,
    emailCount,
    hasPhone: phoneSummary.phonesFoundCount > 0,
    phoneCount: phoneSummary.phonesFoundCount,
    phoneTypes: phoneSummary.phoneTypes,
    rejectedNumericCount: phoneSummary.rejectedCount,
    hasLinkedIn: hasLinkedInProfile,
    hasGitHub: hasGitHubProfile,
    hasPortfolio: hasPortfolioLink,
    profileLinkCount,
    hasMalformedUrl,
    structuredFacts,
  };
};

module.exports = {
  extractContactSignals,
  extractPhoneCandidates,
  normalizeContactUnicode,
  isSyntacticallyValidUrl,
  parseAndValidateUrl,
  classifyHttpUrl,
};
