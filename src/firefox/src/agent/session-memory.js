import { looksLikeSensitiveMemoryText } from './user-memory.js';

export const SESSION_MEMORY_CATEGORIES = Object.freeze(['goal', 'fact', 'source', 'summary']);
const MAX_FACTS_PER_SESSION = 60;
const MAX_SOURCES_PER_SESSION = 40;

function cleanText(value, maxLen = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export class SessionMemoryStore {
  constructor() {
    this._sessions = new Map();
    this._counter = 0;
  }

  _ensure(tabId) {
    const id = Number(tabId);
    let session = this._sessions.get(id);
    if (!session) {
      session = {
        tabId: id,
        enabled: true,
        summary: '',
        facts: [],
        visitedSources: [],
        updatedAt: Date.now(),
      };
      this._sessions.set(id, session);
    }
    return session;
  }

  isEnabled(tabId) {
    const session = this._sessions.get(Number(tabId));
    return session ? session.enabled !== false : true;
  }

  setEnabled(tabId, enabled) {
    const session = this._ensure(tabId);
    session.enabled = enabled !== false;
    session.updatedAt = Date.now();
    return { ok: true, enabled: session.enabled };
  }

  recordFact(tabId, input = {}) {
    const session = this._ensure(tabId);
    if (!session.enabled) return { ok: false, skipped: 'disabled' };
    const value = cleanText(input.value, 600);
    const key = cleanText(input.key, 120);
    if (!value) return { ok: false, error: 'Fact value is required.' };
    if (looksLikeSensitiveMemoryText(value) || (key && looksLikeSensitiveMemoryText(key))) {
      return { ok: false, rejected: 'sensitive', error: 'Sensitive values cannot be stored in session memory.' };
    }
    const category = SESSION_MEMORY_CATEGORIES.includes(input.category) ? input.category : 'fact';
    const sourceUrl = cleanText(input.sourceUrl, 1000);
    const normValue = value.toLowerCase();
    const existing = session.facts.find(
      (f) => f.category === category && ((key && f.key === key) || f.value.toLowerCase() === normValue)
    );
    if (existing) {
      existing.value = value;
      if (sourceUrl) existing.sourceUrl = sourceUrl;
      existing.updatedAt = Date.now();
      session.updatedAt = Date.now();
      return { ok: true, fact: existing };
    }
    const fact = {
      factId: `sf_${++this._counter}`,
      category,
      key,
      value,
      sourceUrl,
      updatedAt: Date.now(),
    };
    session.facts.push(fact);
    if (session.facts.length > MAX_FACTS_PER_SESSION) {
      session.facts.splice(0, session.facts.length - MAX_FACTS_PER_SESSION);
    }
    session.updatedAt = Date.now();
    return { ok: true, fact };
  }

  recordVisitedSource(tabId, input = {}) {
    const session = this._ensure(tabId);
    if (!session.enabled) return { ok: false, skipped: 'disabled' };
    const url = cleanText(input.url, 1500);
    if (!url) return { ok: false, error: 'Source URL is required.' };
    const title = cleanText(input.title, 300);
    const summary = cleanText(input.summary, 500);
    const safeSummary = looksLikeSensitiveMemoryText(summary) ? '' : summary;
    const existing = session.visitedSources.find((s) => s.url === url);
    if (existing) {
      if (title) existing.title = title;
      if (safeSummary) existing.summary = safeSummary;
      existing.visitedAt = Date.now();
    } else {
      session.visitedSources.push({ url, title, summary: safeSummary, visitedAt: Date.now() });
      if (session.visitedSources.length > MAX_SOURCES_PER_SESSION) {
        session.visitedSources.splice(0, session.visitedSources.length - MAX_SOURCES_PER_SESSION);
      }
    }
    session.updatedAt = Date.now();
    return { ok: true };
  }

  recordTaskSummary(tabId, summary) {
    const session = this._ensure(tabId);
    if (!session.enabled) return { ok: false, skipped: 'disabled' };
    const clean = cleanText(summary, 1000);
    if (!clean || looksLikeSensitiveMemoryText(clean)) {
      return { ok: false, rejected: 'sensitive' };
    }
    session.summary = clean;
    session.updatedAt = Date.now();
    return { ok: true, summary: clean };
  }

  updateFact(tabId, factId, patch = {}) {
    const session = this._ensure(tabId);
    const fact = session.facts.find((f) => f.factId === String(factId));
    if (!fact) return { ok: false, error: 'Fact not found.' };
    if (patch.value != null) {
      const next = cleanText(patch.value, 600);
      if (!next || looksLikeSensitiveMemoryText(next)) {
        return { ok: false, rejected: 'sensitive' };
      }
      fact.value = next;
    }
    if (patch.key != null) {
      const nextKey = cleanText(patch.key, 120);
      if (looksLikeSensitiveMemoryText(nextKey)) return { ok: false, rejected: 'sensitive' };
      fact.key = nextKey;
    }
    fact.updatedAt = Date.now();
    session.updatedAt = Date.now();
    return { ok: true, fact };
  }

  deleteFact(tabId, factId) {
    const session = this._sessions.get(Number(tabId));
    if (!session) return { ok: true, removed: false };
    const before = session.facts.length;
    session.facts = session.facts.filter((f) => f.factId !== String(factId));
    session.updatedAt = Date.now();
    return { ok: true, removed: session.facts.length < before };
  }

  clearSession(tabId) {
    this._sessions.delete(Number(tabId));
    return { ok: true };
  }

  getSessionSnapshot(tabId) {
    const id = Number(tabId);
    const session = this._sessions.get(id);
    if (!session) {
      return { tabId: id, enabled: true, summary: '', facts: [], visitedSources: [], updatedAt: null };
    }
    return {
      tabId: session.tabId,
      enabled: session.enabled,
      summary: session.summary,
      facts: session.facts.map((f) => ({ ...f })),
      visitedSources: session.visitedSources.map((s) => ({ ...s })),
      updatedAt: session.updatedAt,
    };
  }

  formatForPrompt(tabId, maxChars = 1500) {
    const session = this._sessions.get(Number(tabId));
    if (!session || !session.enabled) return '';
    if (!session.summary && !session.facts.length && !session.visitedSources.length) return '';
    const lines = ['SESSION TASK MEMORY (Temporary, cleared on task reset — distinct from Persistent User Memory):'];
    if (session.summary) lines.push(`- Working Summary: ${session.summary}`);
    for (const f of session.facts) {
      const prefix = f.key ? `${f.key}: ` : '';
      lines.push(`- [${f.category}] ${prefix}${f.value}${f.sourceUrl ? ` (${f.sourceUrl})` : ''}`);
    }
    if (session.visitedSources.length) {
      lines.push(`- Visited Task Sources (${session.visitedSources.length}): ${session.visitedSources.slice(-5).map((s) => s.url).join(', ')}`);
    }
    return lines.join('\n').slice(0, maxChars);
  }
}
