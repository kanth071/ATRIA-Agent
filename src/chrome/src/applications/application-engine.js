/**
 * ATRIA APPLICATION ENGINE: UNIFIED FACADE
 * Serves as the central integration entry point orchestrating all application
 * subsystems and bridging to ATRIA's background task engine.
 */

import { ResumeParser } from './resume-parser.js';
import { ProfileStore } from './profile-store.js';
import { OpportunityDiscoveryEngine } from './opportunity-discovery.js';
import { MatchingEngine } from './matching-engine.js';
import { TailoringEngine } from './tailoring-engine.js';
import { DocumentGenerator } from './document-generator.js';
import { FormIntelligence } from './form-intelligence.js';
import { AutofillService } from './autofill-service.js';
import { TaskEngineBridge } from './task-engine-bridge.js';
import { ApprovalGuard } from './approval-guard.js';
import { SubmissionVerifier } from './submission-verifier.js';
import { TrackerStore } from './tracker-store.js';
import { InterviewPrepAssistant } from './interview-prep.js';
import { FollowUpAssistant } from './followup-assistant.js';
import { WorkflowManager } from './workflow-manager.js';
import { NotificationsStore } from './notifications-store.js';
import { PortalAdapterRegistry } from './portal-adapters.js';

export class ApplicationEngine {
  constructor(options = {}) {
    this.resumeParser = new ResumeParser();
    this.profileStore = new ProfileStore();
    this.opportunityDiscovery = new OpportunityDiscoveryEngine();
    this.matchingEngine = new MatchingEngine();
    this.tailoringEngine = new TailoringEngine();
    this.documentGenerator = new DocumentGenerator();
    this.formIntelligence = new FormIntelligence();
    this.autofillService = new AutofillService();
    this.taskEngineBridge = new TaskEngineBridge({ runtime: options.runtime || globalThis.chrome?.runtime });
    this.approvalGuard = new ApprovalGuard();
    this.submissionVerifier = new SubmissionVerifier();
    this.trackerStore = new TrackerStore(options.storage || globalThis.chrome?.storage?.local);
    this.notificationsStore = new NotificationsStore(options.storage || globalThis.chrome?.storage?.local);
    this.interviewPrep = new InterviewPrepAssistant();
    this.followupAssistant = new FollowUpAssistant();

    this.workflowManager = new WorkflowManager({
      bridge: this.taskEngineBridge,
      approvalGuard: this.approvalGuard,
      submissionVerifier: this.submissionVerifier,
      trackerStore: this.trackerStore,
      autofillService: this.autofillService,
      formIntelligence: this.formIntelligence,
      matchingEngine: this.matchingEngine,
      profileStore: this.profileStore
    });

    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;
    await Promise.all([
      this.profileStore.initialize(),
      this.opportunityDiscovery.initialize(),
      this.trackerStore.initialize()
    ]);
    this.initialized = true;
    return { ok: true };
  }

  /**
   * Retrieves high-level dashboard metrics and recent activity for the UI.
   */
  async getDashboardSummary() {
    await this.initialize();
    const [profile, opportunities, trackerMetrics, allApplications] = await Promise.all([
      this.profileStore.getProfile(),
      this.opportunityDiscovery.getOpportunities(),
      this.trackerStore.getMetrics(),
      this.trackerStore.getAllApplications()
    ]);

    const strongMatches = opportunities.filter(o => (o.matchScore || 0) >= 80);

    return {
      profileComplete: profile.completenessScore || 85,
      candidateName: profile.personal?.fullName || 'Candidate',
      totalOpportunities: opportunities.length,
      strongMatchesCount: strongMatches.length,
      trackerMetrics,
      recentApplications: allApplications.slice(0, 5),
      activeWorkflowsCount: this.workflowManager.activeWorkflows.size
    };
  }

  /**
   * Handles resume upload and extraction.
   */
  async uploadResume({ fileData, fileName, mimeType, fileBase64 = null }) {
    await this.initialize();
    const extracted = await this.resumeParser.parseResume(fileData, fileName, mimeType);
    
    // Merge extracted data into ProfileStore
    const profile = await this.profileStore.mergeExtractedResume(extracted);
    if (profile?.id) {
      await this.profileStore.storeOriginalResume({ fileData, fileName, mimeType, fileBase64 }, profile.id);
    }

    return {
      ok: true,
      resumeId: extracted.id,
      fileName,
      completeness: extracted.completenessScore,
      extracted,
      profile: profile || (await this.profileStore.getProfile())
    };
  }

  async getProfile() {
    await this.initialize();
    return this.profileStore.getProfile();
  }

  async updateProfile(updates) {
    await this.initialize();
    return this.profileStore.updateProfile(updates);
  }

  async discoverOpportunities(filters = {}) {
    await this.initialize();
    return this.opportunityDiscovery.getOpportunities(filters);
  }

