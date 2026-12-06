# ATRIA Security & Privacy Architecture (`docs/SECURITY.md`)

## 1. Data Protection & Isolation
- **Local-First Storage**: Candidate profiles, original resume binaries, tracked applications, and notifications are stored locally in `chrome.storage.local` isolated to the user's browser profile.
- **No Hardcoded Credentials**: API keys are never bundled in extension source; users configure provider keys in Extension Settings.
- **Export & Deletion**: Users can export all stored career data as JSON (`app_export_data`) or permanently delete all local profiles, resumes, tracker records, and notifications (`app_delete_data`) from **Settings**.

## 2. Automation & Portal Safety
- **Mandatory Human Approval Gate (`ApprovalGuard`)**: No automated final submission executes without explicit human approval. Approval tokens are single-use, time-bounded (15-minute TTL), and bound to a deterministic `payloadHash` — editing any field or attachment invalidates the approval token.
- **SSRF & URL Validation (`PortalAdapterRegistry.validateExternalUrl`)**: Rejects non-HTTP(S) protocols (`javascript:`, `file:`, `data:`) and private/metadata IP ranges (`127.0.0.1`, `169.254.*`, `10.*`, `192.168.*`, `172.16-31.*`).
- **Sensitive Field Protection (`FormIntelligence`)**: SSN, EEO demographic fields (race, gender, disability, veteran status), and criminal history fields are flagged sensitive and never auto-filled from guesses.
- **CAPTCHA, MFA & Login Gates**: `PortalAdapterRegistry.detectGateConditions` detects CAPTCHA/MFA/login walls and pauses execution for human completion; ATRIA never attempts to bypass anti-bot or authentication checks.
- **Prompt Injection Defense**: External job descriptions and webpage text are treated strictly as untrusted data and escaped (`escapeHtml`) before UI rendering.
