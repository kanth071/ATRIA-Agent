import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ResumeParser } from '../src/chrome/src/applications/resume-parser.js';
import { ProfileStore } from '../src/chrome/src/applications/profile-store.js';
import { OpportunityDiscoveryEngine } from '../src/chrome/src/applications/opportunity-discovery.js';
import { MatchingEngine } from '../src/chrome/src/applications/matching-engine.js';
import { TailoringEngine } from '../src/chrome/src/applications/tailoring-engine.js';
import { DocumentGenerator } from '../src/chrome/src/applications/document-generator.js';
import { FormIntelligence } from '../src/chrome/src/applications/form-intelligence.js';
import { AutofillService } from '../src/chrome/src/applications/autofill-service.js';
import { ApprovalGuard } from '../src/chrome/src/applications/approval-guard.js';
import { SubmissionVerifier } from '../src/chrome/src/applications/submission-verifier.js';
import { TrackerStore } from '../src/chrome/src/applications/tracker-store.js';
import { InterviewPrepAssistant } from '../src/chrome/src/applications/interview-prep.js';
import { FollowUpAssistant } from '../src/chrome/src/applications/followup-assistant.js';
import { ApplicationEngine } from '../src/chrome/src/applications/application-engine.js';
import { WORKFLOW_STATES, SUBMISSION_VERDICT, TRACKER_STATUSES } from '../src/chrome/src/applications/types.js';

// In-memory mock storage for tests
function createMockStorage() {
  const store = new Map();
  return {
    async get(key) {
      if (typeof key === 'string') return { [key]: store.get(key) };
      return {};
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) {
        store.set(k, v);
      }
    }
  };
}

test('1. ResumeParser extracts structured candidate sections with confidence', async () => {
  const parser = new ResumeParser();
  const sampleResumeText = `
Alex Mercer
alex.mercer@example.com | (555) 234-5678 | San Francisco, CA

SUMMARY
Senior AI Systems Engineer with 6+ years experience architecting autonomous agent pipelines.

EDUCATION
Stanford University
Bachelor of Science in Computer Science, GPA: 3.9
Graduated: June 2020

EXPERIENCE
Staff Engineer | OpenAI | 2022 - Present
- Designed low-latency LLM agent evaluation harnesses.
- Led distributed model serving infrastructure.

PROJECTS
Autonomous Web Agent
- Built multi-agent browser automation framework supporting DOM tree comprehension and reactive reasoning.

SKILLS
Python, JavaScript, TypeScript, PyTorch, Distributed Systems, Docker, Kubernetes
  `;

  const parsed = await parser.parseResume(sampleResumeText, 'alex_mercer_resume.txt', 'text/plain');

  assert.equal(parsed.personal.fullName, 'Alex Mercer');
  assert.equal(parsed.personal.email, 'alex.mercer@example.com');
  assert.ok(parsed.skills.length >= 5, 'Should extract multiple skills');
  assert.ok(parsed.skills.includes('Python'));
  assert.ok(parsed.completenessScore >= 80, 'Completeness score should be >= 80');
});

test('2. ProfileStore manages candidate profiles and variant adaptation', async () => {
  const mockStorage = createMockStorage();
  const profileStore = new ProfileStore(mockStorage);
  await profileStore.initialize();

  const profile = await profileStore.getProfile();
  assert.ok(profile, 'Profile should exist');
  assert.equal(profile.activeVariant, 'general');

  // Test updating candidate profile
  await profileStore.updateProfile({
    personal: { fullName: 'Devon Vance', email: 'devon@vance.io' }
  });

  const updated = await profileStore.getProfile();
  assert.equal(updated.personal.fullName, 'Devon Vance');
});

test('3. OpportunityDiscoveryEngine indexes and filters opportunities', async () => {
  const mockStorage = createMockStorage();
  const discovery = new OpportunityDiscoveryEngine(mockStorage);
  await discovery.initialize();

  const allOpps = await discovery.getOpportunities();
  assert.ok(allOpps.length >= 3, 'Should have seeded opportunities');

  const jobsOnly = await discovery.getOpportunities({ category: 'job' });
  assert.ok(jobsOnly.every(o => o.category === 'job'));

  const searched = await discovery.getOpportunities({ query: 'Stanford' });
  assert.ok(searched.some(o => o.institution === 'Stanford University' || o.title.includes('Stanford')));
});