  async matchOpportunity(opportunityId) {
    await this.initialize();
    const [opp, profile] = await Promise.all([
      this.opportunityDiscovery.getOpportunityById(opportunityId),
      this.profileStore.getProfile()
    ]);

    if (!opp) throw new Error(`Opportunity ${opportunityId} not found`);
    return this.matchingEngine.evaluateMatch(opp, profile);
  }

  async tailorDocuments({ opportunityId, variant = 'general' }) {
    await this.initialize();
    const [opp, profile] = await Promise.all([
      this.opportunityDiscovery.getOpportunityById(opportunityId),
      this.profileStore.getProfile()
    ]);

    if (!opp) throw new Error(`Opportunity ${opportunityId} not found`);

    const tailoredProfile = this.tailoringEngine.tailorProfile(profile, opp);
    const coverLetter = this.documentGenerator.generateCoverLetter(opp, tailoredProfile);

    return {
      ok: true,
      opportunityId,
      tailoredProfile,
      coverLetter
    };
  }

  /**
   * Start an end-to-end application workflow.
   */
  async startApplicationWorkflow({ opportunityId, tabId = null }) {
    await this.initialize();
    const [opp, profile] = await Promise.all([
      this.opportunityDiscovery.getOpportunityById(opportunityId),
      this.profileStore.getProfile()
    ]);

    if (!opp) throw new Error(`Opportunity ${opportunityId} not found`);

    const tailoredProfile = this.tailoringEngine.tailorProfile(profile, opp);
    const coverLetter = this.documentGenerator.generateCoverLetter(opp, tailoredProfile);

    const workflow = this.workflowManager.createWorkflow({
      opportunity: opp,
      candidateProfile: tailoredProfile,
      tabId,
      tailoredDocs: {
        coverLetter: { name: 'Cover_Letter.txt', text: coverLetter.text },
        resume: { name: `${profile.personal.fullName || 'Candidate'}_Resume.pdf`, type: 'application/pdf' }
      }
    });

    return workflow;
  }

  /**
   * Starts the 12-stage Instant Application workflow from URL.
   */
  async startInstantApplication({ url, tabId = null, candidateProfile = null, rawFormElements = null, options = {} }) {
    await this.initialize();
    return this.workflowManager.startInstantApplication({
      url,
      tabId,
      candidateProfile: candidateProfile || (await this.profileStore.getProfile()),
      rawFormElements,
      options
    });
  }

  /**
   * Approves and submits an instant application with verified human token.
   */
  async approveInstantApplication(workflowId, approvalToken, reviewId = null) {
    await this.initialize();
    return this.workflowManager.approveInstantApplication(workflowId, approvalToken, reviewId);
  }

  async advanceWorkflowToReview(workflowId, rawFormElements = []) {
    return this.workflowManager.prepareFormAndAwaitApproval(workflowId, this.formIntelligence, rawFormElements);
  }

  async approveSubmission(workflowId, approvalToken) {
    return this.workflowManager.submitWithApproval(workflowId, approvalToken);
  }

  async getTrackerApplications() {
    await this.initialize();
    return this.trackerStore.getAllApplications();
  }

  async updateTrackerStatus(id, newStatus, note = '') {
    await this.initialize();
    return this.trackerStore.updateStatus(id, newStatus, note);
  }

  async getInterviewBriefing(opportunityId) {
    await this.initialize();
    const [opp, profile] = await Promise.all([
      this.opportunityDiscovery.getOpportunityById(opportunityId),
      this.profileStore.getProfile()
    ]);
    if (!opp) throw new Error(`Opportunity ${opportunityId} not found`);
    return this.interviewPrep.generateBriefing(opp, profile);
  }

  generateFollowUpEmail(type, params) {
    return this.followupAssistant.generateEmail(type, params);
  }

  getPortalAdapters() {
    return PortalAdapterRegistry.listAdapters();
  }

  async getNotifications(options = {}) {
    return this.notificationsStore.getNotifications(options);
  }

  async exportAllUserData() {
    await this.initialize();
    const [profile, applications, notifications] = await Promise.all([
      this.profileStore.getProfile(),
      this.trackerStore.getAllApplications(),
      this.notificationsStore.getNotifications(),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      profile,
      applications,
      notifications,
    };
  }

  async deleteAllUserData() {
    await this.initialize();
    this.trackerStore.memoryStore.clear();
    await this.trackerStore._persist();
    await this.notificationsStore.clearAll();
    if (globalThis.chrome?.storage?.local?.remove) {
      await chrome.storage.local.remove([
        'atria_candidate_profiles',
        'atria_original_resumes',
        'atria_application_tracker',
        'atria_notifications',
      ]).catch(() => {});
    }
    this.profileStore.initialized = false;
    this.profileStore.profiles = {};
    return { ok: true, deletedAt: new Date().toISOString() };
  }
}

// Export singleton instance
export const applicationEngine = new ApplicationEngine();
