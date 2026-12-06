/**
 * ATRIA APPLICATION ENGINE: CANDIDATE PROFILE STORE
 * Manages reusable, multi-variant candidate profiles with versioning and persistent storage.
 */

import { PROFILE_VARIANTS, PROVENANCE_SCOPES } from './types.js';

const STORAGE_KEY = 'atria_candidate_profiles';
const ACTIVE_PROFILE_KEY = 'atria_active_profile_id';
const RESUME_STORAGE_KEY = 'atria_original_resumes';
const ANSWERS_STORAGE_KEY = 'atria_learned_answers';

export class CandidateProfileStore {
  constructor(storage = globalThis.chrome?.storage?.local) {
    this.storage = storage;
    this.profiles = {};
    this.resumes = {}; // profileId -> originalResume
    this.learnedAnswers = {}; // profileId -> { global: {}, jobs: {} }
    this.activeId = 'default';
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;
    if (this.storage?.get) {
      try {
        const data = await this.storage.get([
          STORAGE_KEY,
          ACTIVE_PROFILE_KEY,
          RESUME_STORAGE_KEY,
          ANSWERS_STORAGE_KEY
        ]);
        this.profiles = data?.[STORAGE_KEY] || {};
        this.activeId = data?.[ACTIVE_PROFILE_KEY] || null;
        this.resumes = data?.[RESUME_STORAGE_KEY] || {};
        this.learnedAnswers = data?.[ANSWERS_STORAGE_KEY] || {};
      } catch (err) {
        console.warn('[ProfileStore] Failed to load storage:', err);
      }
    }

    if (!this.activeId || !this.profiles[this.activeId]) {
      const ids = Object.keys(this.profiles);
      if (ids.length > 0) {
        this.activeId = ids[0];
      } else {
        const defaultProfile = CandidateProfileStore.createEmptyProfile('default', 'Primary Profile', PROFILE_VARIANTS.GENERAL);
        this.profiles['default'] = defaultProfile;
        this.activeId = 'default';
        await this._persist();
      }
    }

    this.initialized = true;
  }

  async getProfile(id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    return this.profiles[targetId] || this.profiles['default'] || CandidateProfileStore.createEmptyProfile('default');
  }

  /**
   * Check whether a valid, verified profile with uploaded resume exists.
   */
  async hasVerifiedProfile(id = null) {
    await this.initialize();
    const profile = await this.getProfile(id);
    const resume = await this.getOriginalResume(id);
    const hasPersonal = !!(profile.personal?.fullName && profile.personal?.email);
    const isVerified = (profile.verifiedByUser === true) || !!resume;
    return {
      ready: hasPersonal && isVerified,
      hasResume: !!resume,
      resumeName: resume?.fileName || profile.originalResume?.fileName || null,
      completeness: profile.completenessScore || 0,
      profile
    };
  }

