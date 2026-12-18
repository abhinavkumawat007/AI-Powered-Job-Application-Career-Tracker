const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/**
 * Splits text into user-perceived Unicode grapheme clusters so wrapping never splits
 * combining diacritics, surrogate pairs, or compound sequences cleanly.
 */
export function splitGraphemes(text) {
  const str = String(text ?? "");
  if (!str) return [];
  if (graphemeSegmenter) {
    const out = [];
    for (const seg of graphemeSegmenter.segment(str)) {
      out.push(seg.segment);
    }
    return out;
  }
  return Array.from(str);
}

function normalizeTextForPdf(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "  ");
}

function splitWordTokenToFit(token, maxWidthPt, measureFn) {
  if (measureFn(token) <= maxWidthPt) return [token];
  const graphemes = splitGraphemes(token);
  const chunks = [];
  let current = "";

  for (const g of graphemes) {
    const candidate = current + g;
    if (current && measureFn(candidate) > maxWidthPt) {
      chunks.push(current);
      current = g;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [""];
}

/**
 * Wraps plain single-line text into lines fitting maxWidthPt, preserving unbroken
 * technical tokens and URLs cleanly via grapheme-safe breaking.
 */
export function wrapSingleParagraphLine(text, maxWidthPt, measureFn) {
  const line = normalizeTextForPdf(text).trimEnd();
  if (!line) return [];
  const safeWidth = Math.max(24, maxWidthPt);

  if (measureFn(line) <= safeWidth) {
    return [line];
  }

  const rawWords = line.split(/(\s+)/).filter((part) => part.length > 0);
  const wrapped = [];
  let currentLine = "";

  for (const part of rawWords) {
    const isWhitespace = /^\s+$/.test(part);
    if (isWhitespace) {
      if (!currentLine) continue;
      const withSpace = currentLine + part;
      if (measureFn(withSpace) <= safeWidth) {
        currentLine = withSpace;
      } else {
        wrapped.push(currentLine.trimEnd());
        currentLine = "";
      }
      continue;
    }

    const candidate = currentLine ? currentLine + part : part;
    if (measureFn(candidate) <= safeWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine.trim()) {
      wrapped.push(currentLine.trimEnd());
    }

    if (measureFn(part) <= safeWidth) {
      currentLine = part;
    } else {
      const slices = splitWordTokenToFit(part, safeWidth, measureFn);
      for (let i = 0; i < slices.length - 1; i++) {
        wrapped.push(slices[i]);
      }
      currentLine = slices[slices.length - 1];
    }
  }

  if (currentLine.trim()) {
    wrapped.push(currentLine.trimEnd());
  }

  return wrapped;
}

/**
 * Wraps multi-line paragraph text respecting explicit newlines.
 */
export function wrapMultilineText(text, maxWidthPt, measureFn) {
  const normalized = normalizeTextForPdf(text);
  if (!normalized.trim()) return [];
  const paragraphs = normalized.split("\n");
  const lines = [];

  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    if (!para.trim()) {
      if (i > 0 && i < paragraphs.length - 1) {
        lines.push("");
      }
      continue;
    }
    lines.push(...wrapSingleParagraphLine(para, maxWidthPt, measureFn));
  }
  return lines;
}

/**
 * Wraps styled inline runs: [{ text, styleKey, fontSizePt, linkHref?, underline? }]
 * cleanly into lines of positioned runs without splitting words or clickable labels unless oversized.
 */
export function wrapStyledRuns(runs, maxWidthPt, measureWidth) {
  const safeWidth = Math.max(24, maxWidthPt);
  const tokens = [];

  for (const run of runs) {
    const cleanText = normalizeTextForPdf(run.text);
    if (!cleanText) continue;
    const widthOf = (str) => measureWidth(str, run.styleKey, run.fontSizePt);

    if (run.keepTogether && widthOf(cleanText) <= safeWidth) {
      tokens.push({
        text: cleanText,
        styleKey: run.styleKey,
        fontSizePt: run.fontSizePt,
        linkHref: run.linkHref || null,
        underline: Boolean(run.underline),
        width: widthOf(cleanText),
        isSpace: false,
      });
      continue;
    }

    const parts = cleanText.split(/(\s+)/).filter((p) => p.length > 0);
    for (const part of parts) {
      const isSpace = /^\s+$/.test(part);
      if (isSpace || widthOf(part) <= safeWidth) {
        tokens.push({
          text: part,
          styleKey: run.styleKey,
          fontSizePt: run.fontSizePt,
          linkHref: run.linkHref || null,
          underline: Boolean(run.underline),
          width: widthOf(part),
          isSpace,
        });
      } else {
        const slices = splitWordTokenToFit(part, safeWidth, widthOf);
        for (const s of slices) {
          tokens.push({
            text: s,
            styleKey: run.styleKey,
            fontSizePt: run.fontSizePt,
            linkHref: run.linkHref || null,
            underline: Boolean(run.underline),
            width: widthOf(s),
            isSpace: false,
          });
        }
      }
    }
  }

  const lines = [];
  let lineTokens = [];
  let lineWidth = 0;

  const flushLine = () => {
    while (lineTokens.length > 0 && lineTokens[lineTokens.length - 1].isSpace) {
      lineTokens.pop();
    }
    if (lineTokens.length === 0) return;

    // Merge adjacent non-space runs with identical styling & linkHref for clean PDF text items
    const merged = [];
    for (const tok of lineTokens) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev.styleKey === tok.styleKey &&
        prev.fontSizePt === tok.fontSizePt &&
        prev.linkHref === tok.linkHref &&
        prev.underline === tok.underline
      ) {
        prev.text += tok.text;
        prev.width += tok.width;
      } else {
        merged.push({ ...tok });
      }
    }

    const totalWidth = merged.reduce((acc, r) => acc + r.width, 0);
    lines.push({ runs: merged, totalWidth });
    lineTokens = [];
    lineWidth = 0;
  };

  for (const tok of tokens) {
    if (tok.isSpace && lineTokens.length === 0) {
      continue;
    }
    if (lineTokens.length > 0 && lineWidth + tok.width > safeWidth) {
      flushLine();
      if (tok.isSpace) continue;
    }
    lineTokens.push(tok);
    lineWidth += tok.width;
  }
  flushLine();

  return lines;
}

