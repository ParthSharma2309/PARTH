import React from 'react';
import { Citation } from '../../types/index.ts';

interface SafeMarkdownProps {
  content: string;
  onCitationClick?: (marker: number) => void;
  activeMarker?: number | null;
  citations?: Citation[];
}

/**
 * Renders markdown text safely with DocuMind exact styling:
 * - Inline citations ([1] and [2, 4, 6]) rendered as .cit-chip buttons
 * - Headings (#, ##, ###, ####), bullet lists (* and -), numbered lists, blockquotes, code blocks
 * - Bold (**text**), italic (*text*), inline code (`text`), highlights (==text==), links
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({
  content,
  onCitationClick,
  activeMarker,
  citations,
}) => {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="safe-md space-y-3 text-[var(--text)] leading-[1.7] font-sans text-[15px] max-w-full overflow-hidden">
      {blocks.map((block, bIdx) => {
        if (block.type === 'code') {
          return (
            <pre
              key={bIdx}
              className="p-4 bg-[var(--surface-subtle)] text-[var(--text)] rounded-[8px] text-xs font-mono overflow-x-auto my-2 border border-[var(--border)] max-w-full min-w-0"
            >
              <code>{block.text}</code>
            </pre>
          );
        }

        if (block.type === 'h4') {
          return (
            <h5 key={bIdx} className="font-serif text-[15px] font-semibold text-[var(--text)] pt-2 pb-0.5">
              {renderInline(block.text, onCitationClick, activeMarker, citations)}
            </h5>
          );
        }
        if (block.type === 'h3') {
          return (
            <h4 key={bIdx} className="font-serif text-base font-semibold text-[var(--text)] pt-2.5 pb-1">
              {renderInline(block.text, onCitationClick, activeMarker, citations)}
            </h4>
          );
        }
        if (block.type === 'h2') {
          return (
            <h3 key={bIdx} className="font-serif text-lg font-semibold text-[var(--text)] pt-3 pb-1 border-b border-[var(--border)]">
              {renderInline(block.text, onCitationClick, activeMarker, citations)}
            </h3>
          );
        }
        if (block.type === 'h1') {
          return (
            <h2 key={bIdx} className="font-serif text-xl font-semibold text-[var(--text)] pt-4 pb-1.5">
              {renderInline(block.text, onCitationClick, activeMarker, citations)}
            </h2>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={bIdx}
              className="border border-[var(--border)] px-4 py-2.5 italic text-[var(--text)] bg-[var(--surface-subtle)] my-2 rounded-[6px] break-words"
            >
              <span>
                {renderInline(block.text, onCitationClick, activeMarker, citations)}
              </span>
            </blockquote>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1.5 text-[var(--text)] break-words">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInline(item, onCitationClick, activeMarker, citations)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={bIdx} className="list-decimal pl-5 space-y-1.5 text-[var(--text)] break-words">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInline(item, onCitationClick, activeMarker, citations)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'p') {
          return (
            <p key={bIdx} className="break-words leading-relaxed overflow-wrap-anywhere">
              {renderInline(block.text, onCitationClick, activeMarker, citations)}
            </p>
          );
        }

        return null;
      })}
    </div>
  );
};

type MarkdownBlock =
  | { type: 'code'; text: string }
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'h4'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'p'; text: string };

function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const type = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
      blocks.push({ type, text: headingMatch[2] });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (consecutive plain lines until blank line or block starter)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^#{1,4}\s+/.test(cur) ||
        cur.startsWith('> ') ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'p', text: paraLines.join(' ') });
    }
  }

  return blocks;
}

/**
 * Safely parses inline formatting:
 * - Citation markers: [1] and [2, 4, 6] rendered as .cit-chip buttons
 * - Highlighted evidence: ==text== rendered as <mark>
 * - Markdown links: [link text](url)
 * - Bold: **text**
 * - Italic: *text*
 * - Inline code: `text`
 */
type InlinePart =
  | { kind: 'text'; value: string }
  | { kind: 'node'; value: React.ReactNode; isShortInline?: boolean }
  | { kind: 'citations'; markers: number[]; keyBase: number };

