import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { Agent as AgentChrome } from '../src/chrome/src/agent/agent.js';
import { Agent as AgentFirefox } from '../src/firefox/src/agent/agent.js';
import { SessionMemoryStore as SessionMemoryChrome } from '../src/chrome/src/agent/session-memory.js';
import { createWorkspacePanelController, sanitizeExternalUrl } from '../src/chrome/src/ui/workspace-panel.js';
import { isRateLimitClass } from '../src/chrome/src/providers/model-retry.js';
import { capabilityFor, Capability } from '../src/chrome/src/agent/permission-gate.js';
import { ProviderManager } from '../src/chrome/src/providers/manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Pure modules stay byte-identical between Chrome and Firefox builds (Milestones 7-8)', () => {
  for (const rel of [
    'src/agent/session-memory.js',
    'src/ui/workspace-panel.js',
  ]) {
    const ch = fs.readFileSync(path.join(ROOT, 'src/chrome', rel), 'utf8');
    const fx = fs.readFileSync(path.join(ROOT, 'src/firefox', rel), 'utf8');
    assert.equal(ch, fx, `${rel} drifted between chrome and firefox`);
  }
});

test('Agent cooperative Pause / Resume blocks execution until resumed or aborted', async () => {
  for (const AgentClass of [AgentChrome, AgentFirefox]) {
    const agent = new AgentClass(null);
    const tabId = 101;
    const events = [];
    agent._runUpdateCallbacks.set(tabId, (type, data) => events.push({ type, data }));

    assert.equal(agent.isPaused(tabId), false);
    const p = agent.pause(tabId);
    assert.equal(p.ok, true);
    assert.equal(p.paused, true);
    assert.equal(agent.isPaused(tabId), true);
    assert.equal(agent.activeRunState(tabId).paused, true);

    let resumed = false;
    const waitPromise = agent._waitIfPaused(tabId, (type, data) => events.push({ type, data })).then((res) => {
      resumed = true;
      return res;
    });

    await new Promise((r) => setTimeout(r, 25));
    assert.equal(resumed, false, 'execution must remain paused until resumed');

    const r = agent.resume(tabId);
    assert.equal(r.ok, true);
    assert.equal(r.paused, false);
    const outcome = await waitPromise;
    assert.equal(outcome, 'ok');
    assert.equal(resumed, true);
    assert.ok(events.some((e) => e.type === 'run_status' && e.data.status === 'paused'));
    assert.ok(events.some((e) => e.type === 'run_status' && e.data.paused === false));
  }
});

test('Agent abort cleanly releases any active pause waiter', async () => {
  const agent = new AgentChrome(null);
  const tabId = 202;
  agent.pause(tabId);
  const waitPromise = agent._waitIfPaused(tabId);
  await new Promise((r) => setTimeout(r, 15));
  agent.abort(tabId);
  const res = await waitPromise;
  assert.equal(res, 'aborted');
  assert.equal(agent.isPaused(tabId), false);
});

test('SessionMemoryStore separates session memory from persistent memory and blocks secrets', () => {
  const store = new SessionMemoryChrome();
  const tabId = 303;

  // Reject sensitive credentials/secrets
  const secretAttempt = store.recordFact(tabId, { key: 'api_key', value: 'sk-1234567890abcdefghijklmnop' });
  assert.equal(secretAttempt.ok, false);
  assert.equal(secretAttempt.rejected, 'sensitive');

  // Store safe session facts and sources
  const okFact = store.recordFact(tabId, {
    category: 'fact',
    key: 'dataset',
    value: 'ImageNet-1K top-1 accuracy 84.2%',
    sourceUrl: 'https://arxiv.org/abs/2401.00001',
  });
  assert.equal(okFact.ok, true);
  store.recordVisitedSource(tabId, { url: 'https://arxiv.org/abs/2401.00001', title: 'Vision Paper' });
  store.recordTaskSummary(tabId, 'Comparing ViT variants on ImageNet');

  const promptBlock = store.formatForPrompt(tabId);
  assert.match(promptBlock, /SESSION TASK MEMORY/);
  assert.match(promptBlock, /ImageNet-1K/);

  // Update & delete
  const upd = store.updateFact(tabId, okFact.fact.factId, { value: 'ImageNet-1K top-1 accuracy 84.9%' });
  assert.equal(upd.ok, true);
  assert.equal(store.getSessionSnapshot(tabId).facts[0].value, 'ImageNet-1K top-1 accuracy 84.9%');

  store.deleteFact(tabId, okFact.fact.factId);
  assert.equal(store.getSessionSnapshot(tabId).facts.length, 0);

  // Disabled state skips recording
  store.setEnabled(tabId, false);
  const skipped = store.recordFact(tabId, { value: 'Should be skipped when disabled' });
  assert.equal(skipped.skipped, 'disabled');

  // Clearing session drops temporary data while leaving persistent userMemoryRecords untouched
  const agent = new AgentChrome(null);
  agent.userMemoryRecords = [{ id: 'u1', text: 'Prefer Markdown tables' }];
  agent.recordSessionFact(tabId, { value: 'Temporary finding for current tab only' });
  assert.equal(agent.getSessionMemory(tabId).facts.length, 1);
  agent.clearConversation(tabId, { preserveStorage: true });
  assert.equal(agent.getSessionMemory(tabId).facts.length, 0);
  assert.equal(agent.userMemoryRecords.length, 1);
});

