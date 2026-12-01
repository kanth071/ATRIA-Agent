# ATRIA Architecture

**ATRIA** is a dual-browser (Chrome MV3 and Firefox MV2/MV3) autonomous browser agent and Instant Application Automation extension built modularly around a persistent service worker/background coordinator, an Application Engine layer, page-scoped content scripts, a deterministic security/permission gate, and a side-panel workspace UI.

## High-Level Layers

1. **Side Panel, Applications Dashboard & Settings UI** (`src/chrome/src/ui/` / `src/firefox/src/ui/`)
   - `sidepanel.html` & `sidepanel.js`: Primary chat/task UI supporting Ask, Act, and Dev modes, streaming updates, file/image/PDF attachments, slash commands, model picker, and task history.
   - `applications.html`, `applications.js`, & `applications.css`: Instant Application Automation dashboard, Resume Intelligence & Candidate Profile Editor, live 12-stage execution progress tracker, mandatory 1-click Human Approval review modal, and persistent Kanban Application Tracker.
   - `workspace-panel.js`: State and safe DOM controller for `#live-activity-drawer` (task goal, execution plan checklist, task tabs, recent `action_telemetry`, error/recovery feed, Pause/Resume/Stop/Retry/Clear controls) and `#research-workspace-panel` (collected sources, access status, research gaps, Export Markdown, Print/PDF export).
   - `settings.html` & `providers.html`: Configuration for budgets, permissions, persistent user memory, skills, privacy redaction, and LLM providers.

2. **Background Service Worker** (`src/chrome/src/background.js`)
   - Hosts the singleton `Agent`, `ProviderManager`, and `ApplicationEngine` instances.
   - Handles runtime messaging (`chat`, `pause_run`, `resume_run`, `abort`, `app_*` application engine workflows, `get_research_workspace`, `export_research_report`, `get_task_tabs`, `get_session_memory`, `clear_session_memory`, `agent_run_state`), detached run journaling, CDP attachment, and offscreen PDF extraction.

3. **Autonomous Agent Core** (`src/chrome/src/agent/`)
   - `agent.js`: Orchestrates planning, tool dispatch, verification guards, cooperative pause/resume (`pause`, `resume`, `_waitIfPaused`), loop detection, error recovery, and completion auditing.
   - `tools.js`: Defines mode/tier tool schemas (`getToolsForMode`) and system prompts.
   - `action-telemetry.js`: Structured error taxonomy (`ACTION_ERROR_CODES`, `classifyToolError`) and secret-free telemetry (`summarizeToolOutcome`).
   - `tab-manager.js`: Task-scoped multi-tab registry (`TaskTabRegistry`) tracking `primaryTabId`, `createdByTask`, `authorized`, and `activeTaskTabId` while protecting unrelated user tabs.
   - `document-intelligence.js` & `pdf-extraction.js`: Reconstructs PDF line/table layouts, preserves page numbers, deduplicates full-page outlines (`buildStructuredDocumentOutline`), extracts reference candidates, and maintains chunked indexing (`DocumentChunkIndex`).
   - `research-mode.js` & `report-export.js`: Normalizes academic sources (`ResearchWorkspaceStore`), compares methodologies/datasets/metrics/gaps, and generates Markdown and print-ready HTML reports.
   - `developer-mode.js`: Parses GitHub repository URLs (`parseGithubRepoUrl`), infers stack/dependencies/setup commands from manifests (`detectStackFromManifests`), and guides read-first Dev workflows (`DEVELOPER_WORKFLOW_APPENDIX`).
   - `session-memory.js` & `user-memory.js`: Strictly separates temporary per-tab task memory (`SessionMemoryStore`, cleared on conversation reset/tab cleanup) from persistent cross-session user memory (`user-memory.js`), with sensitive-value filtering in both.
   - `permission-gate.js`: Deterministic capability × origin policy engine, upload/action confirmation cards, and `UNTRUSTED_CONTENT_TOOLS` wrapping.

4. **Instant Application Automation Engine** (`src/chrome/src/applications/` / `src/firefox/src/applications/`)
   - `application-engine.js` & `workflow-manager.js`: Coordinates the 12-stage instant application pipeline (`reading_url` → `opening_page` → `extracting_reqs` → `retrieving_profile` → `matching_candidate` → `inspecting_form` → `mapping_fields` → `generating_answers` → `uploading_resume` → `filling_fields` → `validating_fields` → `preparing_review`).
   - `resume-parser.js` & `profile-store.js`: Extracts structured personal, education, experience, project, and skill data from PDF/DOCX/TXT resumes and persists original documents + verified candidate facts in `chrome.storage.local` with provenance tracking.
   - `form-intelligence.js`, `autofill-service.js`, & `answer-generator.js`: Classifies DOM form fields semantically, generates grounded answers strictly from verified candidate facts (zero fabrication), executes live React/Vue-compatible DOM filling with `DataTransfer` binary resume attachment in the foreground tab.
   - `approval-guard.js`, `submission-verifier.js`, & `tracker-store.js`: Enforces single-use human approval tokens prior to final submission, verifies confirmation receipts, and persists submitted applications to the Kanban tracker.

5. **Content Scripts & Offscreen Document** (`src/chrome/src/content/`, `src/chrome/src/offscreen/`)
   - `content.js`: DOM accessibility tree serializer, full-page document outline extractor (`extract_document_outline`), ref-bound click/type/select/scroll handlers, and visual cursor overlay.
   - `offscreen/pdf-offscreen.js`: Vendored PDF.js execution in an isolated offscreen host after SSRF and response-address checks.

---

For deeper component details, see [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md) and [APPLICATION_ENGINE_ARCHITECTURE.md](APPLICATION_ENGINE_ARCHITECTURE.md).
