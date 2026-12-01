# Implementation Roadmap — ATRIA Transformation

All milestones reuse existing ATRIA modules (`src/chrome/src/` and shared pure modules mirrored to `src/firefox/src/` where parity tests apply), preserve Manifest V3 compatibility, and maintain existing security and `test/run.js` invariants.

---

## Milestone 1: Audit & Baseline Build (Completed)
- Inspect repository layout, `manifest.json`, `background.js`, `agent.js`, `tools.js`, `planner.js`, `pdf-tools.js`, `providers/manager.js`, `ui/sidepanel.*`, and `scripts/build-unpacked.mjs`.
- Install devDependencies (`npm ci`) and Playwright Chromium.
- Run baseline build (`node scripts/build-unpacked.mjs --browser chrome`) and baseline tests (`test/run.js`, `test/security/injection-corpus.mjs`, `test/pdf-read.mjs`, `test/build-unpacked.mjs`).
- Author `PROJECT_ARCHITECTURE.md`, `FEATURE_AUDIT.md`, `IMPLEMENTATION_ROADMAP.md`, and `TESTING_PLAN.md`.

## Milestone 2: Stabilize Browser Automation & Action Verification
- Add explicit `refresh_page` tool (`reload` with wait-for-complete and URL verification) and structured navigation/action failure categorization (`timeout`, `blocked_url`, `not_found`, `stale_ref`, `navigation_failed`).
- Strengthen action verification telemetry (URL change, DOM/AX delta, error/recovery tracking) emitted as structured `agent_update` events for the UI and plan tracker.
- Ensure `test/run.js` exhaustiveness and Chrome/Firefox parity remain green.

## Milestone 3: Advanced Task-Scoped Multi-Tab Control
- Create `src/chrome/src/agent/tab-manager.js` (and mirror pure/registry logic to `src/firefox/`).
- Add safe, task-authorized multi-tab tools (`list_tabs`, `open_tab`, `switch_tab`, `read_tab`, `close_tab`) with strict rules:
  - Track `taskCreatedTabIds` per task/conversation.
  - `close_tab` refuses closing user-owned tabs unless the user explicitly authorized it or the tab was created by the current task.
  - `open_tab` / `switch_tab` / `read_tab` enforce `validateFetchUrl` + `permission-gate.js` host checks and wrap all tab content via `_wrapUntrusted()`.
  - Maintain per-tab context summaries (`tabContextMap`) for cross-tab synthesis and comparison.

## Milestone 4: Full-Page Reading & PDF Document Intelligence
- Create `src/chrome/src/agent/document-intelligence.js` (pure helpers mirrored for parity/testing) and enhance `src/chrome/src/content/content.js`, `src/chrome/src/agent/read-page-window.js`, and `src/chrome/src/agent/pdf-extraction.js`:
  - **HTML Full-Page Structure:** Extract heading outline (`h1`–`h6`), section hierarchy, normalized sections, duplicate-paragraph/chrome filtering, expandable `<details>`/`aria-expanded` awareness, lazy-load scroll helper, and honest completeness/missing-section reporting (`coverageRatio`, `missingSections`).
  - **PDF Intelligence:** Preserve page numbers cleanly, reconstruct table-like rows/columns using PDF.js text-item coordinates (`transform` x/y clustering), extract `References` / section headings, and build an in-memory chunked BM25/keyword retriever (`search_document`) so long PDFs and long pages can be queried selectively without silent truncation or context overflow.
  - Separate raw extracted facts (`extracted`) from AI synthesis in tool responses and prompts.

