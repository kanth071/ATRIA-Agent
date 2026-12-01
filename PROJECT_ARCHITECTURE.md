# Project Architecture — ATRIA Browser Agent

**Baseline Version:** `47.1.1` (Chrome Manifest V3 + Firefox Manifest V2 parity repository)  
**License:** `GPL-3.0-or-later`  
**Extension Entry / Build Output:**
- Source: `src/chrome/` (Manifest V3) and `src/firefox/` (Manifest V2)
- Unpacked Development/Production Build (`node scripts/build-unpacked.mjs --browser chrome` / `npm run build:chrome`): `build/chrome/`
- Release Packaging (`npm run build:zip`): `dist/`

---

## 1. High-Level System Architecture

ATRIA is an open-source vanilla ES-module browser extension (zero framework runtime required in `src/chrome/`) that embeds an autonomous AI agent inside Chrome's Side Panel (`chrome.sidePanel`), backed by a Manifest V3 Service Worker (`src/chrome/src/background.js`), an Offscreen Document (`src/chrome/src/offscreen/offscreen.html`), Chrome DevTools Protocol (`src/chrome/src/cdp/cdp-client.js`), and injected content scripts (`src/chrome/src/content/*`).

```
┌──────────────────────────────────────────────────────────────────────┐
│ Side Panel & Extension Pages (src/chrome/src/ui/)                    │
│  sidepanel.html / sidepanel.js  ·  settings.html  ·  providers.html  │
│  history.html  ·  permissions.html  ·  pdf-handler.html  ·  traces   │
└──────────────┬───────────────────────────────────────────────────────┘
               │ chrome.runtime.sendMessage (chat_start, continue_start,
               │ abort, steer, plan_response, permission_response, etc.)
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│ MV3 Service Worker (src/chrome/src/background.js)                    │
│  • Message routing, detached run ownership, RunUiJournal reconnect   │
│  • Agent Core (src/chrome/src/agent/agent.js)                        │
│    ├─ Tools & Prompts (tools.js, vision-tools.js, browser-batch.js)  │
│    ├─ Mode Routing & Planning (auto-mode.js, planner.js)             │
│    ├─ Security & Guards (permission-gate.js, guard-policy.js,        │
│    │   credential-fields.js, rich-text-toolbar-guard.js)             │
│    ├─ Extraction & Reading (pdf-tools.js, read-page-window.js,       │
│    │   read-completeness.js, page-read-coverage.js)                  │
│    ├─ Site Adapters & Skills (adapters.js, cms-adapters.js, skills.js│
│    ├─ Memory & Persistence (user-memory.js, memcode-recall.js,       │
│    │   conversation-persistence.js, steering-journal.js)             │
│    └─ Verification & Recovery (completion-runtime.js,                │
│        completion-verifier.js, failure-recovery.js, loop-detector.js)│
│  • LLM Providers (src/chrome/src/providers/manager.js + adapters)    │
│  • Network & Downloads (src/chrome/src/network/network-tools.js)     │
│  • CDP Client (src/chrome/src/cdp/cdp-client.js)                     │
│  • Traces & Telemetry (src/chrome/src/trace/*)                       │
└──────┬──────────────────────────────────┬────────────────────────────┘
       │ chrome.scripting / tabs / CDP    │ Offscreen messages
       ▼                                  ▼
┌──────────────────────────────┐  ┌────────────────────────────────────┐
│ Content Scripts (all_urls)   │  │ Offscreen Document (offscreen.js)  │
│  • page-monitor.js           │  │  • pdf-extraction-host.js (PDF.js) │
│  • accessibility-tree.js     │  │  • Localhost proxy / WebGPU / D1   │
│  • content.js                │  │  • Tab recorder & audio playback   │
│  • agent-visual-indicator.js │  │  • Offline RAG / Wikipedia Xapian  │
│  • redaction-regions.js      │  │  • Cloud bridge WebSocket          │
└──────────────────────────────┘  └────────────────────────────────────┘
```

---

## 2. Manifest V3 Permissions & Security Model

Defined in `src/chrome/manifest.json`:
- **Permissions:** `sidePanel`, `activeTab`, `contextMenus`, `tabs`, `tabGroups`, `scripting`, `storage`, `identity`, `cookies`, `notifications`, `webNavigation`, `webRequest`, `debugger`, `downloads`, `alarms`, `unlimitedStorage`, `offscreen`, `privateNetworkAccess`, `tabCapture`, `clipboardWrite`, `clipboardRead`, `search`.
- **Host Permissions:** `<all_urls>`, `http://localhost/*`, `http://127.0.0.1/*`, `http://*/*`.
- **MIME Handler:** `application/pdf` -> `src/ui/pdf-handler.html` (embedded PDF viewer).
- **Four Defense Layers** (documented in `docs/prompt-injection-defense.md`):
  1. **Untrusted-content wrapping:** `agent.js` `_wrapUntrusted()` seals page-derived tool outputs in nonce-delimited `<untrusted_page_content id="...">...</untrusted_page_content>` blocks with breakout stripping; exhaustively enforced via `UNTRUSTED_CONTENT_TOOLS` in `permission-gate.js` and `test/run.js`.
  2. **System-prompt contract:** Explicit data-vs-instruction boundaries in `tools.js` (`SYSTEM_PROMPT_*`) and `planner.js` (`PLANNER_SYSTEM_PROMPT`).
  3. **Deterministic Capability × Origin gate:** `permission-gate.js` maps consequential tools (`navigate`, `click`, `type`, `execute_js`, `dev_patch`, `network_write`, `download`, `upload`, `window`, `schedule`) to `(capability, host)` grants without LLM involvement.
  4. **Output sanitizer:** `ui/markdown-link.js` & `ui/markdown-render.js` sanitize HTML/links/images before rendering.

