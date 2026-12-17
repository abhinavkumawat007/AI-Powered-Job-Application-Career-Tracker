import { Fragment } from "react";

const SAFE_URL_REGEX = /^https?:\/\/[^\s<>"]+$/i;

function renderInline(text, keyPrefix) {
  const input = String(text || "");
  if (!input) return null;

  // Tokenize inline code, bold, italic, and markdown links conservatively
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      parts.push(input.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key}
          className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && SAFE_URL_REGEX.test(linkMatch[2].trim())) {
        parts.push(
          <a
            key={key}
            href={linkMatch[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-[var(--accent)] underline-offset-2 hover:text-[var(--accent)]"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(linkMatch ? linkMatch[1] : token);
      }
    } else {
      parts.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < input.length) {
    parts.push(input.slice(lastIndex));
  }

  return parts.map((part, i) => <Fragment key={`${keyPrefix}-p-${i}`}>{part}</Fragment>);
}

function isTableDivider(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function parseTableCells(line) {
  return String(line || "")
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/**
 * Pure-React safe markdown renderer supporting headings, paragraphs,
 * unordered/ordered lists, tables, code blocks, and safe http/https links
 * without dangerouslySetInnerHTML.
 */
function SafeMarkdown({ content = "" }) {
  const lines = String(content || "").split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", text: codeLines.join("\n") });
      continue;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = parseTableCells(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseTableCells(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(
        lines[i].trim().includes("|") &&
        i + 1 < lines.length &&
        isTableDivider(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "p", text: paraLines.join(" ") });
  }

  return (
    <div className="space-y-2.5 text-sm leading-6 text-[var(--text-primary)]">
      {blocks.map((block, bIdx) => {
        if (block.type === "heading") {
          const Tag = block.level <= 2 ? "h3" : "h4";
          return (
            <Tag
              key={bIdx}
              className="pt-1 font-semibold text-[var(--text-primary)]"
            >
              {renderInline(block.text, `h-${bIdx}`)}
            </Tag>
          );
        }

        if (block.type === "code") {
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--text-primary)]"
            >
              <code>{block.text}</code>
            </pre>
          );
        }

        if (block.type === "table") {
          return (
            <div
              key={bIdx}
              className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)]">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        className="px-3 py-2 font-semibold text-[var(--text-primary)]"
                      >
                        {renderInline(header, `th-${bIdx}-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {block.headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3 py-2 align-top text-[var(--text-secondary)]"
                        >
                          {renderInline(row[cIdx] || "", `td-${bIdx}-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "ul") {
          return (
            <ul key={bIdx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, idx) => (
                <li key={idx} className="break-words text-[var(--text-primary)]">
                  {renderInline(item, `ul-${bIdx}-${idx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={bIdx} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, idx) => (
                <li key={idx} className="break-words text-[var(--text-primary)]">
                  {renderInline(item, `ol-${bIdx}-${idx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={bIdx} className="break-words">
            {renderInline(block.text, `p-${bIdx}`)}
          </p>
        );
      })}
    </div>
  );
}

export default SafeMarkdown;