function renderInline(
  text: string,
  onCitationClick?: (marker: number) => void,
  activeMarker?: number | null,
  citations?: Citation[],
  depth: number = 0
): React.ReactNode[] {
  const tokenRegex =
    /(\[(?:\d+(?:\s*,\s*\d+)*)\](?:\s*,?\s*\[(?:\d+(?:\s*,\s*\d+)*)\])*)|(==([^=]+)==)|(\[([^\]]+)\]\(([^)]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(`([^`]+)`)/g;
  const parts: InlinePart[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const uniqueDocs = citations ? Array.from(new Set(citations.map((c) => c.documentId || c.documentName))) : [];

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ kind: 'text', value: text.substring(lastIndex, match.index) });
    }

    if (match[1]) {
      // One or more adjacent citation markers: [1], [1, 2], [1][2], [1] [2], [1], [2]
      const rawMatches = match[1].match(/\d+/g) || [];
      const seenMarkers = new Set<number>();
      const markers: number[] = [];
      for (const rawNum of rawMatches) {
        const num = parseInt(rawNum, 10);
        if (!isNaN(num) && !seenMarkers.has(num)) {
          seenMarkers.add(num);
          markers.push(num);
        }
      }

      const prevPart = parts[parts.length - 1];
      if (prevPart && prevPart.kind === 'citations') {
        for (const num of markers) {
          if (!prevPart.markers.includes(num)) {
            prevPart.markers.push(num);
          }
        }
      } else if (markers.length > 0) {
        parts.push({ kind: 'citations', markers, keyBase: match.index });
      }
    } else if (match[2]) {
      // Highlight: ==text==
      parts.push({
        kind: 'node',
        isShortInline: match[3].length <= 24,
        value: (
          <mark key={`mark-${match.index}`}>
            {depth < 3 ? renderInline(match[3], onCitationClick, activeMarker, citations, depth + 1) : match[3]}
          </mark>
        ),
      });
    } else if (match[4]) {
      // Markdown link: [text](url)
      const linkText = match[5];
      const rawUrl = match[6].trim();
      const isSafe = /^(https?:\/\/|mailto:|#)/i.test(rawUrl);
      const isExternal = /^https?:\/\//i.test(rawUrl);

      if (isSafe) {
        parts.push({
          kind: 'node',
          isShortInline: linkText.length <= 24,
          value: (
            <a
              key={`link-${match.index}`}
              href={rawUrl}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              className="text-[var(--accent-ink)] hover:text-[var(--accent-hover)] underline underline-offset-3 break-all font-medium transition-colors"
            >
              {linkText}
            </a>
          ),
        });
      } else {
        parts.push({ kind: 'text', value: linkText });
      }
    } else if (match[7]) {
      // Bold text: **text**
      parts.push({
        kind: 'node',
        isShortInline: match[8].length <= 24,
        value: (
          <strong key={`bold-${match.index}`} className="font-semibold text-[var(--text)]">
            {depth < 3 ? renderInline(match[8], onCitationClick, activeMarker, citations, depth + 1) : match[8]}
          </strong>
        ),
      });
    } else if (match[9]) {
      // Italic text: *text*
      parts.push({
        kind: 'node',
        isShortInline: match[10].length <= 24,
        value: (
          <em key={`em-${match.index}`} className="italic">
            {depth < 3 ? renderInline(match[10], onCitationClick, activeMarker, citations, depth + 1) : match[10]}
          </em>
        ),
      });
    } else if (match[11]) {
      // Inline code: `text`
      parts.push({
        kind: 'node',
        isShortInline: match[12].length <= 24,
        value: (
          <code
            key={`code-${match.index}`}
            className="bg-[var(--surface-subtle)] text-[var(--text)] text-xs px-1.5 py-0.5 rounded-[4px] font-mono border border-[var(--border)] break-words"
          >
            {match[12]}
          </code>
        ),
      });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push({ kind: 'text', value: text.substring(lastIndex) });
  }

  const renderChipGroup = (markers: number[], keyBase: number, hasLeadingSpace: boolean) => {
    if (markers.length === 1) {
      const markerNum = markers[0];
      const isActive = activeMarker === markerNum;
      const cit = citations?.find((c) => c.marker === markerNum);
      const isSecondDoc = cit ? uniqueDocs.indexOf(cit.documentId || cit.documentName) === 1 : false;

      return (
        <button
          key={`cit-${keyBase}-0-${markerNum}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCitationClick?.(markerNum);
          }}
          className={`cit-chip !m-0 align-baseline${hasLeadingSpace ? '' : ' ml-0.5'} ${isSecondDoc ? 'doc-2' : ''} ${isActive ? 'is-active ring-2 ring-[var(--focus)]' : ''}`}
          title={`Source [${markerNum}]${cit ? `: ${cit.documentName} (p.${cit.pageNumber})` : ''}`}
          aria-label={`Source ${markerNum}`}
        >
          {markerNum}
        </button>
      );
    }

    return (
      <span
        key={`cit-group-${keyBase}`}
        className={`cit-group${hasLeadingSpace ? '' : ' ml-0.5'}`}
      >
        {markers.map((markerNum, mIdx) => {
          const isActive = activeMarker === markerNum;
          const cit = citations?.find((c) => c.marker === markerNum);
          const isSecondDoc = cit ? uniqueDocs.indexOf(cit.documentId || cit.documentName) === 1 : false;

          return (
            <button
              key={`cit-${keyBase}-${mIdx}-${markerNum}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCitationClick?.(markerNum);
              }}
              className={`cit-chip ${isSecondDoc ? 'doc-2' : ''} ${isActive ? 'is-active' : ''}`}
              title={`Citation [${markerNum}]${cit ? `: ${cit.documentName} (p.${cit.pageNumber})` : ''}`}
              aria-label={`Citation ${markerNum}`}
            >
              {markerNum}
            </button>
          );
        })}
      </span>
    );
  };

  // Merge each chip group with the word immediately preceding it (and immediate closing punctuation) inside a white-space: nowrap span
  const entries: Array<{ node: React.ReactNode; isShortInline?: boolean }> = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.kind !== 'citations') {
      entries.push({
        node: part.value,
        isShortInline: part.kind === 'node' ? part.isShortInline : false,
      });
      continue;
    }

    // Consume immediate trailing sentence punctuation (e.g., ".", ",", ";") so it stays attached to the chip group
    let trailingPunct = '';
    const nextPart = parts[i + 1];
    if (nextPart && nextPart.kind === 'text') {
      const punctMatch = nextPart.value.match(/^([.,;:!?)'"\]]+)(.*)$/);
      if (punctMatch) {
        trailingPunct = punctMatch[1];
        nextPart.value = punctMatch[2];
      }
    }

    const lastEntry = entries[entries.length - 1];
    if (lastEntry && typeof lastEntry.node === 'string' && lastEntry.node.length > 0) {
      const wordMatch = lastEntry.node.match(/^([\s\S]*?)(\S+\s*)$/);
      if (wordMatch) {
        const prefix = wordMatch[1];
        const lastWordAndSpace = wordMatch[2];
        const hasLeadingSpace = /\s$/.test(lastWordAndSpace);
        entries.pop();
        if (prefix) {
          entries.push({ node: prefix });
        }
        entries.push({
          node: (
            <span key={`cit-wrap-${part.keyBase}`} className="whitespace-nowrap">
              {lastWordAndSpace}
              {renderChipGroup(part.markers, part.keyBase, hasLeadingSpace)}
              {trailingPunct}
            </span>
          ),
        });
        continue;
      }

      // Whitespace-only text right after a short inline element (e.g., **word** [1])
      const prevEntry = entries[entries.length - 2];
      if (lastEntry.node.trim() === '' && prevEntry?.isShortInline) {
        const spaceText = lastEntry.node;
        entries.pop();
        entries.pop();
        entries.push({
          node: (
            <span key={`cit-wrap-${part.keyBase}`} className="whitespace-nowrap">
              {prevEntry.node}
              {spaceText}
              {renderChipGroup(part.markers, part.keyBase, true)}
              {trailingPunct}
            </span>
          ),
        });
        continue;
      }
    } else if (lastEntry?.isShortInline) {
      entries.pop();
      entries.push({
        node: (
          <span key={`cit-wrap-${part.keyBase}`} className="whitespace-nowrap">
            {lastEntry.node}
            {renderChipGroup(part.markers, part.keyBase, false)}
            {trailingPunct}
          </span>
        ),
      });
      continue;
    }

    entries.push({
      node: (
        <span key={`cit-wrap-${part.keyBase}`} className="whitespace-nowrap">
          {renderChipGroup(part.markers, part.keyBase, false)}
          {trailingPunct}
        </span>
      ),
    });
  }

  return entries.map((e) => e.node);
}
