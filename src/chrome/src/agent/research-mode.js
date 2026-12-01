/**
 * Pure, browser-neutral Dedicated Research Mode store, academic source schema,
 * and cross-paper comparison builder. Keep byte-identical across Chrome & Firefox.
 */

export const ACADEMIC_DOMAINS = Object.freeze([
  { id: 'google_scholar', label: 'Google Scholar', pattern: /(^|\.)scholar\.google\./i },
  { id: 'arxiv', label: 'arXiv', pattern: /(^|\.)arxiv\.org$/i },
  { id: 'ieee', label: 'IEEE Xplore', pattern: /(^|\.)ieeexplore\.ieee\.org$/i },
  { id: 'springer', label: 'SpringerLink', pattern: /(^|\.)link\.springer\.com$/i },
  { id: 'sciencedirect', label: 'ScienceDirect', pattern: /(^|\.)sciencedirect\.com$/i },
  { id: 'researchgate', label: 'ResearchGate', pattern: /(^|\.)researchgate\.net$/i },
  { id: 'pubmed', label: 'PubMed', pattern: /(^|\.)pubmed\.ncbi\.nlm\.nih\.gov$/i },
  { id: 'pmc', label: 'PubMed Central', pattern: /(^|\.)pmc\.ncbi\.nlm\.nih\.gov$/i },
  { id: 'semanticscholar', label: 'Semantic Scholar', pattern: /(^|\.)semanticscholar\.org$/i },
  { id: 'openreview', label: 'OpenReview', pattern: /(^|\.)openreview\.net$/i },
  { id: 'aclanthology', label: 'ACL Anthology', pattern: /(^|\.)aclanthology\.org$/i },
  { id: 'biorxiv', label: 'bioRxiv / medRxiv', pattern: /(^|\.)(biorxiv|medrxiv)\.org$/i },
  { id: 'acm', label: 'ACM Digital Library', pattern: /(^|\.)dl\.acm\.org$/i },
]);

export function classifyAcademicUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    const host = parsed.hostname.toLowerCase();
    for (const entry of ACADEMIC_DOMAINS) {
      if (entry.pattern.test(host)) return { id: entry.id, label: entry.label, host };
    }
    if (/\.(edu|ac\.[a-z]{2})$/i.test(host)) {
      return { id: 'university', label: 'University / Academic Site', host };
    }
    return null;
  } catch {
    return null;
  }
}

const PAPER_TEXT_FIELDS = [
  'problemStatement',
  'objectives',
  'methodology',
  'dataset',
  'modelArchitecture',
  'experimentalSetup',
  'evaluationMetrics',
  'results',
  'limitations',
  'futureWork',
];

function cleanStr(value, max = 4000) {
  return String(value || '').replace(/\u0000/g, '').trim().slice(0, max);
}

function cleanList(value, maxItems = 40, maxItemChars = 400) {
  if (!Array.isArray(value)) return [];
  return value.map(v => cleanStr(v, maxItemChars)).filter(Boolean).slice(0, maxItems);
}

function cleanCitations(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(c => c && typeof c === 'object')
    .map(c => ({
      claim: cleanStr(c.claim, 500),
      url: cleanStr(c.url, 1000),
      pageOrSection: cleanStr(c.pageOrSection || c.ref || '', 120),
      kind: c.kind === 'ai_interpretation' ? 'ai_interpretation' : 'extracted_evidence',
    }))
    .filter(c => c.claim || c.url)
    .slice(0, 60);
}

