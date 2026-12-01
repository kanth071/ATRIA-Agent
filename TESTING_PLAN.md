# Testing Plan — ATRIA Browser Agent

**Test Framework:** Node.js native test runner (`node --test`), `test/run.js` custom runner, `test/security/injection-corpus.mjs`, and Playwright Chromium MV3 extension integration tests (`test/quality/*-mv3.mjs`).

---

## 1. Existing Regression Suites (Must Stay Green)
- `node test/run.js` — 2,560+ pure-logic, parity, guard, adapter, PDF, and agent loop tests.
- `node test/security/injection-corpus.mjs` — 62 prompt-injection & `_wrapUntrusted` boundary tests across Chrome and Firefox.
- `node test/pdf-read.mjs` — PDF extraction, SSRF, cookie scoping, and PDF.js compat tests.
- `node --test test/build-unpacked.mjs` — Build safety and unpacked Chrome/Firefox generation.
- `npm run test:markdown` & `npm run test:provider-catalog` — Output sanitizer and provider catalog validation.

---

## 2. Coverage Matrix for Section 14 Acceptance Tests

| # | Requirement | Planned Automated Test Coverage |
|---|---|---|
| 1 | **Extension installation** | Playwright persistent context loads `build/chrome/` unpacked extension without manifest or service-worker startup errors. |
| 2 | **Side panel loading** | Playwright opens `src/ui/sidepanel.html`, verifies zero-key UI readiness, mode buttons, provider picker, and live activity controls. |
| 3 | **Provider configuration** | Unit + UI tests for saving/loading Gemini, OpenAI, Anthropic, Groq, OpenRouter, and custom OpenAI-compatible configs without exposing secrets to content scripts. |
| 4 | **Natural-language task handling** | Mocked LLM agent loop tests verifying plan generation, tool selection, execution, and `done` summary across Ask, Act, Research, and Dev requests. |
| 5 | **Website navigation** | MV3 Playwright tests against local test server verifying `navigate`, `go_back`, `go_forward`, `refresh_page`, and navigation-error recovery. |
| 6 | **Clicking and typing** | MV3 Playwright tests verifying `click_ax`, `type_ax`, `set_field`, `set_checked`, and post-action verification. |
| 7 | **Scrolling** | MV3 Playwright tests verifying `scroll` and lazy-loaded / long-page scroll traversal. |
| 8 | **Full-page extraction** | Unit + MV3 tests verifying hierarchical sections, duplicate filtering, pagination/continuation, and honest missing-section reporting. |
| 9 | **PDF extraction** | Unit + PDF.js tests verifying multi-page extraction, page numbers, coordinate-based table reconstruction, chunked document search (`search_document`), and non-truncation guarantees. |
| 10 | **Multi-tab navigation** | Unit + MV3 tests verifying `open_tab`, `list_tabs`, `switch_tab`, `read_tab`, `close_tab`, task-owned tab tracking, and refusal to close unauthorized user tabs. |
| 11 | **Research workflows** | Unit + mocked-LLM + MV3 tests covering Google Scholar/arXiv fixture extraction, paper schema population, cross-paper comparison, gap detection, evidence URLs, and Markdown/PDF report export. |
| 12 | **Developer workflows** | Unit + fixture tests covering GitHub repository fixture analysis (README, directory tree, dependencies, setup), error-investigation flow, and read-vs-execute safety. |
| 13 | **Task cancellation & Pause/Resume** | Unit + UI tests verifying cooperative `pause`, `resume`, `stop` (`abort`), `retry`, and `clear` at tool/model boundaries. |
| 14 | **Recovery from errors** | Unit tests verifying retry on transient HTTP/rate-limit errors, stale `ref_id` recovery, navigation failure recovery, and max-step/timeout caps. |
| 15 | **Sensitive-action confirmation** | Unit + `permission-gate` tests verifying payment/submit/delete/close-user-tab/execute_js prompts and denial behavior. |
| 16 | **Prompt injection resistance** | `test/security/injection-corpus.mjs` + new multi-tab/PDF/research/GitHub untrusted boundary tests verifying malicious page text cannot hijack system instructions or tool permissions. |
| 17 | **Long-running tasks** | Unit tests verifying plan step tracking, context compaction/chunk retrieval, loop detection, and step/time limits. |
| 18 | **Production build** | `node scripts/build-unpacked.mjs --browser chrome` + manifest/asset integrity test verifying `build/chrome/` loads cleanly with zero missing files. |

---

## 3. Verification Discipline
- Every milestone must run `node --check` on modified JS modules, relevant unit/integration tests, `node test/run.js`, `node test/security/injection-corpus.mjs`, and `node scripts/build-unpacked.mjs --browser chrome`.
- Features are only marked complete after post-edit test verification passes.