---

## 3. Agent Modes, Tiers, and Execution Loop

1. **Modes (`ask` | `act` | `dev`, or `auto`):**
   - **Ask:** Read-only tools (`get_accessibility_tree`, `read_page`, `read_pdf`, `extract_data`, `fetch_url`, `research_url`, `scroll`, `calculate`, etc.).
   - **Act:** Full browser interaction (`click_ax`, `type_ax`, `set_field`, `set_checked`, `navigate`, `browser_batch`, `upload_file`, `download_files`, `schedule_task`, etc.) plus Vision coordinate mode (`click_at`, `scroll_at`, etc.) when enabled for image-capable models.
   - **Dev:** Mid/Full Act tools plus `read_page_source`, `inspect_element_styles`, `inject_css`, `remove_injected_css`, `patch_element`, `revert_patch`, `execute_js`, `read_console`, `inspect_network_requests`, `inspect_event_listeners`, `highlight_element`.
   - **Auto Mode (`auto-mode.js`):** Routes turns to `ask`, `act`, or `dev` based solely on user request wording (never page content), with `request_action_mode` handoff support.
2. **Provider Tiers (`compact` | `mid` | `full`):** Controls tool-surface size independently from mode.
3. **Detached Background Execution (`RunUiJournal` + `agent.js`):**
   - Side panel dispatches `chat_start` / `continue_start` and listens for journaled `agent_update` events so panel close/reopen does not drop running tasks.
   - Supports mid-run **Stop** (`abort`), **Steer** (`SteeringJournal`), **Plan-before-Act** (`planner.js`), **Loop Detection** (`loop-detector.js`), **Page Feedback Monitoring** (`page-feedback.js`), and **Completion Verification** (`completion-runtime.js`).

---

## 4. Planned Architectural Extensions (Milestones 2–9)

To transform ATRIA into a complete, user-friendly personal AI browser agent without breaking existing invariants (`test/run.js` exhaustiveness, Chrome/Firefox parity, `_wrapUntrusted` boundaries):

1. **Task-Scoped Multi-Tab Engine (`src/chrome/src/agent/tab-manager.js`):**
   - Expose safe, task-authorized multi-tab tools (`list_tabs`, `open_tab`, `switch_tab`, `read_tab`, `close_tab`) gated via `permission-gate.js` and `UNTRUSTED_CONTENT_TOOLS`.
   - Track task-created tabs separately from user-owned tabs so the agent only closes tabs it created unless explicitly authorized.
2. **Complete Document & PDF Intelligence (`src/chrome/src/agent/document-intelligence.js`, enhanced `pdf-extraction.js` & `read-page-window.js`):**
   - Structured full-page DOM extraction (headings hierarchy, section chunking, duplicate-section detection, lazy-scroll progress, completeness metadata).
   - Enhanced PDF.js extraction preserving page numbers, layout-aware table extraction heuristics, chunked indexing/retrieval (`search_document` / `read_pdf` section retrieval) for long PDFs without silent truncation.
3. **Dedicated Research Mode & Workspace (`src/chrome/src/agent/research-mode.js`, `src/chrome/src/agent/report-export.js`):**
   - Structured academic & technical research pipeline for Google Scholar, arXiv, IEEE Xplore, Springer, ScienceDirect, ResearchGate (where accessible), PubMed, and open repositories.
   - Normalized paper extraction schema, evidence/source-URL/page tracking, comparative matrix builder, research-gap analysis, Markdown export, and printable HTML-to-PDF export.
   - Side-panel Research Workspace view for extracted sources, summaries, comparison tables, and one-click export.
4. **Dedicated Developer Mode & General Assistant Enhancements (`src/chrome/src/agent/developer-mode.js`, enhanced `adapters.js`):**
   - Structured GitHub repository inspection, dependency/architecture summary, error investigation, and read-vs-execute safety boundaries.
   - Intent-aware planning/execution adaptation for everyday assistant workflows without forcing research overhead.
5. **Live Agent Activity, Execution Controls & Memory (`src/chrome/src/ui/sidepanel.js`, `src/chrome/src/agent/agent.js`, `src/chrome/src/agent/user-memory.js`):**
   - True **Pause / Resume / Stop / Retry / Clear / New Task** controls wired into the agent loop checkpointing.
   - Live Activity Drawer/Strip showing current task, plan steps (completed/active/pending), active tab & URL, recent actions, errors, and recovery attempts.
   - Inspectable/editable/clearable session vs. persistent user-approved memory controls.