/**
 * Wraps header contact tokens centered with clean inter-item separators ("   ") that never
 * leave leading or trailing separator tokens on wrapped lines.
 */
function buildCenteredContactLines(contactItems, maxWidthPt, fontSizePt, measureWidth) {
  if (!Array.isArray(contactItems) || contactItems.length === 0) return [];

  const gapStr = "   ";
  const gapW = measureWidth(gapStr, "regular", fontSizePt);
  const safeWidth = Math.max(40, maxWidthPt);

  const lines = [];
  let currentLine = [];
  let currentWidth = 0;

  for (const item of contactItems) {
    const cleanText = normalizeTextForPdf(item.text).trim();
    if (!cleanText) continue;

    const itemWidth = measureWidth(cleanText, "regular", fontSizePt);
    const linkHref = item.isClickable && item.href ? item.href : null;

    if (itemWidth > safeWidth) {
      if (currentLine.length > 0) {
        lines.push({ runs: currentLine, totalWidth: currentWidth });
        currentLine = [];
        currentWidth = 0;
      }
      const wrappedItemLines = wrapStyledRuns(
        [
          {
            text: cleanText,
            styleKey: "regular",
            fontSizePt,
            linkHref,
            underline: Boolean(linkHref),
          },
        ],
        safeWidth,
        measureWidth
      );
      for (const wl of wrappedItemLines) {
        lines.push(wl);
      }
      continue;
    }

    const neededWidth = currentLine.length > 0 ? gapW + itemWidth : itemWidth;
    if (currentLine.length > 0 && currentWidth + neededWidth > safeWidth) {
      lines.push({ runs: currentLine, totalWidth: currentWidth });
      currentLine = [];
      currentWidth = 0;
    }

    if (currentLine.length > 0) {
      currentLine.push({
        text: gapStr,
        styleKey: "regular",
        fontSizePt,
        linkHref: null,
        underline: false,
        width: gapW,
      });
      currentWidth += gapW;
    }

    currentLine.push({
      text: cleanText,
      styleKey: "regular",
      fontSizePt,
      linkHref,
      underline: Boolean(linkHref),
      width: itemWidth,
    });
    currentWidth += itemWidth;
  }

  if (currentLine.length > 0) {
    lines.push({ runs: currentLine, totalWidth: currentWidth });
  }

  return lines;
}

