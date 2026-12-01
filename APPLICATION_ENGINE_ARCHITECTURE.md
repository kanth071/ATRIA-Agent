# ATRIA APPLICATION ENGINE: ARCHITECTURE SPECIFICATION
**Autonomous Career, Education & Opportunity Automation Engine for ATRIA**
*Version: 1.0.0 — Production Specification*

---

## 1. Executive Architectural Overview

The **ATRIA Application Engine** is a specialized, autonomous intelligence layer designed to eliminate the repetitive friction of job applications, internships, research fellowships, scholarships, and university admissions. 

Rather than duplicating browser automation, DOM inspection, navigation, or action execution, the Application Engine **integrates directly with ATRIA's existing General Task Engine**. ATRIA's core browser agent (`Agent` in `src/agent/agent.js` and `background.js`) serves as the physical execution substrate, while the Application Engine provides the domain reasoning, data management, semantic form mapping, tailored document generation, human-in-the-loop approval gating, and lifecycle tracking.

```
+-----------------------------------------------------------------------------------+
|                                  ATRIA PLATFORM                                   |
|                                                                                   |
|  +-------------------------------------+   +------------------------------------+  |
|  |     General Task Engine (Existing)  |   |   ATRIA APPLICATION ENGINE (New)   |  |
|  |  - Autonomous Browser Controller    |   |  - Resume Parsing & Intelligence   |  |
|  |  - DOM Reader & AX Tree Inspector   |   |  - Reusable Candidate Profile      |  |
|  |  - CDP Client & Action Dispatcher   |   |  - Opportunity Discovery Engine    |  |
|  |  - Tab Registry & Multi-Tab Control |   |  - Eligibility & AI Matcher        |  |
|  |  - Vision & Multi-Provider LLMs     |   |  - Resume Tailoring & Cover Letters|  |
|  |  - Permissions & Consequential Guard|   |  - Semantic Form Field Intelligence|  |
|  |  - Loop & Failure Recovery Engine   |   |  - Application Workflow Manager    |  |
|  |  - WebSocket / Run UI Streaming     |   |  - Human Approval & Evidence Verify|  |
|  |                                     |   |  - Application Lifecycle Tracker   |  |
|  +------------------^------------------+   +------------------^-----------------+  |
|                     |                                         |                    |
|                     +--------------------+--------------------+                    |
|                                          |                                         |
|                   +----------------------v----------------------+                  |
|                   |       Task Engine Integration Bridge        |                  |
|                   |  - Application Execution Tasks (JSON-RPC)   |                  |
|                   |  - Candidate Data Grounding                 |                  |
|                   |  - Real-Time Action & Observation Streaming |                  |
|                   |  - Step-Level Approval Enforcer             |                  |
|                   +---------------------------------------------+                  |
+-----------------------------------------------------------------------------------+
```

---

## 2. Integration Contract With Existing General Task Engine

The Application Engine adheres to the strict architectural boundary: **zero duplicated browser automation**. All interactions with the web flow through ATRIA's existing browser runtime.

### 2.1 Communication Protocol: Task Engine Bridge
The `TaskEngineBridge` transforms high-level application lifecycle states into structured task execution instructions executed by `agent.processMessage()` / `launchDetachedRun()`:

```json
{
  "taskType": "application_workflow",
  "applicationId": "app_982f1b82",
  "stage": "INSPECTING_FORM",
  "targetUrl": "https://jobs.lever.co/company/ai-engineer",
  "tabId": 142091,
  "profileScope": {
    "candidateId": "profile_main",
    "fieldsAllowed": ["personal", "education", "experience", "links", "skills"]
  },
  "documentsAttached": [
    { "type": "resume", "filename": "Alex_Rivera_AI_Resume.pdf", "dataUrl": "data:application/pdf;base64,..." }
  ],
  "approvalRequiredBeforeAction": {
    "submit": true,
    "legalConsent": true
  },
  "expectedOutcomes": [
    "form_fields_enumerated",
    "field_mapping_calculated",
    "autofill_staged",
    "awaiting_user_approval"
  ]
}
```

### 2.2 Event & Observation Streaming
The existing agent emits updates via `publishUpdate(type, data)` (`step`, `tool_call`, `observation`, `thought`). The Application Engine listens to these native events and updates the application state machine:
- Tool call `click_ax` on submit button -> intercepted by `ApprovalGuard`.
- DOM inspection -> forwarded to `FormIntelligence` for semantic field extraction.
- Submission post-condition -> processed by `SubmissionVerifier`.

---

## 3. Subsystem Architecture

### 3.1 Module 1: Resume Upload & Extraction Engine (`resume-parser.js`)
- **Supported Formats**: PDF, DOCX, DOC, TXT.
- **Parsing Strategy**: 
  1. Lightweight pure-text tokenizer.
  2. Integrated `pdfjs` client for deep textual & layout extraction.
  3. Structural heuristic classifier (identifies sections: Personal, Education, Work Experience, Projects, Skills, Certifications, Publications).
  4. LLM-assisted normalization (converts dates to ISO, calculates duration, standardizes degree titles, categorizes technical skills).
  5. Deterministic validation (zero hallucinations; missing info flagged with low confidence).

