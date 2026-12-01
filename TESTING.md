# ATRIA Testing Guide & Verified Results

See [TESTING_PLAN.md](TESTING_PLAN.md) for the test matrix strategy. Below are the exact verification suites run against the final built extension (`v47.1.1`) and observed results:

## 1. Core Unit Test Suite
```bash
node test/run.js
```
- **Observed Result**: `2560 passed, 0 failed (2560 total)` (covers chrome/firefox parity, tool schemas, permission gates, planner guards, adapters, vision/audio/PDF checks, memory stores, and UI rendering).

## 2. Milestone Unit Test Suites
```bash
node --test test/milestone2-automation.mjs test/milestone3-4-5.mjs test/milestone6-developer.mjs test/milestone7-8-9.mjs
```
- **Observed Result**: `20 passed, 0 failed` across 20 tests:
  - Action telemetry & `refresh_page` permission/batch classification (`test/milestone2-automation.mjs`)
  - Task-scoped `TaskTabRegistry` isolation, PDF/DOM document intelligence, and 9-section Markdown/HTML research report generation (`test/milestone3-4-5.mjs`)
  - Developer GitHub repo parsing, stack detection, and `inspect_github_repo` policy classification (`test/milestone6-developer.mjs`)
  - Cooperative Pause/Resume & Abort waiter cleanup, Session vs. Persistent memory separation & secret filtering, `workspace-panel.js` XSS/URL sanitization & state controller, provider defaults without hardcoded keys, HTTP 429 retry classification, and Chrome/Firefox pure module parity (`test/milestone7-8-9.mjs`)

## 3. Prompt-Injection Security Corpus
```bash
node test/security/injection-corpus.mjs
```
- **Observed Result**: `62/62 checks passed` (`27 payloads × 2 builds` + classification, parity, and sealed page context).

## 4. PDF Reading & Offscreen Security Tests
```bash
node test/pdf-read.mjs
```
- **Observed Result**: `11 PDF read tests passed, 0 failed`.

## 5. Side Panel Markdown & Link Safety Tests
```bash
npm.cmd run test:markdown
```
- **Observed Result**: `104 passed, 0 failed`.

## 6. Provider Catalog & Unpacked Build Packaging Tests
```bash
npm.cmd run test:provider-catalog
node --test test/build-unpacked.mjs
node scripts/build-unpacked.mjs --browser all
```
- **Observed Result**: `provider catalog integration tests passed`; `4 passed, 0 failed` (`test/build-unpacked.mjs`); clean unpacked outputs in `build/chrome/` and `build/firefox/`.

## 7. Real MV3 Unpacked Extension Playwright Test (`build/chrome/`)
```bash
node test/quality/browser-agent-mv3.mjs
```
- **Observed Result**: `{"passed":true,"stepsExecuted":8,"submissions":1,"researchSources":2}` (exit code `0`) — verifies zero-key sidepanel onboarding/drawers (`#live-activity-drawer`, `#research-workspace-panel`), form fill & submit on a local fixture, cooperative Pause/Resume RPC mid-run, research workspace source recording/comparison/export, and session memory endpoints against a local loopback OpenAI-compatible mock server.

> **Note on `test:settings-pages:ui`**: Chrome settings, providers, and permissions checks passed (`PASS chrome: settings, providers and permissions pages`), while Firefox browser launch skipped/failed due to the local environment missing Playwright's Firefox binary (`chromium` installed only).
