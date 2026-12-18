export const FONT_FAMILY_KEYS = Object.freeze({
  regular: "LiberationSans-Regular",
  bold: "LiberationSans-Bold",
  italic: "LiberationSans-Italic",
  boldItalic: "LiberationSans-BoldItalic",
});

const FONT_URLS = Object.freeze({
  regular: new URL("../assets/fonts/LiberationSans-Regular.ttf", import.meta.url),
  bold: new URL("../assets/fonts/LiberationSans-Bold.ttf", import.meta.url),
  italic: new URL("../assets/fonts/LiberationSans-Italic.ttf", import.meta.url),
  boldItalic: new URL("../assets/fonts/LiberationSans-BoldItalic.ttf", import.meta.url),
});

let cachedFontsPromise = null;

async function readBinaryFontAsset(urlObj) {
  const proc = globalThis.process;
  const isNode =
    typeof proc !== "undefined" &&
    Boolean(proc?.versions?.node) &&
    typeof window === "undefined";

  if (isNode) {
    const fsModuleId = "node:fs/promises";
    const { readFile } = await import(/* @vite-ignore */ fsModuleId);
    const buf = await readFile(urlObj);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }

  const res = await fetch(urlObj.href);
  if (!res.ok) {
    throw new Error(`Failed to load embedded font asset (${res.status}).`);
  }
  return res.arrayBuffer();
}

/**
 * Lazily loads Liberation Sans (SIL OFL 1.1) font binaries once per runtime.
 * Never runs on initial page load; triggered only on PDF export.
 */
export async function loadLiberationFonts() {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      readBinaryFontAsset(FONT_URLS.regular),
      readBinaryFontAsset(FONT_URLS.bold),
      readBinaryFontAsset(FONT_URLS.italic),
      readBinaryFontAsset(FONT_URLS.boldItalic),
    ])
      .then(([regular, bold, italic, boldItalic]) => ({
        regular,
        bold,
        italic,
        boldItalic,
      }))
      .catch((err) => {
        cachedFontsPromise = null;
        throw err;
      });
  }
  return cachedFontsPromise;
}

export function classifyUnsupportedCodePoint(cp) {
  if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf)) {
    return "CJK (Chinese/Japanese/Korean)";
  }
  if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0xac00 && cp <= 0xd7af)) {
    return "Japanese / Korean Hangul";
  }
  if (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x08a0 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  ) {
    return "Arabic script (RTL)";
  }
  if ((cp >= 0x0590 && cp <= 0x05ff) || (cp >= 0xfb1d && cp <= 0xfb4f)) {
    return "Hebrew script (RTL)";
  }
  if (cp >= 0x0700 && cp <= 0x07ff) {
    return "Syriac / Thaana / N'Ko RTL script";
  }
  if (cp >= 0x0900 && cp <= 0x0dff) {
    return "Indic / South Asian script";
  }
  if (cp >= 0x0e00 && cp <= 0x109f) {
    return "Thai / Lao / Tibetan / Myanmar script";
  }
  if (cp >= 0x1780 && cp <= 0x17ff) {
    return "Khmer script";
  }
  if (cp >= 0x1f000 && cp <= 0x1faff) {
    return "Emoji / Pictograph";
  }
  if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) {
    return "Emoji / Variation selector";
  }
  if (cp === 0x200e || cp === 0x200f || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069)) {
    return "Bidirectional control character";
  }
  return "Unsupported Unicode glyph";
}

/**
 * Checks PDFKit/layout rendering & OpenType shaping limitations independently of
 * font glyph coverage (e.g., Liberation Sans includes Hebrew glyphs, yet LTR-only
 * PDF text placement lacks UAX #9 BiDi reordering & Arabic/Indic complex shaping).
 */
export function getRenderingLimitationForCodePoint(cp) {
  if (
    (cp >= 0x0590 && cp <= 0x08ff) ||
    (cp >= 0xfb1d && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff) ||
    (cp >= 0x1e900 && cp <= 0x1e95f) ||
    cp === 0x200e ||
    cp === 0x200f ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2066 && cp <= 0x2069)
  ) {
    return {
      reasonCategory: "rendering_limitation",
      script: classifyUnsupportedCodePoint(cp),
      detail: "Right-to-left / bidirectional text reordering is not supported.",
    };
  }

  if (
    (cp >= 0x0900 && cp <= 0x109f) ||
    (cp >= 0x1780 && cp <= 0x17ff)
  ) {
    return {
      reasonCategory: "rendering_limitation",
      script: classifyUnsupportedCodePoint(cp),
      detail: "Complex Indic/Southeast Asian OpenType shaping is not supported.",
    };
  }

  if (
    (cp >= 0x1100 && cp <= 0x11ff) ||
    (cp >= 0x3040 && cp <= 0x318f) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x2fa1f)
  ) {
    return {
      reasonCategory: "rendering_limitation",
      script: classifyUnsupportedCodePoint(cp),
      detail: "CJK / Hangul script family is not supported.",
    };
  }

  if (
    (cp >= 0x1f000 && cp <= 0x1faff) ||
    cp === 0x200d ||
    (cp >= 0xfe00 && cp <= 0xfe0f)
  ) {
    return {
      reasonCategory: "rendering_limitation",
      script: classifyUnsupportedCodePoint(cp),
      detail: "Color emoji / ZWJ sequences are not supported.",
    };
  }

  return null;
}