test('4. MatchingEngine computes deterministic and semantic fit scores', async () => {
  const engine = new MatchingEngine();
  const opportunity = {
    title: 'Senior AI Engineer',
    requirements: {
      minimumDegree: 'Bachelor',
      requiredGpa: 3.5,
      skills: ['Python', 'Distributed Systems', 'PyTorch']
    }
  };

  const candidateProfile = {
    education: [{ degree: 'Bachelor of Science in Computer Science', gpa: 3.8 }],
    skills: ['Python', 'Distributed Systems', 'PyTorch', 'Docker']
  };

  const match = engine.evaluateMatch(opportunity, candidateProfile);

  assert.equal(match.eligible, true);
  assert.ok(match.score >= 85, 'Match score should be high for matching skills and degree');
  assert.ok(match.breakdown.skillFit.matchedSkills.includes('Python'));
});

test('5. TailoringEngine re-orders projects and DocumentGenerator creates cover letters', async () => {
  const tailoring = new TailoringEngine();
  const docGen = new DocumentGenerator();

  const opportunity = {
    title: 'Distributed Agent Architect',
    company: 'Anthropic',
    requirements: { skills: ['Agent Systems', 'Python'] }
  };

  const candidateProfile = {
    personal: { fullName: 'Alex Mercer' },
    projects: [
      { name: 'Generic Blog', technologies: ['CSS', 'HTML'] },
      { name: 'Agent Systems Platform', technologies: ['Agent Systems', 'Python'] }
    ],
    skills: ['Agent Systems', 'Python', 'CSS']
  };

  const tailored = tailoring.tailorProfile(candidateProfile, opportunity);
  assert.equal(tailored.projects[0].name, 'Agent Systems Platform', 'Top matching project must be ranked first');

  const coverLetter = docGen.generateCoverLetter(opportunity, tailored);
  assert.ok(coverLetter.text.includes('Anthropic'));
  assert.ok(coverLetter.text.includes('Alex Mercer'));
  assert.ok(coverLetter.text.includes('Distributed Agent Architect'));
});

test('6. FormIntelligence and AutofillService classify DOM fields and build fill plans', async () => {
  const formIntel = new FormIntelligence();
  const autofill = new AutofillService();

  const mockDomFields = [
    { id: 'first_name', name: 'first_name', type: 'text', label: 'First Name', value: '' },
    { id: 'email_input', name: 'user_email', type: 'email', label: 'Email Address', value: '' },
    { id: 'resume_upload', name: 'resume_file', type: 'file', label: 'Upload Resume / CV', value: '' }
  ];

  const candidateProfile = {
    personal: { firstName: 'Alex', lastName: 'Mercer', email: 'alex@mercer.io' }
  };

  const mappings = formIntel.mapFormFields(mockDomFields, candidateProfile);
  assert.equal(mappings.length, 3);
  assert.equal(mappings.find(m => m.fieldKey === 'firstName')?.proposedValue, 'Alex');
  assert.equal(mappings.find(m => m.fieldKey === 'email')?.proposedValue, 'alex@mercer.io');

  const fillPlan = autofill.generateFillPlan(mappings, candidateProfile);
  assert.ok(fillPlan.fillActions.length >= 2);
});

