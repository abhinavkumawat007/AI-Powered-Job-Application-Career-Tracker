function ResumeBulletList({ bullets, lineSpacing }) {
  if (!Array.isArray(bullets) || bullets.length === 0) return null;

  return (
    <ul
      style={{
        margin: "3px 0 0 0",
        paddingLeft: "18px",
        listStyleType: "disc",
        color: "#000000",
      }}
    >
      {bullets.map((bullet, idx) => (
        <li
          key={idx}
          style={{
            marginBottom: "2px",
            lineHeight: lineSpacing,
            overflowWrap: "anywhere",
            whiteSpace: "pre-line",
          }}
        >
          {bullet}
        </li>
      ))}
    </ul>
  );
}

export default ResumeBulletList;
