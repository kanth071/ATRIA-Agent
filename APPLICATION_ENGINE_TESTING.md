# ATRIA APPLICATION ENGINE: TESTING & VERIFICATION PLAN

---

## 1. Testing Philosophy
The Application Engine must maintain **100% reliability, zero factual fabrication, and robust fault-tolerance**. Testing is divided into three layers:
1. **Unit Tests**: Verify isolated module logic (resume parsing, deterministic matching, cover letter generation, workflow transitions).
2. **Integration Tests**: Verify the `TaskEngineBridge` properly translates application tasks into ATRIA `Agent` commands without breaking existing browser automation.
3. **End-to-End Simulation**: Run a complete synthetic job application flow on a mocked application page (inspect -> map -> autofill -> approve -> submit -> verify evidence).

---

## 2. Test Suites & Coverage Targets

| Module / Component | Target Test Coverage | Verification Method |
| :--- | :--- | :--- |
| `types.js` | 100% | Enum validation, state transition matrix |
| `resume-parser.js` | >= 95% | PDF, DOCX, TXT fixture extraction |
| `profile-store.js` | >= 95% | Variant isolation, CRUD, persistence |
| `opportunity-discovery.js` | >= 90% | Search filtering, duplicate detection |
| `matching-engine.js` | 100% | Hard cutoff tests, score calculations |
| `tailoring-engine.js` | >= 95% | Fact preservation, diff verification |
| `document-generator.js` | >= 95% | Word limit enforcement, no-hallucination |
| `workflow-manager.js` | 100% | State transitions, pause/resume/cancel |
| `form-intelligence.js` | >= 95% | Semantic element mapping accuracy |
| `autofill-service.js` | >= 90% | Non-destructive fill, multi-page forms |
| `approval-guard.js` | 100% | Cryptographic submission block test |
| `submission-verifier.js`| 100% | Confirmation vs failure vs unconfirmed |
| `tracker-store.js` | >= 95% | Kanban status changes, metric aggregation |
| `task-engine-bridge.js` | 100% | ATRIA `Agent` integration contract |

---

## 3. Mock Environments & Safety Safeguards
- **Zero Real-World Submissions**: Automated tests NEVER submit real applications to live third-party employers or portals.
- **Mock Application Portal Fixture**: A local HTML/DOM fixture (`test/fixtures/mock-application-portal.html`) containing:
  - Text fields (`Full Name`, `Email`, `Phone`, `Current Company`).
  - Dropdowns (`Degree`, `Years of Experience`, `Sponsorship Required`).
  - Multi-line textareas (`Cover Letter`, `Why do you want to join?`).
  - Radio groups (`Work Authorization`).
  - File input (`Resume Upload`).
  - Terms checkbox (`I certify information is true`).
  - Final Submit button (`submit-application`).

---

## 4. Test Execution Commands
- Single test suite: `node --test test/application-engine.test.mjs`
- Core quality suite: `node test/quality/browser-agent-mv3.mjs`
- Complete system suite: `node test/run.js` (Must maintain 2,560+ passing tests with 0 failures)
