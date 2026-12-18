import ResumeHeader from "./ResumeHeader";
import ResumeSection from "./ResumeSection";

function ResumeDocument({ model, estimatedPages = 1, innerFlowRef }) {
  const { settings, header, sections } = model;
  const { pageSpec, marginsPx, fontStack, fontSizePx, lineSpacing, sectionSpacingPx, usableHeightPx } =
    settings;

  const minTotalHeightPx = Math.max(
    pageSpec.heightPx,
    marginsPx.top + marginsPx.bottom + estimatedPages * usableHeightPx
  );

  const gutterMarkers = [];
  for (let p = 2; p <= estimatedPages; p++) {
    const markerTop = marginsPx.top + (p - 1) * usableHeightPx;
    gutterMarkers.push({ pageNumber: p, topPx: markerTop });
  }

  return (
    <article
      aria-label="Resume document preview"
      data-testid="resume-document-sheet"
      style={{
        position: "relative",
        width: `${pageSpec.widthPx}px`,
        minHeight: `${minTotalHeightPx}px`,
        backgroundColor: "#ffffff",
        color: "#000000",
        fontFamily: fontStack,
        fontSize: `${fontSizePx}px`,
        lineHeight: lineSpacing,
        paddingTop: `${marginsPx.top}px`,
        paddingRight: `${marginsPx.right}px`,
        paddingBottom: `${marginsPx.bottom}px`,
        paddingLeft: `${marginsPx.left}px`,
        boxSizing: "border-box",
        boxShadow: "0 8px 28px rgba(0, 0, 0, 0.14)",
      }}
    >
      {/* Non-overlapping left-margin estimated page boundary indicators */}
      {gutterMarkers.map((marker) => (
        <div
          key={marker.pageNumber}
          aria-hidden="true"
          style={{
            position: "absolute",
            top: `${marker.topPx}px`,
            left: "4px",
            fontSize: "9px",
            fontWeight: 600,
            color: "#71717a",
            pointerEvents: "none",
            userSelect: "none",
          }}
        >
          P{marker.pageNumber}~
        </div>
      ))}

      <div ref={innerFlowRef} data-testid="resume-document-flow">
        <ResumeHeader header={header} fontSizePx={fontSizePx} />

        {sections.map((section) => (
          <ResumeSection
            key={section.key}
            section={section}
            fontSizePx={fontSizePx}
            lineSpacing={lineSpacing}
            sectionSpacingPx={sectionSpacingPx}
          />
        ))}
      </div>
    </article>
  );
}

export default ResumeDocument;
