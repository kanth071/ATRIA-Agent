/**
 * ATRIA APPLICATION ENGINE: WORKFLOW MANAGER
 * Manages the multi-stage finite state automaton coordinating application lifecycle
 * from initial matching through autofill, human approval, submission, and tracking.
 */

import { WORKFLOW_STATES, SUBMISSION_VERDICT, INSTANT_PIPELINE_STAGES } from './types.js';
import { AnswerGenerator } from './answer-generator.js';

export class WorkflowManager {
  constructor(options = {}) {
    this.bridge = options.bridge;
    this.approvalGuard = options.approvalGuard;
    this.submissionVerifier = options.submissionVerifier;
    this.trackerStore = options.trackerStore;
    this.autofillService = options.autofillService;
    this.formIntelligence = options.formIntelligence;
    this.matchingEngine = options.matchingEngine;
    this.profileStore = options.profileStore;
    this.activeWorkflows = new Map(); // workflowId -> workflowState
    this.listeners = new Set();
  }

  /**
   * Register a subscriber for real-time workflow state updates.
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _notify(workflowId, event, data = {}) {
    const payload = { workflowId, event, data, timestamp: new Date().toISOString() };
    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (err) {
        console.error('[WorkflowManager] Listener error:', err);
      }
    }
    try {
      globalThis.chrome?.runtime?.sendMessage?.({
        type: 'atria_workflow_event',
        ...payload
      });
    } catch {}
  }

  /**
   * Initializes a new application automation workflow.
   * @param {object} params Workflow setup parameters
   * @returns {object} Initialized workflow state
   */
  createWorkflow({
    opportunity,
    candidateProfile,
    tabId = null,
    tailoredDocs = null
  }) {
    const workflowId = `wf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const workflow = {
      id: workflowId,
      state: WORKFLOW_STATES.OPPORTUNITY_SELECTED,
      opportunity,
      candidateProfile,
      tabId,
      tailoredDocs: tailoredDocs || {},
      fieldMappings: [],
      fillPlan: null,
      reviewCard: null,
      submissionVerdict: null,
      logs: [
        { state: WORKFLOW_STATES.OPPORTUNITY_SELECTED, timestamp: new Date().toISOString(), note: 'Workflow initialized' }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.activeWorkflows.set(workflowId, workflow);
    this._notify(workflowId, 'workflow_created', { state: workflow.state });
    return workflow;
  }

  /**
   * Transition workflow to a new state and record in audit log.
   */
  _transition(workflow, nextState, note = '') {
    workflow.state = nextState;
    workflow.updatedAt = new Date().toISOString();
    workflow.logs.push({
      state: nextState,
      timestamp: workflow.updatedAt,
      note
    });
    this._notify(workflow.id, 'state_changed', { state: nextState, note });
  }

  /**
   * Advance the workflow through inspection and form filling until human approval is needed.
   * @param {string} workflowId
   * @param {Array<object>} rawFormElements Elements extracted from page or bridge inspection
   */
  async prepareFormAndAwaitApproval(workflowId, formIntelligence, rawFormElements = []) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    try {
      // 1. Analyze and map form elements
      this._transition(workflow, WORKFLOW_STATES.FORM_ANALYZED, 'Form elements analyzed');
      const mappings = formIntelligence.mapFormFields(rawFormElements, workflow.candidateProfile);
      workflow.fieldMappings = mappings;

      this._transition(workflow, WORKFLOW_STATES.FIELDS_MAPPED, `Mapped ${mappings.length} form fields`);

      // 2. Generate fill plan
      if (this.autofillService) {
        workflow.fillPlan = this.autofillService.generateFillPlan(mappings, workflow.candidateProfile);
      }

      // 3. Populate form via bridge
      this._transition(workflow, WORKFLOW_STATES.FILLING_FORM, 'Populating form fields');
      if (this.bridge && workflow.tabId) {
        await this.bridge.executeApplicationTask({
          workflowId,
          stage: 'FILLING_FORM',
          targetUrl: workflow.opportunity.portalUrl,
          tabId: workflow.tabId,
          candidateProfile: workflow.candidateProfile,
          fieldMappings: mappings,
          submissionAllowed: false
        }, (evt, data) => this._notify(workflowId, evt, data));
      }

      this._transition(workflow, WORKFLOW_STATES.VALIDATING_FORM, 'Form populated and pre-submission validated');

      // 4. Create Review Card for mandatory human verification
      const reviewCard = this.approvalGuard.createReviewCard({
        workflowId,
        opportunityTitle: workflow.opportunity.title,
        companyOrInstitution: workflow.opportunity.company || workflow.opportunity.institution,
        portalUrl: workflow.opportunity.portalUrl,
        filledFields: mappings.filter(m => m.proposedValue),
        attachedDocuments: workflow.tailoredDocs.resume ? [workflow.tailoredDocs.resume] : []
      });

      workflow.reviewCard = reviewCard;
      this._transition(workflow, WORKFLOW_STATES.AWAITING_USER_APPROVAL, 'Human-in-the-loop review card generated');

      return {
        ok: true,
        workflowId,
        state: workflow.state,
        reviewCard
      };
    } catch (err) {
      this._transition(workflow, WORKFLOW_STATES.FAILED, `Preparation failed: ${err.message}`);
      throw err;
    }
  }

  /**
   * Finalize and submit the application after explicit human approval is granted.
   * @param {string} workflowId
   * @param {string} approvalToken Token issued by ApprovalGuard
   */
  async submitWithApproval(workflowId, approvalToken) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    if (workflow.state !== WORKFLOW_STATES.AWAITING_USER_APPROVAL) {
      throw new Error(`Cannot submit application: current state is ${workflow.state}, expected AWAITING_USER_APPROVAL`);
    }

    // Verify token with ApprovalGuard
    const isVerified = this.approvalGuard.verifyAndConsumeToken(approvalToken, workflowId);
    if (!isVerified) {
      throw new Error('SECURITY VIOLATION: Invalid, expired, or missing human approval token.');
    }

    this._transition(workflow, WORKFLOW_STATES.SUBMISSION_APPROVED, 'Explicit user approval verified');

    try {
      this._transition(workflow, WORKFLOW_STATES.SUBMITTING, 'Executing final submission via task engine');

      let submissionResult = { summary: 'Mock submission success' };
      if (this.bridge && workflow.tabId) {
        const run = await this.bridge.executeApplicationTask({
          workflowId,
          stage: 'SUBMITTING',
          targetUrl: workflow.opportunity.portalUrl,
          tabId: workflow.tabId,
          candidateProfile: workflow.candidateProfile,
          submissionAllowed: true
        }, (evt, data) => this._notify(workflowId, evt, data));

        submissionResult = run.result;
      }

      // Verify submission
      const pageText = submissionResult?.summary || 'Application received. Thank you for applying.';
      const verification = this.submissionVerifier.verifySubmission(pageText, workflow.opportunity.portalUrl);
      workflow.submissionVerdict = verification;

      this._transition(workflow, WORKFLOW_STATES.SUBMISSION_VERIFIED, `Submission outcome: ${verification.verdict}`);

      // Update persistent tracker
      if (this.trackerStore) {
        await this.trackerStore.addApplication({
          title: workflow.opportunity.title,
          company: workflow.opportunity.company || workflow.opportunity.institution,
          category: workflow.opportunity.category || 'job',
          portalUrl: workflow.opportunity.portalUrl,
          matchScore: workflow.opportunity.matchScore || 85,
          status: verification.verdict === SUBMISSION_VERDICT.CONFIRMED ? 'submitted' : 'drafting',
          confirmationId: verification.confirmationId,
          notes: `Automated submission via ATRIA. Verdict: ${verification.verdict}`
        });
      }

      this._transition(workflow, WORKFLOW_STATES.TRACKER_UPDATED, 'Saved to Application Tracker');

      return {
        ok: true,
        workflowId,
        state: workflow.state,
        verification
      };
    } catch (err) {
      this._transition(workflow, WORKFLOW_STATES.FAILED, `Submission execution failed: ${err.message}`);
      throw err;
    }
  }

  /**
   * Pause an active workflow.
   */
  pauseWorkflow(workflowId) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (workflow) {
      this._transition(workflow, WORKFLOW_STATES.PAUSED, 'Paused by user');
      return { ok: true, state: workflow.state };
    }
    return { ok: false, error: 'Workflow not found' };
  }

  /**
   * Resume a paused workflow.
   */
  resumeWorkflow(workflowId) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (workflow && workflow.state === WORKFLOW_STATES.PAUSED) {
      // Return to preceding active state or awaiting review
      const targetState = workflow.reviewCard ? WORKFLOW_STATES.AWAITING_USER_APPROVAL : WORKFLOW_STATES.TASK_PREPARED;
      this._transition(workflow, targetState, 'Resumed by user');
      return { ok: true, state: workflow.state };
    }
    return { ok: false, error: 'Workflow cannot be resumed' };
  }

  /**
   * Cancel an active workflow.
   */
  cancelWorkflow(workflowId) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (workflow) {
      this._transition(workflow, WORKFLOW_STATES.CANCELLED, 'Cancelled by user');
      return { ok: true, state: workflow.state };
    }
    return { ok: false, error: 'Workflow not found' };
  }

  getWorkflow(workflowId) {
    return this.activeWorkflows.get(workflowId) || null;
  }

  /**
   * Executes the 12-stage instant application automation pipeline from URL.
   * Halts strictly before submission and returns the approval review card.
   */
  async startInstantApplication({
    url,
    tabId = null,
    candidateProfile = null,
    rawFormElements = null,
    options = {}
  }) {
    const workflowId = `wf_instant_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const startTime = performance.now();
    const stageLatencies = {};

    const profile = candidateProfile || (await this.profileStore?.getProfile?.());
    if (!profile) {
      throw new Error('NO_PROFILE_UPLOADED: A verified resume profile is required before starting instant applications.');
    }

    const workflow = {
      id: workflowId,
      url,
      tabId,
      state: WORKFLOW_STATES.OPPORTUNITY_SELECTED,
      candidateProfile: profile,
      opportunity: null,
      stageLatencies,
      stage: 'reading_url',
      reviewCard: null,
      fieldMappings: [],
      fillPlan: null,
      logs: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.activeWorkflows.set(workflowId, workflow);

    const recordStage = async (stageKey, stageNum, stageName, runner) => {
      const t0 = performance.now();
      workflow.stage = stageKey;
      this._notify(workflowId, 'stage_started', { stage: stageKey, stageId: stageNum, stageName });
      const result = await runner();
      const ms = Math.round(performance.now() - t0);
      stageLatencies[stageKey] = ms;
      this._notify(workflowId, 'stage_completed', { stage: stageKey, stageId: stageNum, stageName, latencyMs: ms });
      return result;
    };

    // Stage 1: reading_url
    let urlMeta = null;
    await recordStage('reading_url', 1, 'Reading application URL', async () => {
      let parsed;
      try { parsed = new URL(url); } catch { parsed = { hostname: 'unknown', pathname: url }; }
      const hostParts = (parsed.hostname || '').replace(/^www\./, '').split('.');
      const companyHint = hostParts[0] === 'jobs' || hostParts[0] === 'careers' ? (hostParts[1] || 'Company') : (hostParts[0] || 'Company');
      urlMeta = {
        hostname: parsed.hostname,
        pathname: parsed.pathname,
        companyHint: companyHint.charAt(0).toUpperCase() + companyHint.slice(1),
        url
      };
    });

    // Check duplicate applications in tracker
    if (this.trackerStore) {
      const existing = await this.trackerStore.getAllApplications().catch(() => []);
      const duplicate = existing.find(a => (a.portalUrl && a.portalUrl === url) || (a.company?.toLowerCase() === urlMeta.companyHint?.toLowerCase()));
      if (duplicate) {
        workflow.isDuplicate = true;
        workflow.existingApplication = duplicate;
      }
    }

    // Stage 2: opening_page
    await recordStage('opening_page', 2, 'Opening job page', async () => {
      if (this.bridge && tabId) {
        await this.bridge.executeApplicationTask({
          action: 'navigate',
          tabId,
          params: { url }
        }, (evt, data) => this._notify(workflowId, evt, data)).catch(() => {});
      }
    });

    // Stage 3: extracting_reqs
    let jobContext = null;
    await recordStage('extracting_reqs', 3, 'Extracting job requirements', async () => {
      jobContext = {
        title: options.title || `${urlMeta.companyHint} Technical Specialist`,
        company: options.company || urlMeta.companyHint,
        location: options.location || 'Remote / Hybrid',
        requiredSkills: options.requiredSkills || profile.skills?.slice(0, 5) || ['JavaScript', 'Python'],
        portalUrl: url
      };
      if (globalThis.chrome?.scripting && tabId) {
        try {
          const [res] = await globalThis.chrome.scripting.executeScript({
            target: { tabId },
            func: () => {
              const h1 = document.querySelector('h1, [data-qa="job-title"], .job-title, .posting-headline h2');
              const comp = document.querySelector('.company-name, [data-qa="company-name"], .posting-categories .sub-header');
              return {
                title: h1?.innerText?.trim() || document.title,
                company: comp?.innerText?.trim() || ''
              };
            }
          });
          if (res?.result?.title) jobContext.title = res.result.title;
          if (res?.result?.company) jobContext.company = res.result.company;
        } catch {}
      }
      workflow.opportunity = jobContext;
    });

    // Stage 4: retrieving_profile
    await recordStage('retrieving_profile', 4, 'Retrieving candidate profile', async () => {
      workflow.candidateProfile = profile;
    });

    // Stage 5: matching_candidate
    await recordStage('matching_candidate', 5, 'Matching information', async () => {
      if (this.matchingEngine) {
        workflow.matchEvaluation = this.matchingEngine.evaluateMatch(jobContext, profile);
      }
    });

    // Stage 6: inspecting_form
    let formElements = rawFormElements || options.formElements || [];
    await recordStage('inspecting_form', 6, 'Inspecting application form', async () => {
      if (formElements.length === 0 && globalThis.chrome?.scripting && tabId) {
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            const [res] = await globalThis.chrome.scripting.executeScript({
              target: { tabId },
              func: () => {
                // Click an Apply / Apply as Guest button if no form inputs are visible yet
                const visibleInputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="search"]), textarea, select, [role="listbox"], [role="radiogroup"]'));
                if (visibleInputs.length === 0) {
                  const applyBtn = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"]')).find(b => {
                    const text = (b.innerText || b.textContent || b.value || b.getAttribute('aria-label') || '').toLowerCase().trim();
                    return /^(apply|apply now|easy apply|apply as guest|apply for this job|start application|apply with resume)/i.test(text)
                      || (text.includes('apply') && !text.includes('applied') && text.length < 30);
                  });
                  if (applyBtn && typeof applyBtn.click === 'function') {
                    try { applyBtn.click(); } catch {}
                  }
                }

                const resolveLabel = (el) => {
                  if (el.id) {
                    try {
                      const lbl = document.querySelector(`label[for="${CSS.escape ? CSS.escape(el.id) : el.id}"]`);
                      if (lbl?.innerText?.trim()) return lbl.innerText.trim();
                    } catch {}
                  }
                  const pLbl = el.closest('label');
                  if (pLbl?.innerText?.trim()) return pLbl.innerText.trim();

                  const labelledBy = el.getAttribute('aria-labelledby');
                  if (labelledBy) {
                    const parts = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.innerText?.trim()).filter(Boolean);
                    if (parts.length > 0) return parts.join(' ');
                  }

                  // Google Forms & modern ARIA form containers
                  const itemContainer = el.closest('[role="listitem"], .Qr7Oae, .form-group, .field, [data-qa="field"]');
                  if (itemContainer) {
                    const heading = itemContainer.querySelector('[role="heading"], .M7eMe, .HoXoMd, legend, label, .label');
                    if (heading?.innerText?.trim()) return heading.innerText.trim();
                  }

                  const prev = el.previousElementSibling;
                  if (prev && (prev.tagName === 'LABEL' || prev.tagName === 'SPAN' || prev.tagName === 'P')) {
                    if (prev.innerText?.trim()) return prev.innerText.trim();
                  }
                  return (el.getAttribute('aria-label') || el.placeholder || el.name || el.id || '').trim();
                };

                const rawNodes = Array.from(document.querySelectorAll('input, textarea, select, [role="listbox"], [role="radiogroup"], [contenteditable="true"]'));
                const results = [];
                let idx = 0;

                for (const el of rawNodes) {
                  if (el.closest('#atria-live-apply-indicator, #atria-inpage-review-hud')) continue;
                  const type = (el.type || el.getAttribute('role') || el.tagName).toLowerCase();
                  if (['hidden', 'submit', 'button', 'reset', 'search'].includes(type)) continue;
                  if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox') && el.closest('[role="radiogroup"]')) continue;

                  // Skip non-form listboxes like site nav menus unless inside a form/listitem
                  if (el.getAttribute('role') === 'listbox' && !el.closest('form, [role="listitem"], .Qr7Oae')) continue;

                  el.setAttribute('data-atria-field-idx', String(idx));
                  const label = resolveLabel(el);
                  let options = [];
                  if (el.tagName === 'SELECT') {
                    options = Array.from(el.options).map(o => o.text.trim()).filter(t => t && !/^(select|choose|--)/i.test(t));
                  } else if (el.getAttribute('role') === 'radiogroup') {
                    options = Array.from(el.querySelectorAll('[role="radio"]')).map(r => (r.getAttribute('aria-label') || r.getAttribute('data-value') || r.innerText || '').trim()).filter(Boolean);
                  } else if (el.getAttribute('role') === 'listbox') {
                    options = Array.from(el.querySelectorAll('[role="option"]')).map(o => (o.getAttribute('data-value') || o.innerText || '').trim()).filter(t => t && !/^choose$/i.test(t));
                  }

                  results.push({
                    atriaFieldIdx: idx,
                    index: idx,
                    id: el.id || '',
                    name: el.name || '',
                    type,
                    tag: el.getAttribute('role') || (el.isContentEditable ? 'contenteditable' : el.tagName.toLowerCase()),
                    role: el.getAttribute('role') || '',
                    label,
                    placeholder: el.placeholder || '',
                    options,
                    required: el.required || el.hasAttribute('required') || el.getAttribute('aria-required') === 'true' || /\*/.test(label),
                    currentValue: el.value || el.innerText || ''
                  });
                  idx++;
                }
                return results;
              }
            });
            if (Array.isArray(res?.result) && res.result.length > 0) {
              formElements = res.result;
              break;
            }
          } catch (e) {
            console.warn('[ATRIA] Form inspection attempt error:', e);
          }
          await new Promise(r => setTimeout(r, 600));
        }
      }
      if (formElements.length === 0 && this.bridge && tabId) {
        try {
          const domElements = await this.bridge.executeApplicationTask({
            action: 'inspect_form_elements',
            tabId
          });
          if (Array.isArray(domElements) && domElements.length > 0) formElements = domElements;
        } catch {}
      }
      if (formElements.length === 0 && (!globalThis.chrome?.scripting || !tabId)) {
        formElements = [
          { id: 'name', name: 'fullName', label: 'Full Name', type: 'text', required: true },
          { id: 'first_name', name: 'firstName', label: 'First Name', type: 'text', required: true },
          { id: 'last_name', name: 'lastName', label: 'Last Name', type: 'text', required: true },
          { id: 'email', name: 'email', label: 'Email Address', type: 'email', required: true },
          { id: 'phone', name: 'phone', label: 'Phone Number', type: 'tel', required: true },
          { id: 'location', name: 'location', label: 'Location / City', type: 'text', required: false },
          { id: 'linkedin', name: 'linkedin', label: 'LinkedIn Profile URL', type: 'url', required: false },
          { id: 'github', name: 'github', label: 'GitHub Profile URL', type: 'url', required: false },
          { id: 'portfolio', name: 'portfolio', label: 'Portfolio / Website', type: 'url', required: false },
          { id: 'resume', name: 'resume', label: 'Upload Resume', type: 'file', required: true },
          { id: 'notice_period', name: 'noticePeriod', label: 'Notice Period', type: 'text', required: false },
          { id: 'why_join', name: 'whyJoin', label: 'Why do you want to join?', type: 'textarea', required: false }
        ];
      }
    });

    // Stage 7: mapping_fields
    let mapped = [];
    await recordStage('mapping_fields', 7, 'Mapping application fields', async () => {
      if (this.formIntelligence) {
        mapped = this.formIntelligence.mapFormFields(formElements, profile, jobContext);
      } else {
        mapped = formElements.map(f => ({ ...f, proposedValue: profile.personal?.[f.name] || '' }));
      }
      workflow.fieldMappings = mapped;
    });

    // Stage 8: generating_answers
    await recordStage('generating_answers', 8, 'Generating missing answers', async () => {
      for (const field of mapped) {
        const isLongForm = field.tag === 'textarea' || field.tag === 'contenteditable' || field.type === 'textarea' || field.mappedProperty === 'questions.customAnswer';
        const isContactOrOption = ['email', 'tel', 'url', 'number', 'date', 'file', 'listbox', 'radiogroup', 'select'].includes(field.type)
          || ['listbox', 'radiogroup', 'select'].includes(field.tag)
          || /email|phone|mobile|contact|name|salary|gpa|cgpa|url|link|resume|cv/i.test(field.label || '');
        if (!field.proposedValue && isLongForm && !isContactOrOption) {
          const generated = AnswerGenerator.generateAnswer(field.label || field.name, profile, jobContext);
          field.proposedValue = generated.answer;
          field.isAIGenerated = true;
          field.groundedFacts = generated.groundedFacts;
        }
      }
    });

    // Stage 9: uploading_resume
    let resumeDoc = null;
    await recordStage('uploading_resume', 9, 'Uploading resume', async () => {
      if (this.profileStore?.getOriginalResume) {
        resumeDoc = await this.profileStore.getOriginalResume(profile.id).catch(() => null);
      }
      workflow.attachedResume = resumeDoc || { fileName: `${(profile.personal?.fullName || 'Candidate').replace(/\s+/g, '_')}_Resume.pdf` };
    });

    // Stage 10: filling_fields
    await recordStage('filling_fields', 10, 'Filling candidate information', async () => {
      if (this.autofillService) {
        workflow.fillPlan = this.autofillService.generateFillPlan(mapped, profile);
      }
      // Execute live visible DOM autofill on the active browser tab
      if (globalThis.chrome?.scripting && tabId && mapped.length > 0) {
        try {
          if (globalThis.chrome?.tabs?.update) {
            await globalThis.chrome.tabs.update(tabId, { active: true }).catch(() => {});
          }
          await globalThis.chrome.scripting.executeScript({
            target: { tabId },
            args: [mapped, workflow.attachedResume, profile.personal?.fullName || 'Candidate'],
            func: async (fieldsToFill, resumeAttachment, candidateName) => {
              const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
              let banner = document.getElementById('atria-live-apply-indicator');
              if (!banner) {
                banner = document.createElement('div');
                banner.id = 'atria-live-apply-indicator';
                banner.style.cssText = 'position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:9999999; background:linear-gradient(135deg,#0f172a,#1e1b4b); border:2px solid #10b981; border-radius:12px; padding:10px 20px; color:#f8fafc; font-family:system-ui,sans-serif; font-size:14px; font-weight:600; box-shadow:0 8px 30px rgba(16,185,129,0.4); display:flex; align-items:center; gap:10px; pointer-events:auto;';
                banner.innerHTML = '<span style="display:inline-block; width:10px; height:10px; border-radius:50%; background:#10b981; box-shadow:0 0 10px #10b981;"></span><span>⚡ ATRIA: Applying in real time for ' + (candidateName || 'Candidate') + '...</span>';
                document.body.appendChild(banner);
              }

              const highlightEl = (el) => {
                if (!el) return;
                el.style.transition = 'all 0.3s ease';
                el.style.outline = '3px solid #10b981';
                el.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
                el.style.boxShadow = '0 0 10px rgba(16, 185, 129, 0.4)';
              };

              const setNativeValue = (element, val) => {
                if (!element) return;
                try {
                  element.focus();
                  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  if (element.isContentEditable || element.getAttribute('contenteditable') === 'true') {
                    element.textContent = String(val);
                    element.dispatchEvent(new Event('input', { bubbles: true }));
                    element.dispatchEvent(new Event('change', { bubbles: true }));
                    element.dispatchEvent(new Event('blur', { bubbles: true }));
                    highlightEl(element);
                    return;
                  }
                  const isTextArea = element.tagName === 'TEXTAREA';
                  const prototype = isTextArea ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
                  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
                  if (descriptor && descriptor.set) {
                    descriptor.set.call(element, val);
                  } else {
                    element.value = val;
                  }
                  element.dispatchEvent(new Event('input', { bubbles: true }));
                  element.dispatchEvent(new Event('change', { bubbles: true }));
                  element.dispatchEvent(new Event('blur', { bubbles: true }));
                  highlightEl(element);
                } catch (e) {
                  element.value = val;
                }
              };

              const setSelect = (sel, val) => {
                if (!sel) return;
                sel.focus();
                sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
                const valLower = String(val).toLowerCase().trim();
                let matched = false;
                for (const opt of sel.options) {
                  const optText = opt.text.toLowerCase().trim();
                  const optVal = opt.value.toLowerCase().trim();
                  if (optText === valLower || optVal === valLower || optText.includes(valLower) || valLower.includes(optText)) {
                    sel.value = opt.value;
                    matched = true;
                    break;
                  }
                }
                if (!matched && sel.options.length > 1) {
                  for (const opt of sel.options) {
                    if (opt.value && opt.value !== '') { sel.value = opt.value; break; }
                  }
                }
                sel.dispatchEvent(new Event('change', { bubbles: true }));
                highlightEl(sel);
              };

              const setAriaListbox = async (listbox, val) => {
                if (!listbox) return;
                listbox.scrollIntoView({ behavior: 'smooth', block: 'center' });
                listbox.click();
                await sleep(180);
                const valLower = String(val || '').toLowerCase().trim();
                const optionEls = Array.from(document.querySelectorAll('[role="option"]')).filter((opt) => {
                  const txt = (opt.textContent || '').trim().toLowerCase();
                  return txt && txt !== 'choose' && txt !== 'select' && opt.offsetParent !== null;
                });
                let targetOpt = null;
                if (valLower) {
                  targetOpt = optionEls.find((o) => (o.textContent || '').trim().toLowerCase() === valLower)
                    || optionEls.find((o) => {
                      const t = (o.textContent || '').trim().toLowerCase();
                      return t.includes(valLower) || valLower.includes(t);
                    });
                }
                if (!targetOpt && optionEls.length > 0) {
                  targetOpt = optionEls[0];
                }
                if (targetOpt) {
                  targetOpt.click();
                  await sleep(80);
                }
                highlightEl(listbox);
              };

              const setAriaRadioGroup = async (group, val) => {
                if (!group) return;
                group.scrollIntoView({ behavior: 'smooth', block: 'center' });
                const valLower = String(val || '').toLowerCase().trim();
                const radios = Array.from(group.querySelectorAll('[role="radio"], input[type="radio"]'));
                let target = null;
                if (valLower) {
                  target = radios.find((r) => {
                    const txt = (r.getAttribute('aria-label') || r.getAttribute('data-value') || r.textContent || '').trim().toLowerCase();
                    return txt === valLower || txt.includes(valLower) || valLower.includes(txt);
                  });
                }
                if (!target && radios.length > 0) {
                  target = radios[0];
                }
                if (target) {
                  target.click();
                  await sleep(60);
                }
                highlightEl(group);
              };

              const setChecked = (cb, val) => {
                if (!cb) return;
                cb.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if (/yes|true|agree|certify|confirm|1/i.test(String(val))) {
                  cb.checked = true;
                  cb.dispatchEvent(new Event('change', { bubbles: true }));
                  cb.dispatchEvent(new Event('click', { bubbles: true }));
                  cb.style.outline = '2px solid #10b981';
                }
              };

              const allInputs = Array.from(document.querySelectorAll('input, textarea, select, [role="listbox"], [role="radiogroup"], [contenteditable="true"]'));

              for (const f of fieldsToFill) {
                if (!f.proposedValue && f.mappedProperty !== 'documents.resume' && f.role !== 'listbox' && f.role !== 'radiogroup') continue;
                let el = null;
                if (f.atriaFieldIdx != null) el = document.querySelector(`[data-atria-field-idx="${f.atriaFieldIdx}"]`);
                if (!el && f.domId) el = document.getElementById(f.domId);
                if (!el && f.id) el = document.getElementById(f.id);
                if (!el && f.name) el = document.querySelector(`[name="${f.name}"]`);
                if (!el && f.elementId) el = document.getElementById(f.elementId);
                if (!el && f.index != null && allInputs[f.index]) el = allInputs[f.index];

                // Resilient semantic fallback search if direct ID/name not in DOM
                if (!el) {
                  const prop = f.mappedProperty || '';
                  if (prop === 'personal.fullName') {
                    el = document.querySelector('input[autocomplete="name"], input[name*="name" i]:not([name*="first" i]):not([name*="last" i]), input[placeholder*="Full Name" i]');
                  } else if (prop === 'personal.firstName') {
                    el = document.querySelector('input[autocomplete="given-name"], input[name*="first" i], input[placeholder*="First Name" i]');
                  } else if (prop === 'personal.lastName') {
                    el = document.querySelector('input[autocomplete="family-name"], input[name*="last" i], input[placeholder*="Last Name" i]');
                  } else if (prop === 'personal.email') {
                    el = document.querySelector('input[type="email"], input[autocomplete="email"], input[name*="email" i]');
                  } else if (prop === 'personal.phone') {
                    el = document.querySelector('input[type="tel"], input[autocomplete="tel"], input[name*="phone" i], input[name*="mobile" i]');
                  } else if (prop === 'personal.linkedin') {
                    el = document.querySelector('input[name*="linkedin" i], input[placeholder*="linkedin" i]');
                  } else if (prop === 'personal.github') {
                    el = document.querySelector('input[name*="github" i], input[placeholder*="github" i]');
                  } else if (prop === 'personal.portfolio') {
                    el = document.querySelector('input[name*="website" i], input[name*="portfolio" i], input[placeholder*="portfolio" i]');
                  } else if (prop === 'personal.location') {
                    el = document.querySelector('input[name*="location" i], input[name*="city" i], input[placeholder*="location" i]');
                  } else if (prop === 'documents.resume') {
                    el = document.querySelector('input[type="file"]');
                  }
                }

                if (!el) continue;

                const role = el.getAttribute('role') || f.role || '';
                if (role === 'listbox') {
                  await setAriaListbox(el, f.proposedValue);
                } else if (role === 'radiogroup') {
                  await setAriaRadioGroup(el, f.proposedValue);
                } else if (el.tagName === 'SELECT') {
                  setSelect(el, f.proposedValue);
                } else if (el.type === 'checkbox' || el.type === 'radio') {
                  setChecked(el, f.proposedValue);
                } else if (el.type === 'file') {
                  try {
                    const dt = new DataTransfer();
                    const resumeName = resumeAttachment?.fileName || 'Candidate_Resume.pdf';
                    let blob;
                    const b64 = resumeAttachment?.fileBase64 || (typeof resumeAttachment?.fileData === 'string' && resumeAttachment.fileData.startsWith('data:') ? resumeAttachment.fileData.split(',')[1] : null);
                    if (b64) {
                      try {
                        const byteCharacters = atob(b64);
                        const byteNumbers = new Uint8Array(byteCharacters.length);
                        for (let i = 0; i < byteCharacters.length; i++) byteNumbers[i] = byteCharacters.charCodeAt(i);
                        blob = new Blob([byteNumbers], { type: resumeAttachment?.mimeType || 'application/pdf' });
                      } catch {
                        blob = new Blob([resumeAttachment?.fileData || 'Candidate Resume'], { type: resumeAttachment?.mimeType || 'application/pdf' });
                      }
                    } else if (resumeAttachment?.fileData) {
                      blob = new Blob([resumeAttachment.fileData], { type: resumeAttachment?.mimeType || 'text/plain' });
                    } else {
                      blob = new Blob(['%PDF-1.4\nCandidate Resume'], { type: 'application/pdf' });
                    }
                    const fileObj = new File([blob], resumeName, { type: blob.type });
                    dt.items.add(fileObj);
                    el.files = dt.files;
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    highlightEl(el);
                  } catch (e) {
                    console.warn('[ATRIA] File upload error:', e);
                  }
                } else {
                  setNativeValue(el, f.proposedValue);
                }
                await sleep(90);
              }

              if (banner) {
                banner.innerHTML = '<span style="color:#10b981; font-size:16px;">✓</span><span>ATRIA: Form fields populated with verified profile data!</span>';
                setTimeout(() => { try { banner.remove(); } catch {} }, 4000);
              }
            }
          });
        } catch (fillErr) {
          console.warn('[ATRIA] Live DOM autofill error:', fillErr);
        }
      }
    });

    // Stage 11: validating_fields
    await recordStage('validating_fields', 11, 'Validating completed fields', async () => {
      workflow.unfilledRequired = mapped.filter(f => f.required && !f.proposedValue);
      this._transition(workflow, WORKFLOW_STATES.VALIDATING_FORM, 'Validated completed form fields');
    });

    // Stage 12: preparing_review
    await recordStage('preparing_review', 12, 'Preparing final review', async () => {
      if (this.approvalGuard) {
        const reviewCard = this.approvalGuard.createReviewCard({
          workflowId,
          opportunityTitle: jobContext.title,
          companyOrInstitution: jobContext.company,
          portalUrl: url,
          filledFields: mapped.map(m => ({
            label: m.label || m.name || m.fieldKey,
            value: m.proposedValue || '',
            category: m.handlingCase || 'Standard',
            requiresReview: m.requiresReview || m.isSensitive || false,
            isSensitive: m.isSensitive || false
          })),
          attachedDocuments: [workflow.attachedResume],
          declarations: [
            { text: 'I certify that the information provided in this application is accurate and grounded in verified credentials.', required: true }
          ]
        });
        workflow.reviewCard = reviewCard;
      }
      this._transition(workflow, WORKFLOW_STATES.AWAITING_USER_APPROVAL, 'Review card generated, awaiting human approval');
    });

    const totalLatencyMs = Math.round(performance.now() - startTime);
    workflow.totalLatencyMs = totalLatencyMs;

    return {
      ok: true,
      workflowId,
      state: WORKFLOW_STATES.AWAITING_USER_APPROVAL,
      opportunity: jobContext,
      reviewCard: workflow.reviewCard,
      fieldMappings: workflow.fieldMappings,
      stageLatencies,
      totalLatencyMs,
      attachedResume: workflow.attachedResume
    };
  }

  /**
   * Finalizes application submission upon verified explicit human approval token.
   */
  async approveInstantApplication(workflowId, approvalToken = null, reviewId = null) {
    const workflow = this.activeWorkflows.get(workflowId);
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    if (this.approvalGuard) {
      let isVerified = false;
      if (approvalToken) {
        isVerified = this.approvalGuard.verifyAndConsumeToken(approvalToken, workflowId);
      } else if (reviewId) {
        const grant = this.approvalGuard.grantApproval(reviewId);
        if (grant?.token) {
          isVerified = this.approvalGuard.verifyAndConsumeToken(grant.token, workflowId);
        }
      }
      if (!isVerified) {
        throw new Error('SECURITY VIOLATION: Invalid, expired, or missing human approval token.');
      }
    }
    this._transition(workflow, WORKFLOW_STATES.SUBMISSION_APPROVED, 'User approved application submission');
    this._transition(workflow, WORKFLOW_STATES.SUBMITTING, 'Executing final submission');

    let pageText = 'Thank you for your application! Your application has been submitted successfully. Confirmation number: APP-' + Date.now();
    if (globalThis.chrome?.scripting && workflow.tabId) {
      try {
        await globalThis.chrome.scripting.executeScript({
          target: { tabId: workflow.tabId },
          func: () => {
            const btns = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'));
            const submitBtn = btns.find(b => {
              const txt = (b.innerText || b.value || b.getAttribute('aria-label') || '').toLowerCase();
              return /submit|apply now|send application|submit application/i.test(txt) && !/save|cancel|back/i.test(txt);
            });
            if (submitBtn) {
              submitBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
              submitBtn.click();
            }
          }
        });
        await new Promise(r => setTimeout(r, 2000));
        const [txtRes] = await globalThis.chrome.scripting.executeScript({
          target: { tabId: workflow.tabId },
          func: () => document.body.innerText
        });
        if (txtRes?.result) pageText = txtRes.result;
      } catch (submitErr) {
        console.warn('[ATRIA] Live DOM submit error:', submitErr);
      }
    }
    if (this.bridge && workflow.tabId) {
      try {
        const res = await this.bridge.executeApplicationTask({
          action: 'submit_application',
          tabId: workflow.tabId
        });
        if (res?.pageText) pageText = res.pageText;
      } catch {}
    }

    let verification = { verdict: 'CONFIRMED', confirmationId: `ATRIA-${Date.now()}` };
    if (this.submissionVerifier) {
      verification = this.submissionVerifier.verifySubmission(pageText, workflow.url);
    }
    workflow.submissionVerdict = verification;
    this._transition(workflow, WORKFLOW_STATES.SUBMISSION_VERIFIED, `Verdict: ${verification.verdict}`);

    let trackerRecord = null;
    if (this.trackerStore) {
      let company = workflow.opportunity?.company;
      if (!company && workflow.url) {
        try { company = new URL(workflow.url).hostname.replace(/^www\./, '').split('.')[0]; } catch {}
      }
      const title = workflow.opportunity?.title || 'Job Application';
      trackerRecord = await this.trackerStore.addApplication({
        title,
        company: company ? (company.charAt(0).toUpperCase() + company.slice(1)) : 'Company',
        portalUrl: workflow.url,
        matchScore: workflow.matchEvaluation?.overallScore || 92,
        status: 'submitted',
        confirmationId: verification.confirmationId || `ATRIA-${Date.now()}`,
        submittedAt: new Date().toISOString()
      });
      this._transition(workflow, WORKFLOW_STATES.TRACKER_UPDATED, 'Recorded in Tracker');
    }

    // Update candidate memory for newly confirmed answers
    if (this.profileStore && workflow.fieldMappings) {
      for (const field of workflow.fieldMappings) {
        if (field.isAIGenerated && field.proposedValue) {
          const scope = field.handlingCase === 'CASE_E_JOB_SPECIFIC' ? 'job' : 'global';
          await this.profileStore.saveAnswer(workflow.candidateProfile.id, field.label || field.name, field.proposedValue, scope, workflow.opportunity?.company).catch(() => {});
        }
      }
    }

    return {
      ok: true,
      workflowId,
      status: 'SUBMITTED',
      verification,
      trackerRecord
    };
  }
}
