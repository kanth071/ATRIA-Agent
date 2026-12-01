# Model & Provider Configuration Guide

ATRIA supports built-in cloud providers, OpenAI-compatible routers, and local/in-browser runtimes configured in **Settings -> Providers** (`src/chrome/src/ui/providers.html`, `src/chrome/src/providers/manager.js`, `src/chrome/src/providers/provider-catalog.js`).

> **Security Note:** ATRIA ships with **no hardcoded cloud API keys**. Keys you enter are stored locally in browser extension storage (`chrome.storage.local`) and never injected into web page scripts.

## Built-In Highlighted Providers

| Provider ID | Default Base URL | Default Model Example | Notes |
| --- | --- | --- | --- |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.7-flash` | OpenAI-compatible Gemini endpoint; works well with Google AI Studio free tier. |
| `openai` | `https://api.openai.com/v1` | Default OpenAI model (`OPENAI_DEFAULT_MODEL`) | Full tool-calling, streaming, and vision support. |
| `anthropic` | `https://api.anthropic.com` | `claude-sonnet-5` | Native Anthropic Messages API + prompt caching & overload handling. |
| `groq` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` | Low-latency OpenAI-compatible inference. |
| `openrouter` | `https://openrouter.ai/api/v1` | User-selectable catalog | Supports paid and `:free` community models across labs. |
| `ollama` | `http://localhost:11434/v1` | Local pulled model | Runs locally with no external cloud key (`apiKey` placeholder `ollama`). |
| `lmstudio` | `http://127.0.0.1:1234/v1` | Loaded LM Studio model | Local GUI server (`apiKey` placeholder `lm-studio`). |
| `llamacpp` | `http://localhost:8080` | Loaded GGUF model | Direct `llama.cpp` server integration. |
| `webgpu` | In-browser runtime | `WEBGPU_DEFAULT_MODEL_ID` | Runs quantized models locally in Chrome via WebGPU without external servers. |

In addition, `provider-catalog.js` registers 100+ additional router and cloud endpoints (DeepSeek, Mistral, Cohere, Vertex AI, Azure OpenAI, Bedrock, Fireworks, Together, etc.), plus custom OpenAI-compatible URLs.

## Prompt & Tool Tiers
ATRIA adapts tool schemas and system instructions by tier (`compact`, `mid`, `full`) in `src/chrome/src/agent/tools.js` (`getToolsForMode`):
- **Smaller/Compact Models**: Enable essential navigation, DOM interaction, reading, and form tools (`COMPACT_TOOL_NAMES`) to stay within smaller context windows.
- **Mid / Full Models**: Expose task-scoped multi-tab tools (`task_open_tab`, `task_list_tabs`, `task_switch_tab`, `task_read_tab`, `task_close_tab`), full-page & PDF document intelligence (`read_document_outline`, `search_document`), research workspace tools (`research_*`), and `inspect_github_repo`.

## Rate-Limit & Quota Handling
- `src/chrome/src/providers/model-retry.js` (`isRateLimitClass`, `retryAfterMs`, `rateLimitStatusOf`) distinguishes retryable HTTP `429`/`529` rate limits from non-retryable billing/quota errors (`insufficient_quota`).
- When a provider returns `429` with `Retry-After`, ATRIA respects the retry window automatically; if per-minute token limits persist, it surfaces clear status feedback and offers context trimming or provider switching without losing conversation state.
