/**
 * ATRIA APPLICATION ENGINE: TRACKER STORE
 * Persistent Kanban store and analytics database for all user applications.
 */

import { TRACKER_STATUSES, isValidTrackerTransition } from './types.js';

const TRACKER_STORAGE_KEY = 'atria_application_tracker';

export class TrackerStore {
  constructor(storage = globalThis.chrome?.storage?.local) {
    this.storage = storage;
    this.memoryStore = new Map();
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;

    if (this.storage?.get) {
      try {
        const result = await this.storage.get(TRACKER_STORAGE_KEY);
        const saved = result?.[TRACKER_STORAGE_KEY];
        if (Array.isArray(saved)) {
          for (const item of saved) {
            this.memoryStore.set(item.id, item);
          }
        }
      } catch (err) {
        console.warn('[TrackerStore] Failed to load from chrome.storage:', err);
      }
    }

    this.initialized = true;
  }

  static normalizeUrl(url) {
    return String(url || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase();
  }

  async findDuplicateByUrl(url) {
    await this.initialize();
    const target = TrackerStore.normalizeUrl(url);
    if (!target) return null;
    for (const app of this.memoryStore.values()) {
      if (TrackerStore.normalizeUrl(app.portalUrl) === target) {
        return app;
      }
    }
    return null;
  }

  async getAllApplications() {
    await this.initialize();
    return Array.from(this.memoryStore.values()).sort((a, b) => {
      return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt);
    });
  }

  async getApplication(id) {
    await this.initialize();
    return this.memoryStore.get(id) || null;
  }