test('7. ApprovalGuard enforces mandatory human approval tokens before submission', () => {
  const guard = new ApprovalGuard();
  const card = guard.createReviewCard({
    workflowId: 'wf_1234',
    opportunityTitle: 'Staff Engineer',
    companyOrInstitution: 'Anthropic',
    filledFields: [{ label: 'Full Name', value: 'Alex Mercer' }]
  });

  assert.ok(card.id);
  assert.equal(card.status, 'AWAITING_REVIEW');

  // Verify that submission without approval is rejected
  assert.equal(guard.verifyAndConsumeToken('fake_token', 'wf_1234'), false);

  // User grants approval
  const approved = guard.grantApproval(card.id, { confirmedDeclarations: ['dec_0'] });
  assert.ok(approved.token);

  // Token verification succeeds once and is consumed
  const isValidFirstTime = guard.verifyAndConsumeToken(approved.token, 'wf_1234');
  assert.equal(isValidFirstTime, true);

  // Second replay attempt fails
  const isReplayValid = guard.verifyAndConsumeToken(approved.token, 'wf_1234');
  assert.equal(isReplayValid, false);
});

test('8. SubmissionVerifier detects confirmations and extracts reference IDs', () => {
  const verifier = new SubmissionVerifier();

  const confirmationPage = 'Thank you for applying! Your application reference number is #ANT-99482. We will contact you soon.';
  const verdict = verifier.verifySubmission(confirmationPage, 'https://jobs.anthropic.com/thank-you');

  assert.equal(verdict.verdict, SUBMISSION_VERDICT.CONFIRMED);
  assert.equal(verdict.confirmationId, 'ANT-99482');

  const errorPage = 'Please correct the errors below before submitting: field is required.';
  const failVerdict = verifier.verifySubmission(errorPage, 'https://jobs.anthropic.com/apply');
  assert.equal(failVerdict.verdict, SUBMISSION_VERDICT.FAILED);
});

test('9. TrackerStore records Kanban states and computes real-time analytics', async () => {
  const mockStorage = createMockStorage();
  const tracker = new TrackerStore(mockStorage);
  await tracker.initialize();

  const newApp = await tracker.addApplication({
    title: 'Research Scientist',
    company: 'DeepMind',
    matchScore: 94,
    status: TRACKER_STATUSES.SUBMITTED
  });

  assert.ok(newApp.id);
  assert.equal(newApp.status, 'submitted');

  await tracker.updateStatus(newApp.id, TRACKER_STATUSES.INTERVIEW, 'Interview round scheduled');
  const updatedApp = await tracker.getApplication(newApp.id);
  assert.equal(updatedApp.status, 'interview');

  const metrics = await tracker.getMetrics();
  assert.ok(metrics.total >= 1);
  assert.ok(metrics.interview >= 1);
});

test('10. InterviewPrepAssistant and FollowUpAssistant generate role-tailored assets', () => {
  const interviewPrep = new InterviewPrepAssistant();
  const followup = new FollowUpAssistant();

  const brief = interviewPrep.generateBriefing(
    { title: 'AI Systems Architect', company: 'Google DeepMind', requirements: { skills: ['System Design', 'PyTorch'] } },
    { skills: ['System Design', 'PyTorch', 'Kubernetes'], projects: [{ name: 'ATRIA Engine' }] }
  );

  assert.ok(brief.technicalQuestions.length > 0);
  assert.ok(brief.behavioralQuestions.length > 0);
  assert.ok(brief.questionsToAskInterviewers.length > 0);

  const email = followup.generateEmail('thank_you', {
    candidateName: 'Alex Mercer',
    roleTitle: 'AI Systems Architect',
    company: 'Google DeepMind',
    recipientName: 'Dr. Sarah Connor'
  });

  assert.ok(email.subject.includes('AI Systems Architect'));
  assert.ok(email.body.includes('Dr. Sarah Connor'));
  assert.ok(email.body.includes('Alex Mercer'));
});

test('11. ApplicationEngine facade orchestrates all operations end-to-end', async () => {
  const mockStorage = createMockStorage();
  const appEngine = new ApplicationEngine({ storage: mockStorage });
  await appEngine.initialize();

  const dashboard = await appEngine.getDashboardSummary();
  assert.ok(dashboard);
  assert.ok(dashboard.totalOpportunities >= 3);

  // Workflow initialization
  const workflow = await appEngine.startApplicationWorkflow({
    opportunityId: 'opp_anthropic_ai_eng'
  });

  assert.ok(workflow.id);
  assert.equal(workflow.state, WORKFLOW_STATES.OPPORTUNITY_SELECTED);
});
