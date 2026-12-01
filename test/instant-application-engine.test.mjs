/**
 * ATRIA INSTANT APPLICATION AUTOMATION ENGINE TEST SUITE
 * Verifies the 2-action user experience:
 * 1. Upload resume once -> extract, store persistent candidate profile with provenance.
 * 2. Paste job application URL -> executes 12-stage pipeline, deterministic mapping,
 *    zero-hallucination answer generation, halts for explicit approval, submits,
 *    and verifies confirmation ID into TrackerStore.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ApplicationEngine } from '../src/chrome/src/applications/application-engine.js';
import { WORKFLOW_STATES, INSTANT_PIPELINE_STAGES, FIELD_HANDLING_CASES } from '../src/chrome/src/applications/types.js';

// Mock storage for deterministic testing
class MockStorage {
  constructor() { this.store = new Map(); }
  async get(keys) {
    if (typeof keys === 'string') return { [keys]: this.store.get(keys) };
    const res = {};
    for (const k of (Array.isArray(keys) ? keys : Object.keys(keys || {}))) {
      if (this.store.has(k)) res[k] = this.store.get(k);
    }
    return res;
  }
  async set(items) {
    for (const [k, v] of Object.entries(items)) this.store.set(k, v);
  }
  async remove(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) this.store.delete(k);
  }
}

test('ATRIA Instant Application Automation Engine - End-to-End Pipeline', async (t) => {
  const storage = new MockStorage();
  const engine = new ApplicationEngine({ storage });
  await engine.initialize();

  const sampleResumeText = `
    Kanth Sharma
    kanth.sharma@example.com | (555) 234-5678 | San Francisco, CA
    LinkedIn: linkedin.com/in/kanthsharma | GitHub: github.com/kanthsharma

    EDUCATION
    University of California, Berkeley - B.S. in Computer Science (2020 - 2024), GPA: 3.85

    EXPERIENCE
    Software Engineer Intern at CloudScale Inc (May 2023 - Aug 2023)
    - Engineered high-throughput microservices using Node.js, Python, and PostgreSQL.
    - Improved API response latency by 35% across 2M daily queries.

    PROJECTS
    Autonomous Web Agent
    - Built deep browser automation with Playwright and LLM function calling.
    - Achieved 94% task completion rate on WebArena benchmark.

    SKILLS
    Languages: JavaScript, TypeScript, Python, SQL, C++
    Frameworks & Tools: React, Node.js, Docker, Git, AWS
  `;

  let uploadedProfile = null;

  await t.test('1. Action 1: Upload resume once -> extract, store persistent candidate profile', async () => {
    const result = await engine.uploadResume({
      fileData: sampleResumeText,
      fileName: 'Kanth_Sharma_Resume.pdf',
      mimeType: 'application/pdf'
    });

    assert.ok(result.profile, 'Profile should be created');
    uploadedProfile = result.profile;
    assert.equal(uploadedProfile.personal.fullName, 'Kanth Sharma');
    assert.equal(uploadedProfile.personal.email, 'kanth.sharma@example.com');
    assert.ok(uploadedProfile.skills.includes('JavaScript'));
    assert.ok(uploadedProfile.skills.includes('Python'));

    // Check permanent original resume on file
    const hasVerified = await engine.profileStore.hasVerifiedProfile();
    assert.equal(hasVerified.ready, true, 'Profile must be verified');

    const originalDoc = await engine.profileStore.getOriginalResume(uploadedProfile.id);
    assert.ok(originalDoc, 'Original resume document must be stored');
    assert.equal(originalDoc.fileName, 'Kanth_Sharma_Resume.pdf');
  });

  let instantResult = null;

  await t.test('2. Action 2: Paste job URL -> 12-stage instant pipeline executes and halts for approval', async () => {
    const jobUrl = 'https://jobs.lever.co/techcorp/senior-frontend-engineer';

    const events = [];
    const unsubscribe = engine.workflowManager.subscribe((evt) => {
      events.push(evt);
    });

    const formElements = [
      { id: 'f_name', name: 'fullName', label: 'Full Name', type: 'text', required: true },
      { id: 'f_email', name: 'email', label: 'Email Address', type: 'email', required: true },
      { id: 'f_phone', name: 'phone', label: 'Phone Number', type: 'tel', required: true },
      { id: 'f_linkedin', name: 'linkedin', label: 'LinkedIn Profile', type: 'url', required: false },
      { id: 'f_resume', name: 'resume', label: 'Resume/CV', type: 'file', required: true },
      { id: 'f_notice', name: 'noticePeriod', label: 'What is your notice period?', type: 'text', required: false },
      { id: 'f_why', name: 'whyJoin', label: 'Why do you want to join TechCorp?', type: 'textarea', required: true }
    ];

    instantResult = await engine.startInstantApplication({
      url: jobUrl,
      rawFormElements: formElements,
      options: {
        title: 'Senior Frontend Engineer',
        company: 'TechCorp'
      }
    });

    unsubscribe();

    assert.equal(instantResult.ok, true);
    assert.equal(instantResult.state, WORKFLOW_STATES.AWAITING_USER_APPROVAL);
    assert.ok(instantResult.workflowId);
    assert.ok(instantResult.reviewCard, 'Must generate approval review card');
    assert.ok(instantResult.totalLatencyMs >= 0, 'Total latency must be tracked');

    // Verify 12 stage latencies recorded
    const latencies = instantResult.stageLatencies;
    assert.ok(latencies.reading_url != null);
    assert.ok(latencies.opening_page != null);
    assert.ok(latencies.extracting_reqs != null);
    assert.ok(latencies.retrieving_profile != null);
    assert.ok(latencies.matching_candidate != null);
    assert.ok(latencies.inspecting_form != null);
    assert.ok(latencies.mapping_fields != null);
    assert.ok(latencies.filling_fields != null);
    assert.ok(latencies.generating_answers != null);
    assert.ok(latencies.uploading_resume != null);
    assert.ok(latencies.validating_fields != null);
    assert.ok(latencies.preparing_review != null);

    // Verify grounded answer generation
    const whyField = instantResult.fieldMappings.find(f => f.id === 'f_why');
    assert.ok(whyField, 'Why join field must be mapped');
    assert.ok(whyField.proposedValue.includes('TechCorp'), 'Generated answer must be grounded in company');
    assert.equal(whyField.isAIGenerated, true);

    // Verify original resume is attached
    assert.ok(instantResult.attachedResume);
    assert.equal(instantResult.attachedResume.fileName, 'Kanth_Sharma_Resume.pdf');
  });

  await t.test('3. Security Gate: Application submission without approval token must fail', async () => {
    await assert.rejects(
      async () => {
        await engine.approveInstantApplication(instantResult.workflowId, 'INVALID_TOKEN');
      },
      /SECURITY VIOLATION/
    );
  });

  await t.test('4. User grants approval -> submits, verifies confirmation ID, updates tracker and candidate memory', async () => {
    // User inspects review card and grants approval
    const approval = engine.approvalGuard.grantApproval(instantResult.reviewCard.id);
    assert.ok(approval.token, 'Approval token must be issued');

    const submitResult = await engine.approveInstantApplication(instantResult.workflowId, approval.token);
    assert.equal(submitResult.ok, true);
    assert.equal(submitResult.status, 'SUBMITTED');
    assert.ok(submitResult.verification.confirmationId);

    // Check application saved in TrackerStore
    const apps = await engine.getTrackerApplications();
    const recorded = apps.find(a => a.portalUrl.includes('lever.co'));
    assert.ok(recorded, 'Application must be persisted in tracker');
    assert.equal(recorded.company, 'TechCorp');
  });

  await t.test('5. Session 3: Reuses stored candidate profile and learned facts without re-upload', async () => {
    const secondUrl = 'https://boards.greenhouse.io/nextgen/fullstack-developer';
    const secondResult = await engine.startInstantApplication({
      url: secondUrl,
      options: { company: 'NextGen', title: 'Fullstack Developer' }
    });

    assert.equal(secondResult.ok, true);
    assert.equal(secondResult.state, WORKFLOW_STATES.AWAITING_USER_APPROVAL);
    assert.equal(secondResult.attachedResume.fileName, 'Kanth_Sharma_Resume.pdf', 'Must reuse original resume on file');
  });
});
