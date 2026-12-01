# ATRIA Setup & Installation Guide

## Prerequisites
- **Node.js**: v20+ recommended (verified on Windows with Node `v24.13.1`).
- **Google Chrome** (or Chromium-based browser with Developer Mode extensions enabled) for MV3 installation.
- *(Optional)* **Playwright Chromium** for running browser MV3 end-to-end tests.

## 1. Install Dependencies & Build the Extension

From `atria/`:

```bash
npm ci
node scripts/build-unpacked.mjs --browser chrome
```

To build both Chrome and Firefox outputs (`build/chrome/` and `build/firefox/`):

```bash
node scripts/build-unpacked.mjs --browser all
```

*(On Windows PowerShell where `.ps1` execution policies restrict `npm`, invoke `npm.cmd ci` or run `node scripts/...` directly.)*

## 2. Load the Extension in Google Chrome

1. Open `chrome://extensions/` in Chrome.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked**.
4. Select the generated `atria/build/chrome/` folder (or `atria/src/chrome/` during active source iteration).
5. Pin **ATRIA** to the Chrome toolbar and click the extension icon to open the Side Panel.

## 3. Configure a Model Provider (Optional Free-Tier or Local Setup)

On first launch, ATRIA opens with **zero API keys required** to explore the extension UI, drawers, settings, and local/WebGPU options:

- **Google Gemini (Free Tier)**: Open **Settings -> Providers**, select **Google Gemini**, and paste a Google AI Studio API key.
- **Groq / OpenRouter**: Select Groq or OpenRouter for fast free/low-cost tool-calling models.
- **Local Models (Zero Cloud Keys)**: Enable **Ollama**, **LM Studio**, **llama.cpp**, or **WebGPU** in Settings -> Providers.

See [MODEL_CONFIGURATION.md](MODEL_CONFIGURATION.md) for detailed endpoint, model, context-window, and rate-limit guidance.

## 4. Verify Installation

Open any `http://` or `https://` tab, open the ATRIA side panel, switch between **Ask**, **Act**, and **Dev**, and toggle **Activity** or **Research** in the side-panel header to view live execution progress and collected sources.
