import React from 'react';
import { formatCitationPillLabel } from '../lib/api';

/**
 * Renders institutional Markdown text with inline `[CHUNK_ID]` tokens styled as
 * Footnote warm-gold citation pills (`[Item 1A · ¶14]`).
 */
export default function CitationText({
  text,
  citations = [],
  activeChunkId,
  onSelectCitation,
  includeTickerInPill = false,
}) {
  if (!text) return null;

  const citationMap = React.useMemo(() => {
    const map = new Map();
    for (const c of citations) {
      if (c?.chunk_id) map.set(c.chunk_id, c);
    }
    return map;
  }, [citations]);

  const renderInlineFormatting = (segment, keyPrefix) => {
    const tokens = segment.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((tok, idx) => {
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-headline text-headline-sm text-crisp-off-white">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`')) {
        return (
          <code
            key={`${keyPrefix}-c-${idx}`}
            className="font-mono text-mono-sm rounded-sm bg-surface-subtle px-1.5 py-0.5 text-warm-gold"
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{tok}</React.Fragment>;
    });
  };

  const renderWithCitations = (lineText, lineKey) => {
    const parts = lineText.split(/(\[[A-Za-z0-9_.\-]+_[0-9]+\])/g);
    return parts.map((part, i) => {
      if (part.startsWith('[') && part.endsWith(']')) {
        const chunkId = part.slice(1, -1);
        const matched = citationMap.get(chunkId);
        const isSelected = activeChunkId === chunkId;
        const label = formatCitationPillLabel(chunkId, includeTickerInPill);

        return (
          <button
            key={`${lineKey}-cit-${i}`}
            type="button"
            onClick={() => onSelectCitation && onSelectCitation(matched || { chunk_id: chunkId })}
            title={matched ? `${matched.section} — Click to inspect verbatim SEC filing passage` : chunkId}
            className={`mx-1 inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm transition-colors duration-120 cursor-pointer align-baseline ${
              isSelected
                ? 'bg-warm-gold border border-warm-gold text-on-warm-gold font-semibold'
                : 'bg-gold-tint border border-hairline-border text-warm-gold hover:border-warm-gold hover:bg-warm-gold hover:text-on-warm-gold'
            }`}
          >
            <span>[{label}]</span>
          </button>
        );
      }
      return (
        <React.Fragment key={`${lineKey}-seg-${i}`}>
          {renderInlineFormatting(part, `${lineKey}-${i}`)}
        </React.Fragment>
      );
    });
  };

  const lines = text.split('\n');
  const elements = [];
  let listBuffer = [];

  const flushList = (key) => {
    if (listBuffer.length > 0) {
      elements.push(
        <ul
          key={`ul-${key}`}
          className="flex flex-col gap-gutter-md pl-gutter-md border-l border-hairline-border my-2"
        >
          {listBuffer}
        </ul>
      );
      listBuffer = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    if (trimmed.startsWith('### ')) {
      flushList(idx);
      elements.push(
        <h3
          key={`h3-${idx}`}
          className="font-headline text-headline-md text-crisp-off-white mt-2"
        >
          {trimmed.slice(4)}
        </h3>
      );
      return;
    }

    if (trimmed.startsWith('## ')) {
      flushList(idx);
      elements.push(
        <h2
          key={`h2-${idx}`}
          className="font-display text-headline-lg text-crisp-off-white text-balance"
        >
          {trimmed.slice(3)}
        </h2>
      );
      return;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s+/.test(trimmed)) {
      const content = trimmed.replace(/^(-|\*|\d+\.)\s+/, '');
      listBuffer.push(
        <li key={`li-${idx}`} className="font-body text-body-md text-muted-slate leading-relaxed">
          {renderWithCitations(content, `li-${idx}`)}
        </li>
      );
      return;
    }

    flushList(idx);

    if (trimmed.startsWith('*') && trimmed.endsWith('*') && !trimmed.startsWith('**')) {
      elements.push(
        <p key={`note-${idx}`} className="mt-2 pt-2 border-t border-hairline-border font-body text-label-sm text-muted-slate">
          {renderInlineFormatting(trimmed.slice(1, -1), `note-${idx}`)}
        </p>
      );
      return;
    }

    elements.push(
      <p key={`p-${idx}`} className="font-body text-body-md text-crisp-off-white leading-relaxed">
        {renderWithCitations(trimmed, `p-${idx}`)}
      </p>
    );
  });

  flushList('final');

  return <div className="flex flex-col gap-gutter-md">{elements}</div>;
}
