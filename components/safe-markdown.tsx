import * as React from "react";
import Link from "next/link";

function isSafeLinkUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^(mailto|tel):/i.test(trimmed)) return true;
  return false;
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return false;
}

export function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Supports images, bold, italic, inline code, and internal/external links — never raw HTML
  const pattern =
    /(!\[[^\]]*\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];

    if (token.startsWith("![")) {
      const m = token.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (m && isSafeImageUrl(m[2])) {
        tokens.push(
          <img
            key={key++}
            src={m[2]}
            alt={m[1] || "DRIP 4 image"}
            className="my-5 w-full rounded-2xl border border-border/70 object-cover"
          />,
        );
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(
        <em key={key++} className="italic text-foreground/90">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const m = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (m && isSafeLinkUrl(m[2])) {
        const href = m[2];
        if (href.startsWith("/")) {
          tokens.push(
            <Link
              key={key++}
              href={href}
              className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
            >
              {m[1]}
            </Link>,
          );
        } else {
          tokens.push(
            <a
              key={key++}
              href={href}
              target={/^https?:/i.test(href) ? "_blank" : undefined}
              rel={/^https?:/i.test(href) ? "noopener noreferrer" : undefined}
              className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
            >
              {m[1]}
            </a>,
          );
        }
      } else {
        tokens.push(token);
      }
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = parseTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function SafeMarkdownContent({
  content,
  suppressH1 = false,
}: {
  content: string;
  suppressH1?: boolean;
}) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let key = 0;
  let hasH1 = suppressH1;

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i] ?? "";
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    // Markdown table block
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
      const headers = parseTableRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().includes("|")) {
        rows.push(parseTableRow(lines[i] ?? ""));
        i++;
      }
      blocks.push(
        <div key={key++} className="my-5 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-border bg-muted/40 text-foreground">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-4 py-2.5 font-medium">
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 text-muted-foreground">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5">
                      {renderInlineMarkdown(row[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Unordered list block
    if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        if (cur.startsWith("- ") || cur.startsWith("* ")) {
          items.push(cur.slice(2));
          i++;
        } else {
          break;
        }
      }
      blocks.push(
        <ul
          key={key++}
          className="my-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered (numbered) list block
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        const m = cur.match(/^\d+\.\s+(.*)$/);
        if (m) {
          items.push(m[1]);
          i++;
        } else {
          break;
        }
      }
      blocks.push(
        <ol
          key={key++}
          className="my-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Standalone image block `![alt](src)`
    const imgOnly = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgOnly && isSafeImageUrl(imgOnly[2])) {
      blocks.push(
        <figure key={key++} className="my-6">
          <img
            src={imgOnly[2]}
            alt={imgOnly[1] || "DRIP 4 photo"}
            className="max-h-[480px] w-full rounded-2xl border border-border/70 bg-muted/30 object-cover"
          />
          {imgOnly[1] && (
            <figcaption className="mt-2 text-center text-xs text-muted-foreground">
              {imgOnly[1]}
            </figcaption>
          )}
        </figure>,
      );
      i++;
      continue;
    }

    // Headings
    if (line.startsWith("# ")) {
      if (!hasH1) {
        hasH1 = true;
        blocks.push(
          <h1
            key={key++}
            className="text-3xl font-medium tracking-tight text-foreground sm:text-4xl"
          >
            {renderInlineMarkdown(line.slice(2))}
          </h1>,
        );
      } else {
        blocks.push(
          <h2 key={key++} className="mt-8 text-xl font-medium tracking-tight text-foreground">
            {renderInlineMarkdown(line.slice(2))}
          </h2>,
        );
      }
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={key++} className="mt-8 text-lg font-medium tracking-tight text-foreground">
          {renderInlineMarkdown(line.slice(3))}
        </h2>,
      );
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={key++} className="mt-6 text-base font-medium text-foreground">
          {renderInlineMarkdown(line.slice(4))}
        </h3>,
      );
      i++;
      continue;
    }

    blocks.push(
      <p key={key++} className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
        {renderInlineMarkdown(line)}
      </p>,
    );
    i++;
  }

  return <>{blocks}</>;
}