function normalizeControlCharsForGlyphCheck(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "  ");
}

function resolveFontForStyle(fontsOrSingle, styleKey) {
  if (fontsOrSingle && typeof fontsOrSingle.hasGlyphForCodePoint === "function") {
    return fontsOrSingle;
  }
  if (fontsOrSingle && typeof fontsOrSingle === "object") {
    return fontsOrSingle[styleKey] || fontsOrSingle.regular || null;
  }
  return null;
}

function collectUnsupportedFromText(
  text,
  locationLabel,
  fontsOrSingle,
  styleKey,
  seen,
  findings
) {
  const fontObj = resolveFontForStyle(fontsOrSingle, styleKey);
  if (!fontObj) return;

  const clean = normalizeControlCharsForGlyphCheck(text);
  for (const ch of clean) {
    if (ch === "\n") continue;
    const cp = ch.codePointAt(0);
    if (cp === undefined || cp < 0x20) continue;

    // 1. Check rendering/shaping limitations independently of glyph table presence
    const renderLimit = getRenderingLimitationForCodePoint(cp);
    const hasGlyph = fontObj.hasGlyphForCodePoint(cp);
    if (!renderLimit && hasGlyph) continue;

    const reasonCategory = renderLimit ? "rendering_limitation" : "missing_glyph";
    const key = `${cp}:${styleKey}:${locationLabel}:${reasonCategory}`;
    if (seen.has(key)) continue;
    seen.add(key);

    findings.push({
      char: ch,
      codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`,
      reasonCategory,
      styleKey,
      fontName: fontObj.postscriptName || styleKey,
      script: renderLimit ? renderLimit.script : classifyUnsupportedCodePoint(cp),
      detail: renderLimit
        ? renderLimit.detail
        : `Glyph missing in ${fontObj.postscriptName || styleKey}.`,
      location: locationLabel,
    });
    if (findings.length >= 12) return;
  }
}

/**
 * Verifies every visible character across header and non-hidden sections in previewModel
 * passes BOTH rendering/shaping support checks AND glyph availability on the exact
 * regular/bold/italic font face used to render it. Hidden sections are never checked/exported.
 */
export function findUnsupportedModelCharacters(previewModel, fontsOrSingle) {
  if (!previewModel || !fontsOrSingle) return [];
  const findings = [];
  const seen = new Set();

  const h = previewModel.header || {};
  collectUnsupportedFromText(h.fullName, "Personal Info (Name)", fontsOrSingle, "bold", seen, findings);
  collectUnsupportedFromText(h.professionalTitle, "Personal Info (Title)", fontsOrSingle, "regular", seen, findings);
  for (const item of h.contactItems || []) {
    collectUnsupportedFromText(item.text, "Personal Info (Contact)", fontsOrSingle, "regular", seen, findings);
    if (findings.length >= 12) return findings;
  }

  for (const sec of previewModel.sections || []) {
    const loc = sec.heading || sec.key || "Section";
    collectUnsupportedFromText(sec.heading, loc, fontsOrSingle, "bold", seen, findings);

    if (sec.kind === "text") {
      collectUnsupportedFromText(sec.text, loc, fontsOrSingle, "regular", seen, findings);
    } else if (sec.kind === "skills") {
      for (const grp of sec.groups || []) {
        collectUnsupportedFromText(grp.category, loc, fontsOrSingle, "bold", seen, findings);
        collectUnsupportedFromText((grp.skills || []).join(", "), loc, fontsOrSingle, "regular", seen, findings);
      }
    } else if (sec.kind === "entries") {
      for (const entry of sec.entries || []) {
        collectUnsupportedFromText(entry.primaryHeading, loc, fontsOrSingle, "bold", seen, findings);
        collectUnsupportedFromText(entry.secondaryLine, loc, fontsOrSingle, "italic", seen, findings);
        collectUnsupportedFromText(entry.dateText, loc, fontsOrSingle, "regular", seen, findings);
        collectUnsupportedFromText(entry.description, loc, fontsOrSingle, "regular", seen, findings);
        for (const b of entry.bullets || []) {
          collectUnsupportedFromText(b, loc, fontsOrSingle, "regular", seen, findings);
        }
        for (const l of entry.links || []) {
          collectUnsupportedFromText(l.text, loc, fontsOrSingle, "regular", seen, findings);
        }
      }
    } else if (sec.kind === "bullets") {
      for (const b of sec.bullets || []) {
        collectUnsupportedFromText(b, loc, fontsOrSingle, "regular", seen, findings);
      }
    } else if (sec.kind === "inlineList") {
      for (const item of sec.items || []) {
        collectUnsupportedFromText(item.text, loc, fontsOrSingle, "regular", seen, findings);
      }
    }

    if (findings.length >= 12) break;
  }

  return findings;
}
