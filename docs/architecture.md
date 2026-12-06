# ATRIA System Architecture (`docs/ARCHITECTURE.md`)

## Overview
ATRIA (**Autonomous Career Intelligence Platform**) combines a dual-target MV3 browser agent (`src/chrome/` and `src/firefox/`) with a deterministic career automation engine (`src/chrome/src/applications/`).

## Core Modules
1. **Background Orchestrator (`src/background.js`)**: Routes UI messages, manages live-apply tab locking (`liveApplyActiveTabs`), executes sub-150ms deterministic form autofill & resume attachment (`autoAttachResumeToTab`), and coordinates `Agent` runs.
2. **Autonomous Browser Agent (`src/agent/agent.js`)**: Executes CDP/DOM/Vision actions (`act` mode), handles multi-tab `target="_blank"` redirects (`_redirectTargetBlankClick`), and enforces failure recovery & provider failover.
3. **Application Engine (`src/applications/application-engine.js`)**:
   - `ResumeParser` + `pdfjs` (`vendor/pdfjs/pdf.mjs`): Extracts structured candidate data from PDF/DOCX/TXT.
   - `CandidateProfileStore`: Persists verified candidate profile and original resume binary.
   - `PortalAdapterRegistry` (`portal-adapters.js`): Identifies Greenhouse, Lever, Workday, Indeed, LinkedIn, Google Forms, Adzuna, and custom portals; enforces SSRF/URL validation and gate detection.
   - `FormIntelligence` & `AutofillService`: Resolves `aria-labelledby`, Google Forms headings, listboxes, radiogroups, and standard inputs.
   - `ApprovalGuard`: Enforces payload-hash-bound, single-use human approval before final submission.
   - `TrackerStore`: 13-state lifecycle state machine (`SAVED` -> `DRAFT` -> `READY_FOR_REVIEW` -> `AWAITING_APPROVAL` -> `SUBMITTED` / `SUBMISSION_UNCONFIRMED` -> `IN_REVIEW` -> `ASSESSMENT` -> `INTERVIEW` -> `OFFER` / `REJECTED` / `WITHDRAWN` / `FAILED`), duplicate URL detection, and real persisted analytics.
   - `NotificationsStore`: Persistent execution alerts and reminders.
4. **Unified UI (`src/ui/applications.html`, `applications.js`, `sidepanel.html`, `sidepanel.js`)**:
   - 10 workspaces: Dashboard, Agent Pipeline, Applications (Kanban), Candidate Profile, Discover Jobs, Interview Studio, Live Browser Monitor, Application Review Center, Notifications, and Settings & Privacy.
