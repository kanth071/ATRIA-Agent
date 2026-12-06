# ATRIA Production Readiness Audit (`docs/PRODUCTION_AUDIT.md`)

**Date:** 2026-12-06  
**Scope:** Full reconnaissance of the ATRIA Autonomous Career Intelligence Platform (`src/chrome/`, `src/firefox/`, `src/chrome/src/applications/`, `src/chrome/src/agent/`, `src/chrome/src/ui/`, `test/`, `scripts/`).

---

## 1. Current Architecture

ATRIA is a dual-target (Chrome MV3 & Firefox MV3) browser extension platform built with vanilla ES Modules (`"type": "module"` in `package.json`), `esbuild`, `playwright`, and `pdfjs` (`vendor/pdfjs/pdf.mjs`):

- **Background Service Worker (`src/chrome/src/background.js`)**:
  - Central message router (`handleMessage`), tab/window lifecycle manager, Side Panel presence controller (`sidepanel-presence.js`), LLM `ProviderManager` (`src/providers/manager.js`), `Agent` execution engine (`src/agent/agent.js`), and `ApplicationEngine` singleton (`src/applications/application-engine.js`).
- **Autonomous Browser Agent (`src/chrome/src/agent/`)**:
  - CDP/DOM/Vision execution loop (`agent.js`), accessibility tree inspection, cooperative pause/resume, failure recovery (`failure-recovery.js`), prompt-injection & social/toolbar guards, and multi-provider LLM routing (`gemini`, `openai`, `anthropic`, `groq`, `openrouter`, `atria_cloud`, `ollama`).
- **Application Automation Engine (`src/chrome/src/applications/`)**:
  - `application-engine.js`: Facade coordinating all career modules.
  - `resume-parser.js`: Text segmentation & regex/heuristic extraction of personal info, education, experience, projects, skills, certifications, publications.
  - `profile-store.js`: `chrome.storage.local` persistence (`CandidateProfileStore`) + original resume file storage (`storeOriginalResume`).
  - `workflow-manager.js`: 12-stage Instant Application pipeline (`reading_url` through `awaiting_human_approval`) + live DOM inspection/fill injection.
  - `form-intelligence.js`, `autofill-service.js`, `answer-generator.js`: Semantic field matching, sensitive-field flagging (EEO/SSN), and grounded answer drafting.
  - `approval-guard.js`, `submission-verifier.js`: Mandatory human approval token gate and submission confirmation detection.
  - `tracker-store.js`, `opportunity-discovery.js`, `matching-engine.js`, `tailoring-engine.js`, `document-generator.js`, `interview-prep.js`, `followup-assistant.js`, `task-engine-bridge.js`.
- **Frontend UI (`src/chrome/src/ui/`)**:
  - `sidepanel.html` / `sidepanel.js`: Real-time Side Panel chat, live `"Browsing for you..."` narration, and `⚡ Apply` quick trigger.
  - `applications.html` / `applications.js` / `applications.css`: Full-page ATRIA Application Engine dashboard, Kanban tracker, resume manager, opportunities, interview prep, and approval modal.
  - `settings.html` / `settings.js`, `traces.html` / `traces.js`, `history.html` / `history.js`: Provider configuration, execution trace inspector, and conversation history.

---

## 2. Feature Classification Matrix

| Module / Feature | Classification | Evidence & Notes |
|---|---|---|
| Dual-Target Extension Build (`scripts/build-unpacked.mjs`) | **Fully implemented and verified** | Builds `build/chrome/` and `build/firefox/` cleanly; verified via `node scripts/build-unpacked.mjs --browser all`. |
| Side Panel Live Browser Agent (`agent.js`, `sidepanel.js`) | **Fully implemented and verified** | Real CDP/DOM clicks, typing, scrolling, navigation recovery, failure recovery (`58/58` tests passing). |
| PDF Resume Text Extraction (`applications.js`, `resume-parser.js`) | **Partially implemented -> Fixed** | Previously imported nonexistent `vendor/pdfjs/index.mjs`; fixed to `vendor/pdfjs/pdf.mjs` with line reconstruction. DOCX binary ZIP parsing still needs client-side XML extraction or structured fallback. |
| Candidate Profile Store (`profile-store.js`) | **Partially implemented** | Persists to `chrome.storage.local`, preserves original resume, supports editing. Needs multi-resume version management, conflict detection, audit trail, and JSON export/delete controls. |
| Instant Application Pipeline (`workflow-manager.js`) | **Partially implemented** | Deterministic DOM inspection/filling works for standard forms and Google Forms (`aria-labelledby`, `[role="listbox"]`, `[role="radiogroup"]`). Needs modular Portal Adapters (Greenhouse, Lever, Workday, Indeed, LinkedIn, Custom) and version-bound approval invalidation. |
| Application Tracker (`tracker-store.js`) | **Mock/Seeded -> Needs hardening** | Previously seeded fake sample applications (`_seedInitialData()`) on empty store and lacked full lifecycle states (`SAVED`, `DRAFT`, `READY_FOR_REVIEW`, `AWAITING_APPROVAL`, `SUBMISSION_UNCONFIRMED`, `ASSESSMENT`, `WITHDRAWN`, `FAILED`) and state-machine transition validation. |
| Opportunity Discovery (`opportunity-discovery.js`) | **Mock implementation** | `_getSeedOpportunities()` returns hardcoded listings; needs verified-vs-recommended distinction, duplicate/expired detection, remote/location/skills/experience/deadline filters. |
| Interview Prep (`interview-prep.js`) | **Partially implemented** | Generates grounded questions/STAR outlines; needs explicit separation of verified vs generated practice questions, answer evaluation, and prep plan generation. |
| Application Review Center (`applications.html`) | **Frontend only / Modal** | Currently a modal (`approvalModal`) rather than a dedicated Review Center workspace with editable responses, validation report, and approval invalidation on edits. |
| Live Browser Monitor & Notifications | **Not implemented** | No dedicated Live Browser Monitor view in `applications.html` or persistent Notifications center for execution alerts/deadlines. |
| Account, Security & Privacy Workspace | **Partially implemented** | Extension runs client-side with `chrome.storage.local`, prompt-injection guards, and `ApprovalGuard`; lacks centralized Privacy & Security controls (data export, resume/history deletion, retention controls) inside ATRIA Application Engine. |

