/**
 * ATRIA APPLICATION ENGINE: OPPORTUNITY DISCOVERY ENGINE
 * Connectors and search facilities for Jobs, Internships, Fellowships, Scholarships, and Admissions.
 */

import { APPLICATION_CATEGORIES } from './types.js';

const DISCOVERED_OPPORTUNITIES_KEY = 'atria_discovered_opportunities';

export class OpportunityDiscoveryEngine {
  constructor(storage = globalThis.chrome?.storage?.local) {
    this.storage = storage;
    this.memoryStore = new Map();
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;

    if (this.storage?.get) {
      try {
        const result = await this.storage.get(DISCOVERED_OPPORTUNITIES_KEY);
        const saved = result?.[DISCOVERED_OPPORTUNITIES_KEY];
        if (Array.isArray(saved)) {
          for (const item of saved) {
            this.memoryStore.set(item.id, item);
          }
        }
      } catch (err) {
        console.warn('[OpportunityDiscovery] Failed to load from storage:', err);
      }
    }

    if (this.memoryStore.size === 0) {
      const seeds = this._getSeedOpportunities();
      for (const s of seeds) {
        this.memoryStore.set(s.id, s);
      }
      await this._persist();
    }

    this.initialized = true;
  }

  async getOpportunities(criteria = {}) {
    await this.initialize();
    const { category, query, limit = 50 } = criteria;
    let list = Array.from(this.memoryStore.values());

    if (category) {
      list = list.filter(o => o.category === category);
    }

    if (query) {
      const q = query.toLowerCase();
      list = list.filter(o =>
        (o.title || '').toLowerCase().includes(q) ||
        (o.company || o.institution || o.organization || '').toLowerCase().includes(q) ||
        (o.description || '').toLowerCase().includes(q)
      );
    }

    return list.slice(0, limit);
  }

  async getOpportunityById(id) {
    await this.initialize();
    return this.memoryStore.get(id) || null;
  }

  async saveOpportunity(opp) {
    await this.initialize();
    const id = opp.id || `opp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = { ...opp, id, updatedAt: new Date().toISOString() };
    this.memoryStore.set(id, record);
    await this._persist();
    return record;
  }

  async _persist() {
    if (this.storage?.set) {
      try {
        const list = Array.from(this.memoryStore.values());
        await this.storage.set({ [DISCOVERED_OPPORTUNITIES_KEY]: list });
      } catch (err) {
        console.warn('[OpportunityDiscovery] Failed to persist:', err);
      }
    }
  }

  _getSeedOpportunities() {
    return [
      {
        id: 'opp_anthropic_ai_eng',
        title: 'Senior AI Systems Engineer',
        company: 'Anthropic',
        organization: 'Anthropic',
        institution: 'Anthropic',
        category: APPLICATION_CATEGORIES.JOB,
        location: 'San Francisco, CA, USA',
        isRemote: true,
        matchScore: 92,
        portalUrl: 'https://jobs.lever.co/anthropic/ai-engineer',
        url: 'https://jobs.lever.co/anthropic/ai-engineer',
        description: 'Architect low-latency agent evaluation harnesses, distributed inference systems, and reliable browser automation workflows.',
        requirements: {
          minimumDegree: 'Bachelor',
          requiredGpa: 3.5,
          skills: ['Python', 'Distributed Systems', 'PyTorch', 'Agent Systems', 'TypeScript']
        },
        skillsRequired: ['Python', 'Distributed Systems', 'PyTorch', 'Agent Systems', 'TypeScript']
      },
      {
        id: 'opp_stanford_fellowship',
        title: 'Stanford Graduate AI Research Fellowship',
        company: 'Stanford University',
        organization: 'Stanford University',
        institution: 'Stanford University',
        category: APPLICATION_CATEGORIES.FELLOWSHIP,
        location: 'Stanford, CA, USA',
        isRemote: false,
        matchScore: 88,
        portalUrl: 'https://sail.stanford.edu/fellowships',
        url: 'https://sail.stanford.edu/fellowships',
        description: 'Conduct fundamental research in autonomous multi-agent cooperation, reinforcement learning from human feedback, and neural architecture search.',
        requirements: {
          minimumDegree: 'Bachelor',
          requiredGpa: 3.7,
          skills: ['Machine Learning', 'PyTorch', 'Research Methodology', 'Linear Algebra']
        },
        skillsRequired: ['Machine Learning', 'PyTorch', 'Research Methodology', 'Linear Algebra']
      },
      {
        id: 'opp_stripe_architect',
        title: 'Full Stack Systems Architect',
        company: 'Stripe',
        organization: 'Stripe',
        institution: 'Stripe',
        category: APPLICATION_CATEGORIES.JOB,
        location: 'San Francisco, CA / Remote',
        isRemote: true,
        matchScore: 85,
        portalUrl: 'https://stripe.com/jobs/systems-architect',
        url: 'https://stripe.com/jobs/systems-architect',
        description: 'Build mission-critical developer infrastructure, high-throughput payment pipelines, and delightful financial tools.',
        requirements: {
          minimumDegree: 'Bachelor',
          requiredGpa: 3.0,
          skills: ['TypeScript', 'Node.js', 'Distributed Systems', 'Security', 'SQL']
        },
        skillsRequired: ['TypeScript', 'Node.js', 'Distributed Systems', 'Security', 'SQL']
      }
    ];
  }
}
