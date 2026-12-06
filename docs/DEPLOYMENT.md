# ATRIA Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

## 1. Build & Package Extension Artifacts
```bash
npm ci
node scripts/build-unpacked.mjs --browser all
```
- **Chrome MV3 unpacked output**: `build/chrome/` -> load via `chrome://extensions/` -> *Load unpacked*.
- **Firefox MV3 unpacked output**: `build/firefox/` -> load via `about:debugging#/runtime/this-firefox` -> *Load Temporary Add-on* (`manifest.json`).
- **Store ZIP packaging**: `node scripts/build-zip.mjs`.

## 2. External Services & Required Credentials
ATRIA runs client-side in Chrome/Firefox (`chrome.storage.local`) and connects to user-configured LLM providers:
- **Gemini**: User API key in **Settings > Providers > Gemini**.
- **OpenAI / Anthropic / Groq / OpenRouter**: User API key in **Settings > Providers**.
- **Local Models (Ollama / LM Studio / WebGPU)**: Optional local endpoint (`http://localhost:11434`).
- **Optional Multi-Tenant SaaS Backend (Future)**: If deploying a hosted SaaS sync backend outside the extension, provision HTTPS reverse proxy, PostgreSQL (for user profiles/tracker), encrypted object storage (S3/GCS for resumes), and OAuth/JWT session management.

## 3. Health Checks, Logging & Rollback
- **Build & Test Gate**: Run `node --test test/applications-production.test.mjs && node test/instant-application-engine.test.mjs && node test/application-engine.test.mjs && node test/failure-recovery.mjs`.
- **Rollback**: Revert to the previous tagged commit on `main` and re-run `node scripts/build-unpacked.mjs --browser all`.
