import ResumeBulletList from "./ResumeBulletList";

function ResumeEntry({ entry, lineSpacing }) {
  if (!entry) return null;

  return (
    <div style={{ marginBottom: "7px", color: "#000000" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "2px 14px",
        }}
      >
        <div
          style={{
            minWidth: 0,
            flex: "1 1 auto",
            fontWeight: 700,
            overflowWrap: "anywhere",
          }}
        >
          <span>{entry.primaryHeading}</span>
          {Array.isArray(entry.links) && entry.links.length > 0 && (
            <span style={{ fontWeight: 400, marginLeft: "6px" }}>
              {entry.links.map((lnk, i) => (
                <span key={`${lnk.text}_${i}`}>
                  {i > 0 ? " · " : "("}
                  {lnk.isClickable && lnk.href ? (
                    <a
                      href={lnk.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: "#000000",
                        textDecoration: "underline",
                        textUnderlineOffset: "2px",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {lnk.text}
                    </a>
                  ) : (
                    <span style={{ overflowWrap: "anywhere" }}>{lnk.text}</span>
                  )}
                  {i === entry.links.length - 1 ? ")" : ""}
                </span>
              ))}
            </span>
          )}
        </div>

        {entry.dateText && (
          <div
            style={{
              flexShrink: 0,
              fontWeight: 500,
              fontSize: "0.94em",
              color: "#18181b",
              whiteSpace: "nowrap",
            }}
          >
            {entry.dateText}
          </div>
        )}
      </div>

      {entry.secondaryLine && (
        <div
          style={{
            fontStyle: "italic",
            fontSize: "0.95em",
            color: "#18181b",
            marginTop: "1px",
            overflowWrap: "anywhere",
          }}
        >
          {entry.secondaryLine}
        </div>
      )}

      {entry.description && (
        <p
          style={{
            margin: "3px 0 0 0",
            lineHeight: lineSpacing,
            whiteSpace: "pre-line",
            overflowWrap: "anywhere",
          }}
        >
          {entry.description}
        </p>
      )}

      <ResumeBulletList bullets={entry.bullets} lineSpacing={lineSpacing} />
    </div>
  );
}

export default ResumeEntry;
