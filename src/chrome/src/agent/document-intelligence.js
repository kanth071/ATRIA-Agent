/**
 * Pure, browser-neutral document structuring, PDF coordinate layout/table
 * reconstruction, duplicate detection, and chunked retrieval index.
 *
 * Keep byte-identical across Chrome and Firefox.
 */

const DEFAULT_CHUNK_CHARS = 1600;
const DEFAULT_CHUNK_OVERLAP = 200;

function normalizeTextForHash(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reconstruct clean line-by-line text and candidate tables from PDF.js
 * textContent items using (tx, ty) coordinates.
 * Falls back gracefully if items lack transform coordinates.
 */
export function reconstructPdfPageLayout(items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    return { text: '', lines: [], tables: [] };
  }

  const normalized = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const str = item.str.replace(/\u0000/g, '');
    if (!str.trim()) continue;
    const tr = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform : null;
    const x = tr && Number.isFinite(tr[4]) ? tr[4] : 0;
    const y = tr && Number.isFinite(tr[5]) ? tr[5] : null;
    const width = Number.isFinite(item.width) ? item.width : str.length * 4;
    normalized.push({ str, x, y, width });
  }

  if (normalized.length === 0) {
    return { text: '', lines: [], tables: [] };
  }

  const hasCoords = normalized.some(n => n.y !== null);
  if (!hasCoords) {
    const text = normalized.map(n => n.str).join(' ').replace(/\s+/g, ' ').trim();
    return { text, lines: text ? [text] : [], tables: [] };
  }

  // Group into lines by Y coordinate (PDF Y increases upward).
  const ySorted = [...normalized].sort((a, b) => (b.y ?? 0) - (a.y ?? 0) || a.x - b.x);
  const rows = [];
  const Y_TOLERANCE = 3.5;

  for (const item of ySorted) {
    const y = item.y ?? 0;
    let row = rows.find(r => Math.abs(r.y - y) <= Y_TOLERANCE);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  }

  rows.sort((a, b) => b.y - a.y);

  const lines = [];
  const rowCellsList = [];

  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    const cells = [];
    let currentCell = '';
    let prevEnd = null;
    for (const part of row.items) {
      const gap = prevEnd === null ? 0 : part.x - prevEnd;
      if (prevEnd !== null && gap > 18) {
        if (currentCell.trim()) cells.push(currentCell.trim());
        currentCell = part.str;
      } else {
        const sep = prevEnd !== null && gap > 2 && !currentCell.endsWith(' ') && !part.str.startsWith(' ') ? ' ' : '';
        currentCell += sep + part.str;
      }
      prevEnd = part.x + Math.max(0, part.width);
    }
    if (currentCell.trim()) cells.push(currentCell.trim());

    if (cells.length) {
      lines.push(cells.join('  '));
      rowCellsList.push(cells);
    }
  }

  // Detect contiguous multi-column blocks (>= 2 rows with >= 2 cells each).
  const tables = [];
  let block = [];
  const flushBlock = () => {
    if (block.length >= 2) {
      const maxCols = Math.max(...block.map(r => r.length));
      if (maxCols >= 2 && maxCols <= 12) {
        tables.push({
          rowCount: block.length,
          columnCount: maxCols,
          rows: block.map(r => r.slice(0, maxCols)),
        });
      }
    }
    block = [];
  };

  for (const cells of rowCellsList) {
    if (cells.length >= 2) {
      block.push(cells);
    } else {
      flushBlock();
    }
  }
  flushBlock();

  return {
    text: lines.join('\n').trim(),
    lines,
    tables,
  };
}

/**
 * Deduplicate blocks/sections and compute honest completeness metadata.
 */
export function buildStructuredDocumentOutline(input = {}) {
  const rawSections = Array.isArray(input.sections) ? input.sections : [];
  const seen = new Set();
  const sections = [];
  let duplicateBlocksRemoved = 0;

  for (let i = 0; i < rawSections.length; i++) {
    const sec = rawSections[i] || {};
    const heading = String(sec.heading || '').trim().slice(0, 300);
    const text = String(sec.text || '').trim();
    if (!heading && !text) continue;
    const key = normalizeTextForHash(`${heading}\n${text}`);
    if (key.length > 40 && seen.has(key)) {
      duplicateBlocksRemoved += 1;
      continue;
    }
    if (key.length > 40) seen.add(key);
    sections.push({
      index: sections.length,
      level: Number.isFinite(Number(sec.level)) ? Math.min(6, Math.max(1, Number(sec.level))) : 2,
      heading: heading || `Section ${sections.length + 1}`,
      text,
      charCount: text.length,
    });
  }

  const extractedChars = sections.reduce((sum, s) => sum + s.charCount, 0);
  const missingSections = Array.isArray(input.missingSections)
    ? input.missingSections.map(s => String(s || '').trim()).filter(Boolean).slice(0, 50)
    : [];
  const truncated = input.truncated === true || missingSections.length > 0;

  return {
    url: String(input.url || ''),
    title: String(input.title || ''),
    sections,
    outline: sections.map(s => ({
      index: s.index,
      level: s.level,
      heading: s.heading,
      charCount: s.charCount,
    })),
    tables: Array.isArray(input.tables) ? input.tables : [],
    completeness: {
      status: truncated ? 'partial' : 'complete',
      sectionCount: sections.length,
      extractedChars,
      duplicateBlocksRemoved,
      missingSections,
    },
  };
}

/**
 * Extract candidate reference/bibliography lines from document text or pages.
 */