export function normalizeResearchSource(input = {}, existingId = null) {
  const title = cleanStr(input.title, 400);
  const url = cleanStr(input.url, 1500);
  if (!title && !url) throw new Error('Research source requires at least a title or url.');

  const sourceId = existingId || cleanStr(input.sourceId, 80) || `src_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const accessStatus = ['full_text', 'abstract_only', 'paywalled', 'partial'].includes(input.accessStatus)
    ? input.accessStatus
    : 'partial';

  const record = {
    sourceId,
    title: title || url,
    url,
    authors: cleanList(input.authors, 30, 120),
    year: cleanStr(input.year, 20),
    venue: cleanStr(input.venue, 200),
    academicSite: classifyAcademicUrl(url)?.label || '',
    accessStatus,
    abstract: cleanStr(input.abstract, 4000),
    problemStatement: cleanStr(input.problemStatement, 2000),
    objectives: cleanStr(input.objectives, 2000),
    methodology: cleanStr(input.methodology, 3000),
    dataset: cleanStr(input.dataset, 2000),
    modelArchitecture: cleanStr(input.modelArchitecture, 2000),
    experimentalSetup: cleanStr(input.experimentalSetup, 2000),
    evaluationMetrics: cleanStr(input.evaluationMetrics, 2000),
    results: cleanStr(input.results, 3000),
    limitations: cleanStr(input.limitations, 2000),
    futureWork: cleanStr(input.futureWork, 2000),
    references: cleanList(input.references, 80, 400),
    citations: cleanCitations(input.citations),
    missingEvidence: cleanList(input.missingEvidence, 20, 200),
    aiInterpretation: cleanStr(input.aiInterpretation, 3000),
    updatedAt: Date.now(),
  };

  for (const field of PAPER_TEXT_FIELDS) {
    if (!record[field] && !record.missingEvidence.includes(field)) {
      record.missingEvidence.push(field);
    }
  }
  return record;
}

export class ResearchWorkspaceStore {
  constructor() {
    this._workspaces = new Map();
  }

  _ensure(tabId) {
    let ws = this._workspaces.get(tabId);
    if (!ws) {
      ws = {
        tabId,
        topic: '',
        sources: [],
        comparison: null,
        updatedAt: Date.now(),
      };
      this._workspaces.set(tabId, ws);
    }
    return ws;
  }

  setTopic(tabId, topic) {
    const ws = this._ensure(tabId);
    ws.topic = cleanStr(topic, 500);
    ws.updatedAt = Date.now();
    return ws;
  }

  addOrUpdateSource(tabId, input) {
    const ws = this._ensure(tabId);
    const urlKey = cleanStr(input?.url, 1500).toLowerCase();
    const titleKey = cleanStr(input?.title, 400).toLowerCase();
    const existingIdx = ws.sources.findIndex(s =>
      (urlKey && s.url.toLowerCase() === urlKey)
      || (titleKey && s.title.toLowerCase() === titleKey)
    );
    const existingId = existingIdx >= 0 ? ws.sources[existingIdx].sourceId : null;
    const normalized = normalizeResearchSource(input, existingId);
    if (existingIdx >= 0) {
      ws.sources[existingIdx] = normalized;
    } else {
      ws.sources.push(normalized);
    }
    ws.updatedAt = Date.now();
    return normalized;
  }

  compareSources(tabId, opts = {}) {
    const ws = this._ensure(tabId);
    const requestedIds = Array.isArray(opts.sourceIds) && opts.sourceIds.length
      ? new Set(opts.sourceIds.map(String))
      : null;
    const sources = requestedIds
      ? ws.sources.filter(s => requestedIds.has(s.sourceId))
      : ws.sources;

    const matrix = sources.map(s => ({
      sourceId: s.sourceId,
      title: s.title,
      url: s.url,
      year: s.year || 'N/A',
      accessStatus: s.accessStatus,
      methodology: s.methodology || 'Not reported in extracted source',
      dataset: s.dataset || 'Not reported in extracted source',
      modelArchitecture: s.modelArchitecture || 'Not reported in extracted source',
      evaluationMetrics: s.evaluationMetrics || 'Not reported in extracted source',
      results: s.results || 'Not reported in extracted source',
      limitations: s.limitations || 'Not reported in extracted source',
    }));

    const gaps = cleanList(opts.researchGaps, 20, 400);
    const conflictingResults = cleanList(opts.conflictingResults, 20, 400);
    const improvements = cleanList(opts.potentialImprovements, 20, 400);

    // Deterministic missing-evidence gaps from extracted records
    const missingDatasetCount = sources.filter(s => !s.dataset).length;
    const missingMetricsCount = sources.filter(s => !s.evaluationMetrics).length;
    const partialAccessCount = sources.filter(s => s.accessStatus !== 'full_text').length;
    if (missingDatasetCount > 0) {
      gaps.push(`${missingDatasetCount} of ${sources.length} source(s) lacked full dataset specification in accessible text.`);
    }
    if (missingMetricsCount > 0) {
      gaps.push(`${missingMetricsCount} of ${sources.length} source(s) lacked explicit evaluation metrics in accessible text.`);
    }
    if (partialAccessCount > 0) {
      gaps.push(`${partialAccessCount} source(s) had partial/abstract-only access; full-text verification recommended.`);
    }

    ws.comparison = {
      generatedAt: Date.now(),
      sourceCount: sources.length,
      matrix,
      conflictingResults,
      researchGaps: [...new Set(gaps)],
      potentialImprovements: improvements,
    };
    ws.updatedAt = Date.now();
    return ws.comparison;
  }

  getWorkspace(tabId) {
    return this._ensure(tabId);
  }

  clearWorkspace(tabId) {
    this._workspaces.delete(tabId);
  }
}