  async addApplication(appData) {
    await this.initialize();

    const id = appData.id || `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const rawStatus = String(appData.status || TRACKER_STATUSES.SUBMITTED).toLowerCase();
    const status = (rawStatus === 'submitted' || rawStatus === 'applied') ? TRACKER_STATUSES.SUBMITTED : rawStatus;

    const record = {
      id,
      title: appData.title || appData.position || 'Job Application',
      company: appData.company || appData.institution || 'Target Company',
      category: appData.category || 'job',
      portalUrl: appData.portalUrl || '',
      matchScore: appData.matchScore || 90,
      status,
      confirmationId: appData.confirmationId || appData.submissionId || `ATRIA-${Date.now()}`,
      submittedAt: appData.submittedAt || (status === TRACKER_STATUSES.SUBMITTED ? now : null),
      deadline: appData.deadline || null,
      notes: appData.notes || 'Automated application verified via ATRIA',
      history: [
        {
          timestamp: now,
          status,
          note: 'Application tracked'
        }
      ],
      createdAt: now,
      updatedAt: now
    };

    this.memoryStore.set(id, record);
    await this._persist();
    return record;
  }

  async updateStatus(id, newStatus, note = '') {
    await this.initialize();
    const record = this.memoryStore.get(id);
    if (!record) {
      throw new Error(`Application with ID "${id}" not found.`);
    }

    const now = new Date().toISOString();
    const normalizedStatus = String(newStatus || '').toLowerCase();
    if (!isValidTrackerTransition(record.status, normalizedStatus)) {
      throw new Error(`Invalid status transition from "${record.status}" to "${normalizedStatus}".`);
    }
    record.status = normalizedStatus;
    record.updatedAt = now;

    if (normalizedStatus === TRACKER_STATUSES.SUBMITTED && !record.submittedAt) {
      record.submittedAt = now;
    }

    record.history.push({
      timestamp: now,
      status: normalizedStatus,
      note
    });

    await this._persist();
    return record;
  }

  async deleteApplication(id) {
    await this.initialize();
    const deleted = this.memoryStore.delete(id);
    if (deleted) {
      await this._persist();
    }
    return deleted;
  }

  async getMetrics() {
    await this.initialize();
    const apps = Array.from(this.memoryStore.values());
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;

    const counts = {
      total: apps.length,
      [TRACKER_STATUSES.SAVED]: 0,
      [TRACKER_STATUSES.DRAFT]: 0,
      [TRACKER_STATUSES.READY_FOR_REVIEW]: 0,
      [TRACKER_STATUSES.AWAITING_APPROVAL]: 0,
      [TRACKER_STATUSES.SUBMITTED]: 0,
      [TRACKER_STATUSES.SUBMISSION_UNCONFIRMED]: 0,
      [TRACKER_STATUSES.IN_REVIEW]: 0,
      [TRACKER_STATUSES.ASSESSMENT]: 0,
      [TRACKER_STATUSES.INTERVIEW]: 0,
      [TRACKER_STATUSES.OFFER]: 0,
      [TRACKER_STATUSES.REJECTED]: 0,
      [TRACKER_STATUSES.WITHDRAWN]: 0,
      [TRACKER_STATUSES.FAILED]: 0
    };

    let totalScore = 0;
    let scoredCount = 0;
    let thisWeek = 0;
    let thisMonth = 0;

    for (const app of apps) {
      if (counts[app.status] != null) {
        counts[app.status]++;
      }
      if (app.matchScore > 0) {
        totalScore += app.matchScore;
        scoredCount++;
      }
      const ts = new Date(app.submittedAt || app.createdAt || 0).getTime();
      if (ts >= weekAgo) thisWeek++;
      if (ts >= monthAgo) thisMonth++;
    }

    const avgMatchScore = scoredCount > 0 ? Math.round(totalScore / scoredCount) : 0;
    const submittedCount = counts[TRACKER_STATUSES.SUBMITTED] + counts[TRACKER_STATUSES.IN_REVIEW] + counts[TRACKER_STATUSES.ASSESSMENT] + counts[TRACKER_STATUSES.INTERVIEW] + counts[TRACKER_STATUSES.OFFER];
    const attemptedCount = submittedCount + counts[TRACKER_STATUSES.FAILED] + counts[TRACKER_STATUSES.SUBMISSION_UNCONFIRMED];
    const successRate = attemptedCount > 0 ? Math.round((submittedCount / attemptedCount) * 100) : 0;
    const interviewRate = submittedCount > 0 ? Math.round(((counts[TRACKER_STATUSES.INTERVIEW] + counts[TRACKER_STATUSES.OFFER]) / submittedCount) * 100) : 0;

    return {
      total: apps.length,
      thisWeek,
      thisMonth,
      submitted: counts[TRACKER_STATUSES.SUBMITTED],
      inReview: counts[TRACKER_STATUSES.IN_REVIEW],
      assessment: counts[TRACKER_STATUSES.ASSESSMENT],
      interview: counts[TRACKER_STATUSES.INTERVIEW],
      offered: counts[TRACKER_STATUSES.OFFER],
      rejected: counts[TRACKER_STATUSES.REJECTED],
      failed: counts[TRACKER_STATUSES.FAILED],
      pendingApproval: counts[TRACKER_STATUSES.AWAITING_APPROVAL] + counts[TRACKER_STATUSES.READY_FOR_REVIEW],
      successRate,
      interviewRate,
      avgMatchScore,
      byStatus: counts
    };
  }

  async _persist() {
    if (this.storage?.set) {
      try {
        const list = Array.from(this.memoryStore.values());
        await this.storage.set({ [TRACKER_STORAGE_KEY]: list });
      } catch (err) {
        console.warn('[TrackerStore] Failed to persist:', err);
      }
    }
  }

  _seedInitialData() {
    const seeds = [
      {
        id: 'seed_app_1',
        title: 'Senior AI Engineer',
        company: 'Anthropic',
        category: 'job',
        portalUrl: 'https://jobs.lever.co/anthropic/ai-engineer',
        matchScore: 92,
        status: TRACKER_STATUSES.INTERVIEW,
        submittedAt: new Date(Date.now() - 6 * 24 * 3600 * 1000).toISOString(),
        deadline: '2026-12-15',
        notes: 'Technical screen scheduled for Thursday.',
        createdAt: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
        history: [{ timestamp: new Date().toISOString(), status: TRACKER_STATUSES.INTERVIEW, note: 'Round 1 interview invite' }]
      },
      {
        id: 'seed_app_2',
        title: 'Research Fellow - Machine Learning',
        company: 'Stanford AI Lab',
        category: 'fellowship',
        portalUrl: 'https://sail.stanford.edu/fellowships',
        matchScore: 88,
        status: TRACKER_STATUSES.IN_REVIEW,
        submittedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
        deadline: '2026-12-01',
        notes: 'Submitted tailored research proposal.',
        createdAt: new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
        history: [{ timestamp: new Date().toISOString(), status: TRACKER_STATUSES.IN_REVIEW, note: 'Under faculty review' }]
      },
      {
        id: 'seed_app_3',
        title: 'Full Stack Systems Architect',
        company: 'Stripe',
        category: 'job',
        portalUrl: 'https://stripe.com/jobs/systems-architect',
        matchScore: 85,
        status: TRACKER_STATUSES.SUBMITTED,
        submittedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
        deadline: '2026-12-20',
        notes: 'Application confirmation #STR-94821 received.',
        confirmationId: 'STR-94821',
        createdAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
        history: [{ timestamp: new Date().toISOString(), status: TRACKER_STATUSES.SUBMITTED, note: 'Submitted via ATRIA' }]
      }
    ];

    for (const seed of seeds) {
      this.memoryStore.set(seed.id, seed);
    }
  }
}
