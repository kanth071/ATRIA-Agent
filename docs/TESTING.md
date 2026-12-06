# ATRIA Testing Guide (`docs/TESTING.md`)

## Automated Test Suites
Run the core ATRIA Career Engine, Security, and Recovery test suites:

```bash
node --test test/applications-production.test.mjs
node test/instant-application-engine.test.mjs
node test/application-engine.test.mjs
node test/failure-recovery.mjs
node test/milestone7-8-9.mjs
```

## Suite Coverage
- `test/applications-production.test.mjs`: `TrackerStore` empty initialization, duplicate URL detection, 13-state transition validation, `ApprovalGuard` post-approval edit hash invalidation, `PortalAdapterRegistry` SSRF & CAPTCHA/MFA gate detection, `NotificationsStore`, clean `CandidateProfileStore`, and `ApplicationEngine` data export/deletion.
- `test/instant-application-engine.test.mjs`: End-to-end 12-stage instant application pipeline, mandatory approval token gate, submission verification, and cross-session memory reuse.
- `test/application-engine.test.mjs`: Resume parsing, profile variants, opportunity discovery, match scoring, tailoring, form intelligence, tracker analytics, interview prep, and follow-up generation.
- `test/failure-recovery.mjs`: Dual-target (Chrome & Firefox) agent recovery grants, retry isolation, and steering authority.
- `test/milestone7-8-9.mjs`: Cooperative pause/resume, session memory secret-blocking, and provider defaults.