---

## 3. Critical Defects, Security & Performance Findings

### Critical Defects
1. **Seeded Fake Data in Production Stores**: `TrackerStore._seedInitialData()` and `OpportunityDiscoveryEngine._getSeedOpportunities()` inject hardcoded mock records into empty stores, violating zero-fabrication rules.
2. **Incomplete Lifecycle State Machine**: `TRACKER_STATUSES` only defines 6 states instead of the full 13-state lifecycle (`SAVED` -> `DRAFT` -> `READY_FOR_REVIEW` -> `AWAITING_APPROVAL` -> `SUBMITTED` / `SUBMISSION_UNCONFIRMED` -> `IN_REVIEW` -> `ASSESSMENT` -> `INTERVIEW` -> `OFFER` / `REJECTED` / `WITHDRAWN` / `FAILED`), with no transition guard.
3. **Approval Not Invalidated on Post-Approval Edits**: `ApprovalGuard` issues a token per `reviewId`, but editing screening answers or candidate fields in Review Center does not invalidate prior approval hashes.
4. **Provider Failover Hazard (Fixed)**: `agent.js` previously mutated `const provider` (`Assignment to constant variable`) and failed over to unconfigured `ollama`.

### Security & Privacy Findings
1. **Untrusted DOM / Job Description Content**: Job descriptions and form labels from external pages must be treated strictly as untrusted data and sanitized before rendering (`escapeHtml`) or passing into LLM prompts.
2. **Sensitive Field Protection**: `FormIntelligence` flags `ssn`, `race`, `gender`, `disability`, `veteran`, `criminal` as sensitive; must guarantee zero auto-fill without explicit user entry.
3. **File Upload Validation**: `ResumeParser.validate()` checks extension & 15MB limit; must also verify MIME/magic bytes (`%PDF`, `PK` for DOCX, UTF-8 text) before storage.
4. **No Server-Side Auth / Multi-Tenant Backend**: ATRIA currently runs as a local-first browser extension (`chrome.storage.local`) with no remote SaaS backend database (Postgres/Redis). Local user data is isolated per browser profile; remote multi-user auth/DB requires external backend deployment (documented in `docs/DEPLOYMENT.md`).

### Performance Issues
1. **Unnecessary LLM Calls on Direct Forms**: Calling multi-turn vision/LLM loops for standard form fields adds 5–20s latency per form and risks provider rate limits. Deterministic `FormIntelligence` + `autoAttachResumeToTab` fills standard forms in `<150ms` with zero LLM calls.
2. **Parallel Dashboard Data Loading**: `applications.js` should batch/parallelize storage reads and avoid redundant re-renders.

---

## 4. Priority Levels & Implementation Sequence

- **P0 (Core Reliability & Data Integrity)**:
  - Remove fake seed records from `TrackerStore`; implement full 13-state lifecycle & transition validator + duplicate URL detection.
  - Upgrade `ApprovalGuard` with payload-hash binding so any edit invalidates approval.
  - Build modular `portal-adapters.js` (Greenhouse, Lever, Workday, Indeed, LinkedIn, Google Forms, Custom) with CAPTCHA/MFA/login detection.
  - Add execution logging (`executionId`, stage timings, structured sanitized logs) & `notifications-store.js`.
- **P1 (UI Architecture & Workspaces)**:
  - Upgrade `applications.html` / `applications.js` / `applications.css` to the full 10-module navigation architecture:
    - Core: `Dashboard`, `Agent Pipeline`, `Applications`, `Candidate Profile`, `Discover Jobs`, `Interview Studio`
    - Execution: `Live Browser Monitor`, `Application Review Center`, `Notifications`
    - Account: `Settings & Privacy` (export, delete, retention, provider/security status)
  - Real metrics derived strictly from persisted `TrackerStore` & `ProfileStore` (no hardcoded percentages).
- **P2 (Verification & Documentation)**:
  - Automated Unit, Integration, Security, and E2E tests (`test/applications-production.test.mjs`).
  - Complete documentation suite: `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/TESTING.md`, `docs/USER_GUIDE.md`.
