# ATRIA APPLICATION ENGINE: IMPLEMENTATION PLAN
**Phased Engineering Roadmap & Milestone Delivery**

---

## Roadmap Overview

The Application Engine is engineered in 16 discrete, testable phases. At every phase, integration with the existing ATRIA task engine and existing UI/backend patterns is maintained.

```
[Phase 1] Architecture & Integration Specs       (COMPLETED)
     │
[Phase 2] Data Models, Enums & Storage Layer      (IN PROGRESS)
     │
[Phase 3] Resume Parser & Intelligence Engine
     │
[Phase 4] Reusable Candidate Profile Store
     │
[Phase 5] Opportunity Discovery & Scraping Connectors
     │
[Phase 6] Eligibility & AI Matching Engine
     │
[Phase 7] Resume Tailoring & Cover Letter Generator
     │
[Phase 8] Task Engine Integration Bridge
     │
[Phase 9] Form Field Intelligence & Semantic Mapper
     │
[Phase 10] Autofill & Document Attachment Service
     │
[Phase 11] Application Workflow State Machine
     │
[Phase 12] Review Card & Mandatory User Approval Guard
     │
[Phase 13] Submission Verification & Evidence Capture
     │
[Phase 14] Application Tracker & Kanban Dashboard UI
     │
[Phase 15] Interview Preparation & Recruiter Follow-Up
     │
[Phase 16] End-to-End Test Suite & Parity Validation
```

---

## Detailed Milestone Deliverables

### Phase 1: Architectural Foundation & Specifications
- `APPLICATION_ENGINE_ARCHITECTURE.md`
- `APPLICATION_ENGINE_PLAN.md`
- `APPLICATION_ENGINE_TODO.md`
- `APPLICATION_ENGINE_TESTING.md`
- `APPLICATION_ENGINE_API.md`

### Phase 2: Core Data Types & Store Subsystem
- `src/chrome/src/applications/types.js` (and Firefox parity)
  - Application Categories: Jobs, Internships, Research Fellowships, Scholarships, University Admissions.
  - Lifecycle Statuses: Discovered, Saved, Preparing, Ready, Submitted, Interview, Offer, Rejected.
  - Workflow States: 20-state finite automaton.
  - Data schemas for CandidateProfile, Opportunity, MatchResult, Document, WorkflowStep.

### Phase 3: Resume Intelligence & Extraction Engine
- `src/chrome/src/applications/resume-parser.js`
  - Integration with existing `pdfjs` and `document-intelligence.js`.
  - Section classifier: personal details, education, work experience, projects, skills, publications.
  - Anti-hallucination validation with extraction confidence metrics.

### Phase 4: Reusable Candidate Profile Store
- `src/chrome/src/applications/profile-store.js`
  - Profile variant management (AI/ML, Software Development, Research, Academic Admissions).
  - Version history, manual editing, and validation checks.

### Phase 5: Opportunity Discovery Engine
- `src/chrome/src/applications/opportunity-discovery.js`
  - Source connectors: Greenhouse, Lever, Workday, LinkedIn, Indeed, Academic Fellowships, Scholarships.
  - Search filters (keywords, company, location, remote, deadline, category).
  - Deduplication via URL and title/org hashing.

### Phase 6: Eligibility & AI Matching Engine
- `src/chrome/src/applications/matching-engine.js`
  - Deterministic qualification checking (degrees, graduation dates, GPA, location restrictions).
  - LLM requirement analysis (skill coverage, experience depth, domain alignment).
  - Match score (0–100%) with explainable breakdown.

### Phase 7: Document Tailoring Engine
- `src/chrome/src/applications/tailoring-engine.js`
- `src/chrome/src/applications/document-generator.js`
  - Opportunity-specific resume reordering.
  - Personalized cover letters and custom application prompt answers.
  - Zero factual fabrication policy.

### Phase 8: Task Engine Integration Bridge
- `src/chrome/src/applications/task-engine-bridge.js`
  - Bridge connecting Application Engine to ATRIA's `Agent` (`src/agent/agent.js`).
  - Converts application steps into ATRIA agent instructions.
  - Subscribes to execution updates and dispatches observation events.

### Phase 9: Form Field Intelligence & Semantic Mapper
- `src/chrome/src/applications/form-intelligence.js`
  - Maps DOM inputs/selects/radios/files to candidate profile properties.
  - Confidence scoring and ambiguous field flagging.

### Phase 10: Autofill & Document Attachment Service
- `src/chrome/src/applications/autofill-service.js`
  - Non-destructive input population.
  - Multi-step / multi-page form traversal.
  - File upload control binding for resumes and transcripts.

### Phase 11: Application Workflow Engine
- `src/chrome/src/applications/workflow-manager.js`
  - State machine coordination with pause, resume, cancel, and recovery support.
  - Step history logging and failure recovery.

### Phase 12: Review Card & Mandatory User Approval Guard
- `src/chrome/src/applications/approval-guard.js`
  - Pre-submission review screen.
  - Blocks automated submission until explicit user confirmation.
  - Prevents automated acceptance of legal consents without verification.

### Phase 13: Submission Verification & Evidence Engine
- `src/chrome/src/applications/submission-verifier.js`
  - Post-submission DOM verification.
  - Reference number extraction and confirmation screenshot capture.

### Phase 14: Application Tracker & Dashboard UI
- `src/chrome/src/ui/applications.html`
- `src/chrome/src/ui/applications.css`
- `src/chrome/src/ui/applications.js`
  - Frosted dark-glass dashboard with neon gradient accents.
  - Pipeline Agent Flow (Research -> Analysis -> Writing -> Decision).
  - Kanban Board with drag-and-drop status transitions.
  - Circular Match Gauge and Document Library.

### Phase 15: Interview Preparation & Email Follow-Up
- `src/chrome/src/applications/interview-prep.js`
- `src/chrome/src/applications/followup-assistant.js`
  - Mock interview question generator based on role and candidate profile.
  - Recruiter communication and thank-you note drafting.

### Phase 16: Verification & Test Automation
- `test/application-engine.test.mjs`
  - Unit tests for all 15 modules.
  - End-to-end integration test with mock job portal.
  - Zero regression on existing 2,560 tests in `test/run.js`.