## Milestone 5: Dedicated Research Mode & Report Generation
- Create `src/chrome/src/agent/research-mode.js` and `src/chrome/src/agent/report-export.js`.
- Add academic/technical site adapters in `adapters.js` for Google Scholar, arXiv, IEEE Xplore, Springer, ScienceDirect, ResearchGate (accessible content only), and PubMed.
- Add structured research tools (`research_record_source`, `research_compare_sources`, `research_export_report`) and `/research` slash-command + mode support:
  - Normalized paper record schema (title, authors, year, venue, url, problem, methodology, dataset, architecture, setup, metrics, results, limitations, futureWork, citations/page refs, missingEvidence).
  - Evidence-bound comparison matrices & gap analysis.
  - Exportable structured reports (9 required sections) to **Markdown** (`.md`) and **PDF** (clean print-to-PDF HTML viewer / downloadable report).

## Milestone 6: Dedicated Developer Mode & General-Purpose Workflows
- Enhance `/dev` mode (`tools.js`, `adapters.js`, `src/chrome/src/agent/developer-mode.js`):
  - Enrich GitHub repository adapter & structured repo inspection helper (README, file tree, language/framework detection, dependency manifests, setup steps, architecture overview).
  - Support programming error investigation, framework/API comparison, and strict read-vs-execute confirmation boundaries.
- Tune `auto-mode.js` and `planner.js` so Research, Developer, and General Assistant tasks route naturally without forcing research workflows onto everyday tasks.

## Milestone 7: Live Agent Activity UI, Execution Controls & Research Workspace
- Enhance `src/chrome/src/ui/sidepanel.html`, `src/chrome/src/ui/sidepanel.js`, and `src/chrome/styles/sidepanel.css`:
  - **Live Task Activity Panel:** Collapsible live status bar & drawer showing current task, plan checklist (completed/active/pending steps), active tab & current website, live/completed/pending actions, error log, recovery attempts, and status badge (`running`, `paused`, `waiting_permission`, `completed`, `stopped`, `error`).
  - **Execution Controls:** Wire **Pause**, **Resume**, **Stop**, **Retry**, **Clear Task**, and **New Task** cleanly to `background.js` / `agent.js` cooperative boundary checkpoints.
  - **Research Workspace Drawer/Tab:** View captured sources, paper summaries, comparison tables, evidence links, and export Markdown / PDF reports directly from the side panel.

## Milestone 8: Memory, Context Management & Model Provider Improvements
- Enhance `src/chrome/src/agent/user-memory.js` and `src/chrome/src/agent/session-memory.js`:
  - Separate **Session/Task Memory** (visited sources, extracted summaries, cross-tab notes, reusable task summaries) from **Persistent User-Approved Memory**.
  - Add inspection, edit, delete, clear, and disable controls in UI/Settings.
- Audit and polish provider setup (`providers/manager.js`, `ui/providers.html` / `ui/settings.js`) for Gemini, OpenAI, Anthropic, Groq, OpenRouter, custom OpenAI-compatible endpoints, free-tier indicator notes, rate-limit backoff UX, and zero-key UI loading.

## Milestone 9: Security Hardening & Comprehensive Automated Test Suite
- Extend `permission-gate.js`, `guard-policy.js`, `UNTRUSTED_CONTENT_TOOLS`, and `test/run.js` parity/exhaustiveness checks for all new tools.
- Add automated unit & MV3 browser integration tests covering all 18 test requirements in Section 14 (extension install, side panel load, provider config, NL tasks, navigation, click/type, scroll, full-page extraction, PDF extraction, multi-tab, research workflow, developer workflow, cancellation/pause/resume, error recovery, sensitive-action confirmation, prompt injection, long-running tasks, production build).

## Milestone 10: Final Build, Verification & Documentation Suite
- Run full relevant test suites and `node scripts/build-unpacked.mjs --browser chrome` (and Firefox parity checks).
- Write/update final root documentation: `README.md`, `ARCHITECTURE.md`, `FEATURES.md`, `SETUP.md`, `MODEL_CONFIGURATION.md`, `SECURITY.md`, `TESTING.md`, and `CHANGELOG.md`.
- Verify `build/chrome/` manifest, assets, permissions, and Chrome `Load unpacked` readiness.