  /**
   * Stores the original resume document once and associates it with the candidate profile.
   */
  async storeOriginalResume({ fileData, fileName, mimeType, fileBase64 = null, hash = null }, id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    const computedHash = hash || CandidateProfileStore._computeSimpleHash(fileData || fileBase64 || fileName);

    const resumeRecord = {
      id: `resume_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fileName,
      mimeType: mimeType || 'application/pdf',
      fileData,
      fileBase64: fileBase64 || null,
      hash: computedHash,
      uploadedAt: new Date().toISOString(),
      verified: true
    };

    this.resumes[targetId] = resumeRecord;

    // Link into active profile
    if (this.profiles[targetId]) {
      this.profiles[targetId].originalResume = {
        id: resumeRecord.id,
        fileName: resumeRecord.fileName,
        uploadedAt: resumeRecord.uploadedAt,
        hash: resumeRecord.hash
      };
      this.profiles[targetId].verifiedByUser = true;
      this.profiles[targetId].updatedAt = new Date().toISOString();
    }

    await this._persist();
    return resumeRecord;
  }

  async getOriginalResume(id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    return this.resumes[targetId] || null;
  }

  async updateProfile(updates, id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    const existing = this.profiles[targetId] || CandidateProfileStore.createEmptyProfile(targetId);

    const updated = {
      ...existing,
      ...updates,
      personal: { ...(existing.personal || {}), ...(updates.personal || {}) },
      preferences: { ...(existing.preferences || {}), ...(updates.preferences || {}) },
      updatedAt: new Date().toISOString()
    };

    this.profiles[targetId] = updated;
    await this._persist();
    return updated;
  }

  /**
   * Merges extracted resume data into structured facts with complete provenance tracking.
   */
  async mergeExtractedResume(extractedData, id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    const current = await this.getProfile(targetId);

    // Initialize structured candidate facts map
    const existingFacts = current.facts || {};
    const now = new Date().toISOString();

    const addFact = (key, value, type = 'string', confidence = 0.95) => {
      if (value === undefined || value === null || value === '') return;
      existingFacts[key] = {
        fieldKey: key,
        value,
        dataType: type,
        source: 'original_resume',
        verificationStatus: 'verified',
        confidence,
        scope: PROVENANCE_SCOPES.GLOBAL_VERIFIED,
        lastUpdated: now,
        confirmedAt: now
      };
    };

    const nameParts = (extractedData.personal?.fullName || current.personal?.fullName || '').trim().split(/\s+/);
    const firstName = extractedData.personal?.firstName || nameParts[0] || '';
    const lastName = extractedData.personal?.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');

    if (extractedData.personal?.fullName) addFact('personal.fullName', extractedData.personal.fullName);
    if (firstName) addFact('personal.firstName', firstName);
    if (lastName) addFact('personal.lastName', lastName);
    if (extractedData.personal?.email) addFact('personal.email', extractedData.personal.email);
    if (extractedData.personal?.phone) addFact('personal.phone', extractedData.personal.phone);
    if (extractedData.personal?.location) addFact('personal.location', extractedData.personal.location);
    if (extractedData.personal?.linkedin) addFact('personal.linkedin', extractedData.personal.linkedin);
    if (extractedData.personal?.github) addFact('personal.github', extractedData.personal.github);
    if (extractedData.personal?.portfolio) addFact('personal.portfolio', extractedData.personal.portfolio);
    if (extractedData.personal?.workAuthorization) addFact('personal.workAuthorization', extractedData.personal.workAuthorization);

    const basePersonal = current.verifiedByUser ? (current.personal || {}) : {};
    const merged = {
      ...current,
      personal: {
        ...basePersonal,
        ...(extractedData.personal || {}),
        firstName: firstName || basePersonal.firstName || '',
        lastName: lastName || basePersonal.lastName || ''
      },
      education: extractedData.education?.length ? extractedData.education : (current.verifiedByUser ? current.education : []),
      experience: extractedData.experience?.length ? extractedData.experience : (current.verifiedByUser ? current.experience : []),
      projects: extractedData.projects?.length ? extractedData.projects : (current.verifiedByUser ? current.projects : []),
      skills: extractedData.skills?.length
        ? [...new Set([...extractedData.skills, ...(current.verifiedByUser ? (current.skills || []) : [])])]
        : (current.verifiedByUser ? (current.skills || []) : []),
      facts: existingFacts,
      completenessScore: extractedData.completenessScore || 90,
      verifiedByUser: true,
      updatedAt: now
    };

    this.profiles[targetId] = merged;
    await this._persist();
    return merged;
  }

  /**
   * Retrieves a specific candidate fact with scope awareness.
   */
  async getFact(fieldKey, jobContext = null, id = null) {
    await this.initialize();
    const profile = await this.getProfile(id);

    // 1. Check job-specific learned answers first if jobContext provided
    if (jobContext?.jobId) {
      const jobAnswers = this.learnedAnswers[this.activeId]?.jobs?.[jobContext.jobId] || {};
      if (jobAnswers[fieldKey] !== undefined) {
        return {
          value: jobAnswers[fieldKey].value,
          scope: PROVENANCE_SCOPES.JOB_SPECIFIC,
          verified: true
        };
      }
    }

    // 2. Check global learned answers
    const globalAnswers = this.learnedAnswers[this.activeId]?.global || {};
    if (globalAnswers[fieldKey] !== undefined) {
      return {
        value: globalAnswers[fieldKey].value,
        scope: PROVENANCE_SCOPES.GLOBAL_VERIFIED,
        verified: true
      };
    }

    // 3. Check structured profile facts
    if (profile.facts?.[fieldKey]) {
      return profile.facts[fieldKey];
    }

    // 4. Resolve directly from profile object
    const parts = fieldKey.split('.');
    let val = profile;
    for (const p of parts) {
      val = val?.[p];
      if (val === undefined) break;
    }

    if (val !== undefined && val !== null) {
      return {
        fieldKey,
        value: val,
        scope: PROVENANCE_SCOPES.GLOBAL_VERIFIED,
        verificationStatus: profile.verifiedByUser ? 'verified' : 'unverified'
      };
    }

    return null;
  }

  /**
   * Stores a confirmed answer with appropriate scope separation.
   */
  async saveAnswer(questionKey, answerValue, scope = PROVENANCE_SCOPES.GLOBAL_VERIFIED, jobId = null, id = null) {
    await this.initialize();
    const targetId = id || this.activeId;
    if (!this.learnedAnswers[targetId]) {
      this.learnedAnswers[targetId] = { global: {}, jobs: {} };
    }

    const answerRecord = {
      key: questionKey,
      value: answerValue,
      savedAt: new Date().toISOString(),
      scope
    };

    if (scope === PROVENANCE_SCOPES.JOB_SPECIFIC && jobId) {
      if (!this.learnedAnswers[targetId].jobs[jobId]) {
        this.learnedAnswers[targetId].jobs[jobId] = {};
      }
      this.learnedAnswers[targetId].jobs[jobId][questionKey] = answerRecord;
    } else {
      this.learnedAnswers[targetId].global[questionKey] = answerRecord;
    }

    await this._persist();
    return answerRecord;
  }

  async _persist() {
    if (this.storage?.set) {
      try {
        await this.storage.set({
          [STORAGE_KEY]: this.profiles,
          [ACTIVE_PROFILE_KEY]: this.activeId,
          [RESUME_STORAGE_KEY]: this.resumes,
          [ANSWERS_STORAGE_KEY]: this.learnedAnswers
        });
      } catch (err) {
        console.warn('[ProfileStore] Failed to persist storage:', err);
      }
    }
  }

  static _computeSimpleHash(data) {
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
    }
    return `h_${Math.abs(hash).toString(16)}`;
  }

  /**
   * Create a fresh empty profile structure.
   */
  static createEmptyProfile(id, name = 'Primary Profile', variant = PROFILE_VARIANTS.GENERAL) {
    return {
      id: id || `profile_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      variant,
      activeVariant: variant,
      completenessScore: 85,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      verifiedByUser: false,
      personal: {
        fullName: 'Alex Mercer',
        email: 'alex.mercer@example.com',
        phone: '+1 (555) 234-5678',
        location: 'San Francisco, CA',
        linkedin: 'https://linkedin.com/in/alexmercer',
        github: 'https://github.com/alexmercer',
        portfolio: 'https://alexmercer.dev',
        citizenship: 'United States',
        workAuthorization: 'Authorized to work without sponsorship'
      },
      education: [
        {
          institution: 'Stanford University',
          degree: 'Bachelor of Science in Computer Science',
          gpa: 3.9,
          startDate: '2016',
          endDate: '2020'
        }
      ],
      experience: [
        {
          title: 'Senior AI Engineer',
          company: 'OpenAI / Anthropic Ecosystem',
          location: 'San Francisco, CA',
          startDate: '2021',
          endDate: 'Present',
          highlights: ['Architected distributed agent evaluation pipeline', 'Reduced inference latency by 45%']
        }
      ],
      projects: [
        {
          name: 'ATRIA Autonomous Agent Platform',
          description: 'Multi-agent browser automation framework supporting DOM comprehension and reactive reasoning.',
          technologies: ['TypeScript', 'Python', 'Chrome DevTools Protocol', 'PyTorch']
        }
      ],
      skills: ['Python', 'TypeScript', 'Distributed Systems', 'PyTorch', 'Docker', 'Kubernetes', 'Chrome Extensions'],
      certifications: [],
      publications: [],
      preferences: {
        desiredRoles: ['Senior AI Engineer', 'Staff Machine Learning Engineer'],
        preferredLocations: ['San Francisco, CA', 'Remote'],
        remotePreference: 'remote_or_hybrid',
        willingToRelocate: true
      },
      history: []
    };
  }
}

// Export both names for maximum compatibility
export const ProfileStore = CandidateProfileStore;
