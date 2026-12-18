import ResumeEntry from "./ResumeEntry";
import ResumeBulletList from "./ResumeBulletList";

function ResumeSection({ section, fontSizePx, lineSpacing, sectionSpacingPx }) {
  if (!section) return null;

  const headingFontSize = Number((fontSizePx * 1.04).toFixed(1));

  return (
    <section style={{ marginTop: `${sectionSpacingPx}px`, color: "#000000" }}>
      <h2
        style={{
          margin: "0 0 5px 0",
          paddingBottom: "2px",
          borderBottom: "1px solid #18181b",
          fontSize: `${headingFontSize}px`,
          fontWeight: 700,
          letterSpacing: "0.05em",
          textTransform: "uppercase",
          color: "#000000",
          overflowWrap: "anywhere",
        }}
      >
        {section.heading}
      </h2>

      {section.kind === "text" && (
        <p
          style={{
            margin: 0,
            lineHeight: lineSpacing,
            whiteSpace: "pre-line",
            overflowWrap: "anywhere",
          }}
        >
          {section.text}
        </p>
      )}

      {section.kind === "skills" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
          {section.groups.map((grp) => (
            <div
              key={grp.id}
              style={{
                lineHeight: lineSpacing,
                overflowWrap: "anywhere",
              }}
            >
              {grp.category ? (
                <>
                  <strong style={{ fontWeight: 700 }}>{grp.category}: </strong>
                  <span>{grp.skills.join(", ")}</span>
                </>
              ) : (
                <span>{grp.skills.join(", ")}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {section.kind === "entries" && (
        <div>
          {section.entries.map((entry) => (
            <ResumeEntry
              key={entry.id}
              entry={entry}
              lineSpacing={lineSpacing}
            />
          ))}
        </div>
      )}

      {section.kind === "bullets" && (
        <ResumeBulletList bullets={section.bullets} lineSpacing={lineSpacing} />
      )}

      {section.kind === "inlineList" && (
        <p
          style={{
            margin: 0,
            lineHeight: lineSpacing,
            overflowWrap: "anywhere",
          }}
        >
          {section.items.map((item) => item.text).join(" · ")}
        </p>
      )}
    </section>
  );
}

export default ResumeSection;