export function extractReferenceCandidates(text, maxItems = 60) {
  const source = String(text || '');
  if (!source) return [];
  const refHeaderMatch = source.match(/\n\s*(references|bibliography|works cited)\s*\n/i);
  const tail = refHeaderMatch ? source.slice(refHeaderMatch.index + refHeaderMatch[0].length) : '';
  if (!tail) return [];

  const lines = tail.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const entries = [];
  let current = '';
  for (const line of lines) {
    if (/^(\[\d+\]|\d+\.\s)/.test(line) && current) {
      entries.push(current.trim());
      current = line;
    } else {
      current = current ? `${current} ${line}` : line;
    }
    if (entries.length >= maxItems) break;
  }
  if (current && entries.length < maxItems) entries.push(current.trim());
  return entries.slice(0, maxItems);
}

function tokenizeQuery(value) {
  return String(value || '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter(t => t.length >= 2);
}

/**
 * In-memory chunked retrieval index for long web pages and multi-page PDFs.
 * Keeps large documents searchable without re-sending entire bodies to the LLM.
 */
export class DocumentChunkIndex {
  constructor({ maxDocs = 24 } = {}) {
    this._maxDocs = Math.max(4, maxDocs);
    this._docs = new Map();
  }

  indexDocument(docId, payload = {}) {
    const key = String(docId || '').trim();
    if (!key) throw new Error('docId is required');

    const chunks = [];
    const chunkSize = Math.max(400, Number(payload.chunkSize) || DEFAULT_CHUNK_CHARS);
    const overlap = Math.min(Math.floor(chunkSize / 3), Math.max(0, Number(payload.overlap) || DEFAULT_CHUNK_OVERLAP));

    const pushChunkedText = (rawText, meta = {}) => {
      const text = String(rawText || '').trim();
      if (!text) return;
      if (text.length <= chunkSize) {
        chunks.push({ index: chunks.length, text, ...meta });
        return;
      }
      let start = 0;
      while (start < text.length) {
        const end = Math.min(text.length, start + chunkSize);
        chunks.push({
          index: chunks.length,
          text: text.slice(start, end),
          ...meta,
        });
        if (end >= text.length) break;
        start = Math.max(start + 1, end - overlap);
      }
    };

    if (Array.isArray(payload.pages) && payload.pages.length) {
      for (let i = 0; i < payload.pages.length; i++) {
        const pageEntry = payload.pages[i];
        const pageNumber = typeof pageEntry === 'object' && pageEntry !== null
          ? (pageEntry.pageNumber || i + 1)
          : (i + 1);
        const pageText = typeof pageEntry === 'object' && pageEntry !== null
          ? pageEntry.text
          : pageEntry;
        pushChunkedText(pageText, { pageNumber, sectionHeading: `Page ${pageNumber}` });
      }
    } else if (Array.isArray(payload.sections) && payload.sections.length) {
      for (const sec of payload.sections) {
        pushChunkedText(sec.text, {
          pageNumber: null,
          sectionHeading: String(sec.heading || ''),
        });
      }
    } else if (typeof payload.text === 'string') {
      pushChunkedText(payload.text, { pageNumber: null, sectionHeading: '' });
    }

    if (this._docs.size >= this._maxDocs && !this._docs.has(key)) {
      const oldestKey = this._docs.keys().next().value;
      if (oldestKey !== undefined) this._docs.delete(oldestKey);
    }

    const record = {
      docId: key,
      url: String(payload.url || ''),
      title: String(payload.title || ''),
      sourceType: String(payload.sourceType || 'html'),
      totalPages: Number(payload.totalPages) || null,
      chunkCount: chunks.length,
      chunks,
      indexedAt: Date.now(),
    };
    this._docs.set(key, record);
    return {
      docId: record.docId,
      url: record.url,
      title: record.title,
      sourceType: record.sourceType,
      chunkCount: record.chunkCount,
    };
  }

  getDocument(docId) {
    return this._docs.get(String(docId || '')) || null;
  }

  getChunk(docId, chunkIndex) {
    const doc = this.getDocument(docId);
    if (!doc) return null;
    const idx = Math.floor(Number(chunkIndex));
    if (!Number.isFinite(idx) || idx < 0 || idx >= doc.chunks.length) return null;
    return doc.chunks[idx];
  }

  search(docId, query, { topK = 5 } = {}) {
    const doc = this.getDocument(docId);
    if (!doc) return { found: false, matches: [] };
    const q = String(query || '').trim();
    const terms = tokenizeQuery(q);
    if (!q || terms.length === 0) {
      return {
        found: true,
        docId: doc.docId,
        chunkCount: doc.chunkCount,
        matches: doc.chunks.slice(0, Math.max(1, Math.min(10, topK))).map(c => ({ ...c, score: 1 })),
      };
    }

    const lowerQuery = q.toLowerCase();
    const scored = [];
    for (const chunk of doc.chunks) {
      const lower = chunk.text.toLowerCase();
      let score = 0;
      if (lower.includes(lowerQuery)) score += 6;
      for (const term of terms) {
        let pos = lower.indexOf(term);
        let hits = 0;
        while (pos !== -1 && hits < 10) {
          hits += 1;
          pos = lower.indexOf(term, pos + term.length);
        }
        if (hits > 0) score += 1 + Math.log1p(hits);
      }
      if (score > 0) {
        scored.push({
          chunkIndex: chunk.index,
          pageNumber: chunk.pageNumber ?? null,
          sectionHeading: chunk.sectionHeading || '',
          score: Math.round(score * 100) / 100,
          text: chunk.text,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex);
    return {
      found: true,
      docId: doc.docId,
      url: doc.url,
      title: doc.title,
      chunkCount: doc.chunkCount,
      matches: scored.slice(0, Math.max(1, Math.min(12, Number(topK) || 5))),
    };
  }
}