### 3.2 Module 2: Reusable Candidate Profile Store (`profile-store.js`)
- Independent from single resume files.
- Supports **multiple targeted profile variants**:
  - `ai_ml`: Focus on PyTorch, Transformers, Computer Vision, Publications.
  - `software_engineering`: Focus on Systems, Go, TypeScript, Distributed Systems.
  - `research`: Focus on Academic Labs, Papers, Grants, Methodologies.
  - `admissions`: Focus on GPA, Transcripts, Recommendations, Extracurriculars.
- Verifiable by user with change audit logs.

### 3.3 Module 3: Opportunity Discovery Engine (`opportunity-discovery.js`)
- Supports Jobs, Internships, Research Fellowships, Scholarships, University Admissions.
- Connectors:
  - Official Career Portals (Greenhouse, Lever, Workday, SmartRecruiters).
  - Open Networks (LinkedIn, Indeed, Wellfound).
  - Academic & Research Labs (University pages, National Lab fellowships).
- De-duplication using URL normalization, title similarity, and company fuzzy hashing.

### 3.4 Module 4: Eligibility & AI Matcher (`matching-engine.js`)
- **Two-Tier Evaluation**:
  - *Tier 1 (Deterministic Hard Checks)*: Minimum degree required, graduation year range, GPA cutoff, work authorization, location/remote constraints, application deadline expiration.
  - *Tier 2 (AI Semantic Fit)*: Skill overlap, project relevance, domain depth.
- **Outputs**:
  - Match Score (0–100%)
  - Eligibility Status: `ELIGIBLE`, `POTENTIALLY_ELIGIBLE`, `INELIGIBLE`, `INSUFFICIENT_DATA`.
  - Explanations of matched vs missing requirements.

### 3.5 Module 5: Resume Tailoring & Document Generator (`tailoring-engine.js`, `document-generator.js`)
- Generates opportunity-tailored resumes reordering projects and highlighting relevant competencies.
- Generates tailored cover letters, motivation letters, and answers to standard application prompts ("Why join?", "Describe a difficult technical challenge").
- **Strict Anti-Hallucination Policy**: Only uses verified factual claims from the candidate profile.

### 3.6 Module 6: Application Workflow Engine (`workflow-manager.js`)
Finite State Machine governing application automation:
```
DISCOVERED -> SAVED -> ELIGIBILITY_CHECKED -> PREPARING -> READY_FOR_AUTOMATION
      |
      v
NAVIGATING -> INSPECTING_FORM -> MAPPING_FIELDS -> FILLING_FORM -> VALIDATING
      |
      v
AWAITING_USER_REVIEW -> AWAITING_APPROVAL -> SUBMISSION_APPROVED
      |
      v
SUBMITTING -> VERIFYING -> SUBMITTED (or SUBMISSION_UNCONFIRMED / FAILED)
```

### 3.7 Module 7: Form Field Intelligence & Autofill (`form-intelligence.js`, `autofill-service.js`)
- Semantic classification of form elements using DOM attributes, ARIA roles, label relationships, and surrounding context.
- Handles text inputs, selects, radios, checkboxes, datepickers, file attachments, and multi-page flows.
- Non-destructive: will not overwrite existing user inputs without confirmation.

### 3.8 Module 8: Application Review & Mandatory User Approval (`approval-guard.js`)
- Hard cryptographic gate: Browser agent is prevented from executing the final submit action until the user verifies the review card and clicks "Approve & Submit".
- Prohibits accepting legal declarations or demographic consents without user confirmation.

### 3.9 Module 9: Submission Verification (`submission-verifier.js`)
- Detects confirmation messages, reference numbers, and post-submission DOM state.
- Captures screenshot evidence and persists submission metadata.

### 3.10 Module 10: Application Tracker & Analytics (`tracker-store.js`)
- Kanban board columns: `Applied`, `In Review`, `Interview`, `Offer`, `Rejected`.
- Timeline tracking, deadline calendar, search, filter, and CSV/JSON export.

### 3.11 Module 11: Interview Prep & Recruiter Follow-up (`interview-prep.js`, `followup-assistant.js`)
- Contextual mock interview questions, technical briefs, company research summaries.
- Follow-up email drafts, thank-you notes, status check templates.

---

## 4. UI/UX Architecture (`applications.html`, `applications.js`, `applications.css`)

Inspired by modern frosted dark-glass design:
1. **Pipeline Agent Flow Visualizer**: Research Agent -> Analysis Agent -> Writing Agent -> Decision Agent with animated glowing neon paths.
2. **Interactive Kanban Board**: Drag & drop application cards with status badges and deadline countdowns.
3. **Circular Match Gauge**: Real-time animated score (0-100%).
4. **Resume & Profile Workspace**: Side-by-side verification editor.
5. **Autofill Inspector Modal**: Real-time view of fields detected, mapped, and filled during browser runs.

---

## 5. Security, Privacy & Data Isolation

- **Local Storage Isolation**: All resume texts, profiles, and drafts reside in Chrome's encrypted `storage.local` sandbox.
- **Credential Safety**: User credentials or resumes are never dispatched to unauthorized origins.
- **Zero Third-Party Scraping Relays**: Direct local execution via ATRIA browser agent.
