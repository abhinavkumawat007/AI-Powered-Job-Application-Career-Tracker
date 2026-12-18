function ResumeHeader({ header, fontSizePx }) {
  if (!header?.hasContent) return null;

  const nameFontSize = Math.round(fontSizePx * 1.55);
  const subtitleFontSize = Math.round(fontSizePx * 1.05);
  const contactFontSize = Math.max(9.5, Number((fontSizePx * 0.9).toFixed(1)));

  return (
    <header
      style={{
        marginBottom: "10px",
        paddingBottom: "8px",
        borderBottom: "1.5px solid #000000",
        textAlign: "center",
        color: "#000000",
      }}
    >
      {header.fullName && (
        <h1
          style={{
            margin: 0,
            fontSize: `${nameFontSize}px`,
            fontWeight: 700,
            letterSpacing: "0.02em",
            lineHeight: 1.2,
            color: "#000000",
            overflowWrap: "anywhere",
          }}
        >
          {header.fullName}
        </h1>
      )}

      {header.professionalTitle && (
        <p
          style={{
            margin: "2px 0 0 0",
            fontSize: `${subtitleFontSize}px`,
            fontWeight: 500,
            color: "#18181b",
            overflowWrap: "anywhere",
          }}
        >
          {header.professionalTitle}
        </p>
      )}

      {Array.isArray(header.contactItems) && header.contactItems.length > 0 && (
        <div
          style={{
            marginTop: "5px",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "center",
            gap: "4px 10px",
            fontSize: `${contactFontSize}px`,
            lineHeight: 1.35,
            color: "#000000",
          }}
        >
          {header.contactItems.map((item, idx) => (
            <span
              key={`${item.text}_${idx}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "10px",
                maxWidth: "100%",
                overflowWrap: "anywhere",
              }}
            >
              {idx > 0 && (
                <span aria-hidden="true" style={{ color: "#52525b" }}>
                  |
                </span>
              )}
              {item.isClickable && item.href ? (
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: "#000000",
                    textDecoration: "underline",
                    textUnderlineOffset: "2px",
                    overflowWrap: "anywhere",
                  }}
                >
                  {item.text}
                </a>
              ) : (
                <span style={{ overflowWrap: "anywhere" }}>{item.text}</span>
              )}
            </span>
          ))}
        </div>
      )}
    </header>
  );
}

export default ResumeHeader;
