<p align="center">
  <img src="assets/logo-mark.png" alt="ATRIA logo" width="92">
</p>

<h1 align="center">ATRIA</h1>

<p align="center">
  <strong>Intelligence, Beyond Boundaries.</strong> Autonomous browser agent &amp; Instant Application Automation Engine with multi-provider LLM support.
</p>

<p align="center">
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="PROJECT_ARCHITECTURE.md">Project Architecture</a> ·
  <a href="APPLICATION_ENGINE_ARCHITECTURE.md">Application Engine</a> ·
  <a href="FEATURES.md">Features</a> ·
  <a href="SETUP.md">Setup</a> ·
  <a href="TESTING.md">Testing</a> ·
  <a href="LICENSE">GPL-3.0-or-later</a>
</p>

---

**ATRIA** is a Chrome (Manifest V3) and Firefox autonomous AI browser agent built inside the browser Side Panel. It understands pages, runs multi-step browser tasks in real time, extracts structured PDF & research reports, automates career/scholarship/fellowship applications end to end with a mandatory human approval gate, and connects seamlessly to Gemini, Groq, OpenRouter, Anthropic, OpenAI, Ollama, LM Studio, llama.cpp, or WebGPU local models.

---

## Core Capabilities

### 1. Instant Application Automation Engine
ATRIA automates multi-portal applications in real time on your visible browser tab:
1. **Upload Resume Once**: Extracts personal details, skills, education, work experience, and projects from PDF/DOCX/TXT into a persistent client-side candidate profile (`chrome.storage.local`).
2. **Paste Job URL or Use Active Tab**: Opens or focuses the target portal in the foreground tab.
3. **12-Stage Real-Time Pipeline**: Reads job requirements, matches candidate credentials without fabrication (zero hallucination), inspects dynamic SPA forms (`Greenhouse`, `Lever`, `Workday`, `LinkedIn`, company portals), generates role-grounded answers, attaches your binary resume via `DataTransfer`, and visibly populates form fields with emerald green highlights.
4. **Human-in-the-Loop Approval Gate**: Halts before final submission with a review card and confirmation checkbox. Only upon explicit user approval does ATRIA submit and log the confirmation receipt to the Application Kanban Tracker.

### 2. Autonomous Browser Agent Modes
| Mode | Capabilities |
| ---- | ------------ |
| **Ask** | Read-only page comprehension, structured PDF extraction, document outlines, and Q&A. |
| **Act** | Full autonomous DOM & vision interaction (`click`, `type`, `navigate`, `browser_batch`, file upload/download, task-scoped tabs). |
| **Dev** | Page source inspection, computed styles, console & network tracing, event listener inspection, and reversible edits. |

### 3. Research Workspace & Document Intelligence
- Structured PDF & full-page layout reconstruction preserving page numbers and tables.
- Multi-source academic/technical synthesis (`ResearchWorkspaceStore`) with Markdown and print/PDF report export.
- Cooperative task pause, resume, steer, retry, and live activity drawer (`workspace-panel.js`).

### 4. Deterministic Security & Permission Layer
- Every page-derived tool output is wrapped in nonce-delimited `<untrusted_page_content>` blocks.
- Consequential actions (`navigate`, `click`, `type`, `execute_js`, `upload`, `download`, `network_write`, `schedule`) enforce deterministic capability × origin policy checks in `permission-gate.js`.
- Strict separation between temporary task memory (`session-memory.js`) and verified cross-session user memory (`user-memory.js`), with secret/credential redaction.

---

## Install from Source

```bash
git clone https://github.com/kanth071/ATRIA-Agent.git
cd ATRIA-Agent
npm ci
```

### Build Unpacked Extension
```bash
# Chrome (MV3) -> build/chrome/
node scripts/build-unpacked.mjs --browser chrome

# Both Chrome and Firefox -> build/chrome/ and build/firefox/
node scripts/build-unpacked.mjs --browser all
```

### Load in Google Chrome
1. Open `chrome://extensions/` and enable **Developer mode** (top right).
2. Click **Load unpacked** and select `build/chrome/`.
3. Pin **ATRIA** to your toolbar and click the extension icon to open the Side Panel.

### Load in Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `build/firefox/manifest.json`.

---

## Supported Model Providers

Configure providers under **Settings → Providers** (`src/ui/settings.html#providers`):
- **Cloud & Routers**: Google Gemini, Groq, OpenRouter, OpenAI, Anthropic, DeepSeek, Mistral, Fireworks, Together, NVIDIA, Hugging Face, Azure OpenAI, AWS Bedrock.
- **Local & Private**: Ollama (`:11434/v1`), LM Studio (`:1234/v1`), llama.cpp (`:8080/v1`), vLLM (`:8000/v1`), SGLang, Jan, Osaurus, LocalAI, GPT4All, and in-browser **WebGPU**.

See [MODEL_CONFIGURATION.md](MODEL_CONFIGURATION.md) for detailed configuration.

---

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — High-level layered architecture & module overview
- [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md) — Deep system specification (MV3 worker, security layers, providers, CDP)
- [APPLICATION_ENGINE_ARCHITECTURE.md](APPLICATION_ENGINE_ARCHITECTURE.md) — Application Automation Engine architecture
- [APPLICATION_ENGINE_API.md](APPLICATION_ENGINE_API.md) — Application Engine message & API contracts
- [FEATURES.md](FEATURES.md) — Complete feature inventory
- [SETUP.md](SETUP.md) — Prerequisites, build targets, and quick-start guide
- [TESTING.md](TESTING.md) — Test suites and verification commands

---

## Verification & Testing

```bash
# Instant Application Engine end-to-end tests
node test/instant-application-engine.test.mjs

# Application Engine core module tests
node test/application-engine.test.mjs

# Failure recovery & security invariants
node test/failure-recovery.mjs

# Build verification
node test/build-unpacked.mjs
```

---

## License

ATRIA is licensed under [GPL-3.0-or-later](LICENSE).