/**
 * Pure deterministic PDF page-plan builder from buildResumePreviewModel output.
 * Produces one authoritative list of pages with positioned operations and zero auto-shrink.
 */
export function planResumePdfPages(previewModel, measureWidth) {
  if (!previewModel || previewModel.isEmptyDraft) {
    return {
      pages: [],
      pageCount: 0,
      pageSpec: previewModel?.settings?.pageSpec || null,
    };
  }

  const { settings, header, sections } = previewModel;
  const { pageSpec, marginsPt, fontSizePt, lineSpacing, sectionSpacingPt } = settings;

  const pageWidth = pageSpec.widthPt;
  const pageHeight = pageSpec.heightPt;
  const marginTop = marginsPt.top;
  const marginRight = marginsPt.right;
  const marginBottom = marginsPt.bottom;
  const marginLeft = marginsPt.left;
  const usableWidth = Math.max(40, pageWidth - marginLeft - marginRight);
  const bottomLimit = pageHeight - marginBottom;

  const bodyLineH = Number((fontSizePt * lineSpacing).toFixed(3));
  const headingFontSize = Number((fontSizePt * 1.04).toFixed(2));
  const headingLineH = Number((headingFontSize * 1.25).toFixed(3));
  const secondaryFontSize = Number((fontSizePt * 0.94).toFixed(2));
  const secondaryLineH = Number((secondaryFontSize * lineSpacing).toFixed(3));
  const contactFontSize = Number((fontSizePt * 0.9).toFixed(2));
  const contactLineH = Number((contactFontSize * 1.32).toFixed(3));
  const nameFontSize = Number((fontSizePt * 1.82).toFixed(2));
  const nameLineH = Number((nameFontSize * 1.18).toFixed(3));
  const titleFontSize = Number((fontSizePt * 1.12).toFixed(2));
  const titleLineH = Number((titleFontSize * 1.28).toFixed(3));

  const pages = [];
  let currentPage = null;
  let cursorY = marginTop;

  const createPage = () => {
    const p = {
      pageNumber: pages.length + 1,
      widthPt: pageWidth,
      heightPt: pageHeight,
      ops: [],
      hasContent: false,
    };
    pages.push(p);
    currentPage = p;
    cursorY = marginTop;
    return p;
  };

  const ensureSpace = (neededPt) => {
    if (!currentPage) {
      createPage();
      return;
    }
    if (cursorY + neededPt > bottomLimit + 0.05 && currentPage.hasContent) {
      createPage();
    }
  };

  const emitText = ({
    text,
    x,
    y,
    styleKey,
    sizePt,
    widthPt,
    lineHeightPt,
    linkHref = null,
    underline = false,
  }) => {
    if (!currentPage) createPage();
    currentPage.ops.push({
      type: "text",
      text,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      styleKey,
      fontSizePt: sizePt,
      widthPt: Number(widthPt.toFixed(2)),
      lineHeightPt: Number(lineHeightPt.toFixed(2)),
      underline,
    });
    if (linkHref && widthPt > 0) {
      currentPage.ops.push({
        type: "link",
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        widthPt: Number(widthPt.toFixed(2)),
        heightPt: Number(lineHeightPt.toFixed(2)),
        url: linkHref,
      });
    }
    currentPage.hasContent = true;
  };

  const emitHorizontalRule = (y, lineWidth = 0.75, color = "#18181b") => {
    if (!currentPage) createPage();
    currentPage.ops.push({
      type: "rule",
      x1: Number(marginLeft.toFixed(2)),
      x2: Number((marginLeft + usableWidth).toFixed(2)),
      y: Number(y.toFixed(2)),
      lineWidth,
      color,
    });
    currentPage.hasContent = true;
  };

  const emitRunLineCentered = (lineObj, lineH) => {
    ensureSpace(lineH);
    let x = marginLeft + Math.max(0, (usableWidth - lineObj.totalWidth) / 2);
    for (const run of lineObj.runs) {
      emitText({
        text: run.text,
        x,
        y: cursorY,
        styleKey: run.styleKey,
        sizePt: run.fontSizePt,
        widthPt: run.width,
        lineHeightPt: lineH,
        linkHref: run.linkHref || null,
        underline: Boolean(run.underline),
      });
      x += run.width;
    }
    cursorY += lineH;
  };

  const emitRunLineLeft = (lineObj, baseX, lineH) => {
    ensureSpace(lineH);
    let x = baseX;
    for (const run of lineObj.runs) {
      emitText({
        text: run.text,
        x,
        y: cursorY,
        styleKey: run.styleKey,
        sizePt: run.fontSizePt,
        widthPt: run.width,
        lineHeightPt: lineH,
        linkHref: run.linkHref || null,
        underline: Boolean(run.underline),
      });
      x += run.width;
    }
    cursorY += lineH;
  };

  // 1. Personal Information Header
  if (header?.hasContent) {
    if (header.fullName) {
      const nameLines = wrapSingleParagraphLine(header.fullName, usableWidth, (t) =>
        measureWidth(t, "bold", nameFontSize)
      );
      for (const nl of nameLines) {
        ensureSpace(nameLineH);
        const w = measureWidth(nl, "bold", nameFontSize);
        emitText({
          text: nl,
          x: marginLeft + Math.max(0, (usableWidth - w) / 2),
          y: cursorY,
          styleKey: "bold",
          sizePt: nameFontSize,
          widthPt: w,
          lineHeightPt: nameLineH,
        });
        cursorY += nameLineH;
      }
    }

    if (header.professionalTitle) {
      cursorY += 1.5;
      const titleLines = wrapSingleParagraphLine(header.professionalTitle, usableWidth, (t) =>
        measureWidth(t, "regular", titleFontSize)
      );
      for (const tl of titleLines) {
        ensureSpace(titleLineH);
        const w = measureWidth(tl, "regular", titleFontSize);
        emitText({
          text: tl,
          x: marginLeft + Math.max(0, (usableWidth - w) / 2),
          y: cursorY,
          styleKey: "regular",
          sizePt: titleFontSize,
          widthPt: w,
          lineHeightPt: titleLineH,
        });
        cursorY += titleLineH;
      }
    }

    const contactLines = buildCenteredContactLines(
      header.contactItems,
      usableWidth,
      contactFontSize,
      measureWidth
    );
    if (contactLines.length > 0) {
      cursorY += 3;
      for (const cl of contactLines) {
        emitRunLineCentered(cl, contactLineH);
      }
    }

    cursorY += 4;
    ensureSpace(4);
    emitHorizontalRule(cursorY, 1.0, "#18181b");
    cursorY += 5;
  }

  // Helper to build entry header wrapped lines (title + optional inline links) + date positioning
  const prepareEntryLayout = (entry) => {
    const titleRuns = [
      {
        text: entry.primaryHeading || "",
        styleKey: "bold",
        fontSizePt: fontSizePt,
        keepTogether: false,
      },
    ];

    if (Array.isArray(entry.links) && entry.links.length > 0) {
      titleRuns.push({
        text: "  (",
        styleKey: "regular",
        fontSizePt: secondaryFontSize,
      });
      entry.links.forEach((lnk, idx) => {
        if (idx > 0) {
          titleRuns.push({
            text: " · ",
            styleKey: "regular",
            fontSizePt: secondaryFontSize,
          });
        }
        titleRuns.push({
          text: lnk.text,
          styleKey: "regular",
          fontSizePt: secondaryFontSize,
          linkHref: lnk.isClickable && lnk.href ? lnk.href : null,
          underline: Boolean(lnk.isClickable && lnk.href),
          keepTogether: true,
        });
      });
      titleRuns.push({
        text: ")",
        styleKey: "regular",
        fontSizePt: secondaryFontSize,
      });
    }

    const dateText = entry.dateText || "";
    const dateW = dateText ? measureWidth(dateText, "regular", secondaryFontSize) : 0;
    const inlineDateFits = Boolean(dateText) && dateW <= usableWidth * 0.42;
    const leftTitleWidth = inlineDateFits
      ? Math.max(usableWidth * 0.48, usableWidth - dateW - 14)
      : usableWidth;

    const titleLines = wrapStyledRuns(titleRuns, leftTitleWidth, measureWidth);
    const wrappedDateLines =
      dateText && !inlineDateFits
        ? wrapSingleParagraphLine(dateText, usableWidth, (t) =>
            measureWidth(t, "regular", secondaryFontSize)
          )
        : [];

    const secondaryLines = entry.secondaryLine
      ? wrapSingleParagraphLine(entry.secondaryLine, usableWidth, (t) =>
          measureWidth(t, "italic", secondaryFontSize)
        )
      : [];

    const descLines = entry.description
      ? wrapMultilineText(entry.description, usableWidth, (t) =>
          measureWidth(t, "regular", fontSizePt)
        )
      : [];

    const bulletIndent = 14;
    const bulletTextWidth = Math.max(40, usableWidth - bulletIndent);
    const preparedBullets = Array.isArray(entry.bullets)
      ? entry.bullets
          .map((b) =>
            wrapMultilineText(b, bulletTextWidth, (t) =>
              measureWidth(t, "regular", fontSizePt)
            )
          )
          .filter((lines) => lines.length > 0)
      : [];

    return {
      dateText,
      dateW,
      inlineDateFits,
      wrappedDateLines,
      titleLines,
      secondaryLines,
      descLines,
      preparedBullets,
      bulletIndent,
    };
  };

  const renderBulletList = (preparedBullets, indentPt = 14) => {
    const bulletCharW = measureWidth("•", "bold", fontSizePt);
    const bulletX = marginLeft + 4;

    for (const lines of preparedBullets) {
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        ensureSpace(bodyLineH);
        if (idx === 0) {
          emitText({
            text: "•",
            x: bulletX,
            y: cursorY,
            styleKey: "bold",
            sizePt: fontSizePt,
            widthPt: bulletCharW,
            lineHeightPt: bodyLineH,
          });
        }
        if (line) {
          const w = measureWidth(line, "regular", fontSizePt);
          emitText({
            text: line,
            x: marginLeft + indentPt,
            y: cursorY,
            styleKey: "regular",
            sizePt: fontSizePt,
            widthPt: w,
            lineHeightPt: bodyLineH,
          });
        }
        cursorY += bodyLineH;
      }
      cursorY += 1.5;
    }
  };

  const computeEntryMinHeight = (el) =>
    Math.max(1, el.titleLines.length) * bodyLineH +
    el.wrappedDateLines.length * secondaryLineH +
    el.secondaryLines.length * secondaryLineH +
    (el.descLines.length > 0 || el.preparedBullets.length > 0 ? 2 + bodyLineH : 0);

  // 2. Ordered Visible Resume Sections
  for (let sIdx = 0; sIdx < (sections || []).length; sIdx++) {
    const sec = sections[sIdx];
    const headingText = String(sec.heading || "").toUpperCase();
    const headingLines = wrapSingleParagraphLine(headingText, usableWidth, (t) =>
      measureWidth(t, "bold", headingFontSize)
    );
    const headingTotalH = headingLines.length * headingLineH + 6;

    // Pre-compute first block height so heading never orphans alone at page bottom
    let firstChildMinH = bodyLineH;
    let cachedSkillLines = null;
    let cachedEntryLayouts = null;
    let cachedBullets = null;
    let cachedSummaryLines = null;
    let cachedInlineLines = null;

    if (sec.kind === "text") {
      cachedSummaryLines = wrapMultilineText(sec.text, usableWidth, (t) =>
        measureWidth(t, "regular", fontSizePt)
      );
      if (cachedSummaryLines.length === 0) continue;
      firstChildMinH = bodyLineH;
    } else if (sec.kind === "skills") {
      cachedSkillLines = (sec.groups || [])
        .map((grp) => {
          const runs = grp.category
            ? [
                {
                  text: `${grp.category}: `,
                  styleKey: "bold",
                  fontSizePt,
                  keepTogether: false,
                },
                {
                  text: (grp.skills || []).join(", "),
                  styleKey: "regular",
                  fontSizePt,
                },
              ]
            : [
                {
                  text: (grp.skills || []).join(", "),
                  styleKey: "regular",
                  fontSizePt,
                },
              ];
          return wrapStyledRuns(runs, usableWidth, measureWidth);
        })
        .filter((lines) => lines.length > 0);
      if (cachedSkillLines.length === 0) continue;
      firstChildMinH = bodyLineH;
    } else if (sec.kind === "entries") {
      cachedEntryLayouts = (sec.entries || []).map(prepareEntryLayout);
      if (cachedEntryLayouts.length === 0) continue;
      firstChildMinH = computeEntryMinHeight(cachedEntryLayouts[0]);
    } else if (sec.kind === "bullets") {
      const bulletTextW = Math.max(40, usableWidth - 14);
      cachedBullets = (sec.bullets || [])
        .map((b) =>
          wrapMultilineText(b, bulletTextW, (t) =>
            measureWidth(t, "regular", fontSizePt)
          )
        )
        .filter((lines) => lines.length > 0);
      if (cachedBullets.length === 0) continue;
      firstChildMinH = bodyLineH;
    } else if (sec.kind === "inlineList") {
      const joined = (sec.items || []).map((it) => it.text).join(" · ");
      cachedInlineLines = wrapSingleParagraphLine(joined, usableWidth, (t) =>
        measureWidth(t, "regular", fontSizePt)
      );
      if (cachedInlineLines.length === 0) continue;
      firstChildMinH = bodyLineH;
    }

    if (currentPage && currentPage.hasContent) {
      cursorY += sIdx === 0 && !header?.hasContent ? 0 : sectionSpacingPt;
    }

    const combinedKeepWithNext = Math.min(
      headingTotalH + firstChildMinH,
      bottomLimit - marginTop
    );
    ensureSpace(combinedKeepWithNext);

    for (const hl of headingLines) {
      ensureSpace(headingLineH);
      const w = measureWidth(hl, "bold", headingFontSize);
      emitText({
        text: hl,
        x: marginLeft,
        y: cursorY,
        styleKey: "bold",
        sizePt: headingFontSize,
        widthPt: w,
        lineHeightPt: headingLineH,
      });
      cursorY += headingLineH;
    }
    cursorY += 1.5;
    emitHorizontalRule(cursorY, 0.75, "#18181b");
    cursorY += 4.5;

    if (sec.kind === "text") {
      for (const line of cachedSummaryLines) {
        ensureSpace(bodyLineH);
        if (line) {
          emitText({
            text: line,
            x: marginLeft,
            y: cursorY,
            styleKey: "regular",
            sizePt: fontSizePt,
            widthPt: measureWidth(line, "regular", fontSizePt),
            lineHeightPt: bodyLineH,
          });
        }
        cursorY += bodyLineH;
      }
    } else if (sec.kind === "skills") {
      for (const grpLines of cachedSkillLines) {
        ensureSpace(bodyLineH);
        for (const runLine of grpLines) {
          emitRunLineLeft(runLine, marginLeft, bodyLineH);
        }
        cursorY += 2;
      }
    } else if (sec.kind === "entries") {
      for (let eIdx = 0; eIdx < cachedEntryLayouts.length; eIdx++) {
        const el = cachedEntryLayouts[eIdx];
        const entryMinHeaderH = computeEntryMinHeight(el);

        ensureSpace(Math.min(entryMinHeaderH, bottomLimit - marginTop));

        if (el.titleLines.length > 0) {
          for (let tlIdx = 0; tlIdx < el.titleLines.length; tlIdx++) {
            ensureSpace(bodyLineH);
            const rowY = cursorY;
            let x = marginLeft;
            for (const run of el.titleLines[tlIdx].runs) {
              emitText({
                text: run.text,
                x,
                y: rowY,
                styleKey: run.styleKey,
                sizePt: run.fontSizePt,
                widthPt: run.width,
                lineHeightPt: bodyLineH,
                linkHref: run.linkHref || null,
                underline: Boolean(run.underline),
              });
              x += run.width;
            }
            if (tlIdx === 0 && el.inlineDateFits && el.dateText) {
              emitText({
                text: el.dateText,
                x: marginLeft + usableWidth - el.dateW,
                y: rowY,
                styleKey: "regular",
                sizePt: secondaryFontSize,
                widthPt: el.dateW,
                lineHeightPt: bodyLineH,
              });
            }
            cursorY += bodyLineH;
          }
        } else if (el.inlineDateFits && el.dateText) {
          ensureSpace(bodyLineH);
          emitText({
            text: el.dateText,
            x: marginLeft + usableWidth - el.dateW,
            y: cursorY,
            styleKey: "regular",
            sizePt: secondaryFontSize,
            widthPt: el.dateW,
            lineHeightPt: bodyLineH,
          });
          cursorY += bodyLineH;
        }

        for (const dl of el.wrappedDateLines) {
          ensureSpace(secondaryLineH);
          emitText({
            text: dl,
            x: marginLeft,
            y: cursorY,
            styleKey: "regular",
            sizePt: secondaryFontSize,
            widthPt: measureWidth(dl, "regular", secondaryFontSize),
            lineHeightPt: secondaryLineH,
          });
          cursorY += secondaryLineH;
        }

        for (const sl of el.secondaryLines) {
          ensureSpace(secondaryLineH);
          emitText({
            text: sl,
            x: marginLeft,
            y: cursorY,
            styleKey: "italic",
            sizePt: secondaryFontSize,
            widthPt: measureWidth(sl, "italic", secondaryFontSize),
            lineHeightPt: secondaryLineH,
          });
          cursorY += secondaryLineH;
        }

        if (el.descLines.length > 0) {
          cursorY += 2;
          for (const dLine of el.descLines) {
            ensureSpace(bodyLineH);
            if (dLine) {
              emitText({
                text: dLine,
                x: marginLeft,
                y: cursorY,
                styleKey: "regular",
                sizePt: fontSizePt,
                widthPt: measureWidth(dLine, "regular", fontSizePt),
                lineHeightPt: bodyLineH,
              });
            }
            cursorY += bodyLineH;
          }
        }

        if (el.preparedBullets.length > 0) {
          cursorY += 2;
          renderBulletList(el.preparedBullets, el.bulletIndent);
        }

        if (eIdx < cachedEntryLayouts.length - 1) {
          cursorY += 4.5;
        }
      }
    } else if (sec.kind === "bullets") {
      renderBulletList(cachedBullets, 14);
    } else if (sec.kind === "inlineList") {
      for (const line of cachedInlineLines) {
        ensureSpace(bodyLineH);
        emitText({
          text: line,
          x: marginLeft,
          y: cursorY,
          styleKey: "regular",
          sizePt: fontSizePt,
          widthPt: measureWidth(line, "regular", fontSizePt),
          lineHeightPt: bodyLineH,
        });
        cursorY += bodyLineH;
      }
    }
  }

  // Strip any theoretical trailing empty page cleanly
  const nonEmptyPages = pages.filter((p) => p.hasContent);
  return {
    pages: nonEmptyPages,
    pageCount: nonEmptyPages.length,
    pageSpec,
  };
}