test('Workspace panel controller handles updates, sanitizes URLs, and resets cleanly', async () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), '');
  assert.equal(sanitizeExternalUrl('https://arxiv.org/abs/2401.00001'), 'https://arxiv.org/abs/2401.00001');

  const calls = [];
  const controller = createWorkspacePanelController({
    documentRef: null,
    windowRef: null,
    getTabId: () => 55,
    sendToBackground: async (action, payload) => {
      calls.push({ action, payload });
      if (action === 'pause_run') return { ok: true, paused: true, running: true };
      if (action === 'resume_run') return { ok: true, paused: false, running: true };
      if (action === 'export_research_report') return { ok: true, format: payload.format, filename: 'report.md', markdown: '# Title' };
      return { ok: true };
    },
  });

  controller.handleAgentUpdate('run_started', {}, { tabId: 55, prompt: 'Compare two papers' });
  controller.handleAgentUpdate('plan', { steps: [{ title: 'Open arXiv', status: 'completed' }, { title: 'Compare', status: 'active' }] });
  controller.handleAgentUpdate('action_telemetry', { tool: 'research_record_source', ok: true, summary: 'Recorded Paper A' });
  controller.handleAgentUpdate('task_tabs', { activeTaskTabId: 77, tabs: [{ tabId: 77, url: 'https://arxiv.org' }] });
  controller.handleAgentUpdate('research_workspace', { workspace: { topic: 'Vision', sources: [{ title: 'Paper A', url: 'https://arxiv.org' }], comparison: null } });

  await controller.togglePauseResume();
  assert.equal(controller.getState().paused, true);
  assert.equal(controller.getState().status, 'paused');

  await controller.togglePauseResume();
  assert.equal(controller.getState().paused, false);
  assert.equal(controller.getState().status, 'running');

  const exp = await controller.triggerExport('markdown');
  assert.equal(exp.ok, true);
  assert.equal(calls.some((c) => c.action === 'pause_run'), true);
  assert.equal(calls.some((c) => c.action === 'resume_run'), true);

  controller.resetForNewTask(55);
  assert.equal(controller.getState().status, 'idle');
  assert.equal(controller.getState().recentActions.length, 0);
  assert.equal(controller.getState().workspace.sources.length, 0);
});

test('Agent exportResearchReport generates both Markdown and HTML reports', () => {
  const agent = new AgentChrome(null);
  const tabId = 404;
  agent.researchWorkspaces.setTopic(tabId, 'Multimodal Agents');
  agent.researchWorkspaces.addOrUpdateSource(tabId, {
    title: 'Paper One',
    url: 'https://arxiv.org/abs/2501.00001',
    methodology: 'Chain-of-thought over screenshots',
    results: '72% OSWorld pass rate',
  });
  const mdRes = agent.exportResearchReport(tabId, { format: 'markdown' });
  assert.equal(mdRes.ok, true);
  assert.match(mdRes.markdown, /Multimodal Agents/);
  assert.match(mdRes.markdown, /Paper One/);

  const htmlRes = agent.exportResearchReport(tabId, { format: 'pdf_html' });
  assert.equal(htmlRes.ok, true);
  assert.match(htmlRes.html, /<!doctype html>/i);
  assert.match(htmlRes.html, /Paper One/);
});

test('Provider defaults include Gemini, OpenAI, Anthropic, Groq, OpenRouter, and local providers with no hardcoded secrets', () => {
  const pm = new ProviderManager();
  const defaults = pm._defaultConfigs();
  for (const id of ['gemini', 'openai', 'anthropic', 'groq', 'openrouter', 'ollama', 'lmstudio', 'llamacpp', 'atria_cloud']) {
    assert.ok(defaults[id], `missing provider ${id}`);
    const key = String(defaults[id].apiKey || '');
    assert.equal(['', 'ollama', 'lm-studio'].includes(key), true, `unexpected hardcoded key on ${id}`);
  }
  assert.match(defaults.gemini.baseUrl, /generativelanguage\.googleapis\.com/);
});

test('Rate limit retry classification and sensitive capability checks', () => {
  assert.equal(isRateLimitClass({ httpStatus: 429 }), true);
  assert.equal(isRateLimitClass({ httpStatus: 529 }), true);
  assert.equal(isRateLimitClass({ httpStatus: 429, code: 'insufficient_quota' }), false);

  assert.equal(capabilityFor('navigate', { url: 'https://example.com' }), Capability.NAVIGATE);
  assert.equal(capabilityFor('task_open_tab', { url: 'https://example.com' }), Capability.NAVIGATE);
  assert.equal(capabilityFor('inspect_github_repo', { url: 'https://github.com/org/repo' }), Capability.NETWORK);
  assert.equal(capabilityFor('research_export_report', { save: true }), Capability.DOWNLOAD);
  assert.equal(capabilityFor('research_export_report', { save: false }), null);
});
