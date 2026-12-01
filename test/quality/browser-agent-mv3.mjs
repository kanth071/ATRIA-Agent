import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { fixtureFixedChoiceReply } from '../semantic-decision-stub.mjs';

// End-to-end MV3 Playwright test against the unpacked build/chrome extension:
// 1. Verifies zero-key side panel & settings UI readiness (Activity + Research drawers, controls).
// 2. Uses an owned loopback OpenAI-compatible mock LLM endpoint and real local HTML pages
//    to exercise navigation/form/click automation, Cooperative Pause/Resume, Research Workspace
//    source capture + comparison + report export, and Session Memory isolation.

const extensionPath = path.resolve('build/chrome');
const stat = await fs.stat(path.join(extensionPath, 'manifest.json')).catch(() => null);
assert.ok(stat, 'build/chrome/manifest.json must exist; run scripts/build-unpacked.mjs --browser chrome first');

let refs = {};
let stepCount = 0;
let firstToolStarted = false;
let resolveFirstToolSeen;
const firstToolSeen = new Promise((r) => { resolveFirstToolSeen = r; });

const submissions = [];
const providerCalls = [];

const page1Html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Research Paper Hub — Study A</title></head>
<body>
  <header><h1>Study A: Efficient Visual Grounding</h1></header>
  <main>
    <p id="abstract">Abstract: We propose GroundNet v2 achieving 91.4% benchmark accuracy on DocVQA.</p>
    <section><h2>Methodology</h2><p>Hierarchical attention over accessibility trees and DOM landmarks.</p></section>
    <form id="note-form">
      <label>Reviewer Note <input name="note" type="text"></label>
      <button type="submit">Save Note</button>
    </form>
    <p id="form-status" role="status"></p>
    <a id="next-link" href="/paper-b">Compare with Study B</a>
  </main>
  <script>
    document.getElementById('note-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const note = new FormData(e.target).get('note');
      await fetch('/save-note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
      e.target.reset();
      document.getElementById('form-status').textContent = 'Saved: ' + note;
    });
  </script>
</body>
</html>`;

const page2Html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Research Paper Hub — Study B</title></head>
<body>
  <main>
    <h1>Study B: Pure OCR Pipelines</h1>
    <p>Results: 86.0% DocVQA accuracy; higher latency without accessibility tree grounding.</p>
  </main>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.url === '/save-note') {
    let body = '';
    for await (const chunk of req) body += chunk;
    submissions.push(JSON.parse(body));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }
  if (req.url === '/paper-b') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page2Html);
    return;
  }
  if (req.url === '/v1/chat/completions') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    providerCalls.push(input);
    const isAction = Array.isArray(input.tools) && input.tools.length > 0;
    const isEval = String(input.messages?.[0]?.content || '').startsWith('Evaluate only the observable requirements');
    const fixedChoice = fixtureFixedChoiceReply(input.messages);
    await new Promise((r) => setTimeout(r, 120));

    let completion;
    if (fixedChoice) {
      completion = { role: 'assistant', content: fixedChoice };
    } else if (isEval) {
      completion = { role: 'assistant', content: JSON.stringify({ outcome: 'uncertain', reason: 'Use deterministic submit confirmation evidence.' }) };
    } else if (!isAction) {
      completion = {
        role: 'assistant',
        content: JSON.stringify({
          request_kind: 'execute',
          scope_relation: 'new',
          deliverables: ['Fill reviewer note, submit form once, verify confirmation, record two studies, compare them, and export report'],
          requires_state_change: true,
          requires_submission: true,
          messaging: null,
          completion_requirements: { download: false },
          allows_planner_shaped_result: false,
          allows_app_state_tool_evidence: false,
          read_scope: 'visible_page',
          summary: 'Inspect page, submit note, record both sources, compare, and export report.',
          steps: [{ id: '1', action: 'Record note and research sources.' }],
          memory: { use_progress_ledger: false, progress_action: null },
          scheduling: null,
          risks: [],
        }),
      };
    } else {
      const idx = stepCount++;
      if (idx === 0 && !firstToolStarted) {
        firstToolStarted = true;
        resolveFirstToolSeen();
      }
      const plan = [
        { name: 'set_field', args: { ref_id: refs.note, text: 'Verified Study A' } },
        { name: 'click_ax', args: { ref_id: refs.submit } },
        { name: 'get_accessibility_tree', args: { filter: 'visible' } },
        {
          name: 'research_record_source',
          args: {
            title: 'Study A: Efficient Visual Grounding',
            url: `${baseUrl}/paper-a`,
            access_status: 'full_text',
            methodology: 'Accessibility tree + DOM landmark attention',
            results: '91.4% DocVQA',
          },
        },
        {
          name: 'research_record_source',
          args: {
            title: 'Study B: Pure OCR Pipelines',
            url: `${baseUrl}/paper-b`,
            access_status: 'full_text',
            methodology: 'OCR-only pipeline',
            results: '86.0% DocVQA',
          },
        },
        { name: 'research_compare_sources', args: { research_gaps: ['Latency benchmark under noisy PDF scans'] } },
        { name: 'research_export_report', args: { format: 'markdown', title: 'Grounding Synthesis', save: false } },
        { name: 'done', args: { summary: 'Recorded note and synthesized Study A vs Study B.', outcome: 'success' } },
      ];
      const step = plan[idx] || plan.at(-1);
      completion = {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: `mv3-agent-${idx}`, type: 'function', function: { name: step.name, arguments: JSON.stringify(step.args) } }],
      };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: `c-${providerCalls.length}`, choices: [{ message: completion, finish_reason: isAction ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 80, completion_tokens: 20 } }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page1Html);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'atria-browser-agent-mv3-'));

let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 30000 });
  const extId = new URL(worker.url()).host;

  // 1. Open real side panel URL directly to test zero-key UI readiness and onboarding
  const sidepanelPage = await context.newPage();
  await sidepanelPage.goto(`chrome-extension://${extId}/src/ui/sidepanel.html`);
  await sidepanelPage.waitForSelector('#user-input');
  await sidepanelPage.waitForSelector('#onboarding');

  const bgSend = (action, data = {}) => sidepanelPage.evaluate(({ action, data }) => chrome.runtime.sendMessage({ target: 'background', action, ...data }), { action, data });
  // Ensure SW startup migration & async storage write have settled before inspecting storage
  await bgSend('agent_run_state', { tabId: 0 }).catch(() => null);
  const initialDefaults = await sidepanelPage.evaluate(() => chrome.storage.local.get([
    'autonomousDefaultsMigratedV3',
    'askBeforeConsequentialActions',
    'enforceActionGuards',
    'visionMode',
    'leanMode',
    'planBeforeActMode',
    'planReviewMode',
    'autoScreenshot',
  ]));
  assert.equal(initialDefaults.autonomousDefaultsMigratedV3, true);
  assert.equal(initialDefaults.askBeforeConsequentialActions, false);
  assert.equal(initialDefaults.enforceActionGuards, false);
  assert.equal(initialDefaults.visionMode, 'off');
  assert.equal(initialDefaults.leanMode, 'on');
  assert.equal(initialDefaults.planBeforeActMode, 'off');
  assert.equal(initialDefaults.planReviewMode, 'never');
  assert.equal(initialDefaults.autoScreenshot, 'off');
  await sidepanelPage.evaluate(async () => {
    await chrome.storage.local.set({
      onboardingComplete: true,
      helpImproveATRIA: false,
      planBeforeActMode: 'off',
      planBeforeAct: false,
      planReviewMode: 'never',
      screenshotFallback: false,
      autoScreenshot: false,
      visionMode: 'off',
      maxAgentSteps: 16,
      systemOneEnabled: false,
      tracingEnabled: false,
      agentAllowLocalNetwork: true,
      askBeforeConsequentialActions: false,
      openaiAskStreamingEnabled: false,
    });
  });
  await sidepanelPage.reload();
  const skipCoachmark = sidepanelPage.locator('#pin-coachmark-skip');
  if (await skipCoachmark.isVisible().catch(() => false)) {
    await skipCoachmark.click();
  }
  await sidepanelPage.waitForSelector('#btn-toggle-activity');
  await sidepanelPage.waitForSelector('#btn-toggle-research');
  await sidepanelPage.waitForSelector('#btn-pause-resume', { state: 'attached' });
  await sidepanelPage.waitForSelector('#btn-stop', { state: 'attached' });

  // Toggle Live Activity & Research Workspace drawers with zero API keys configured
  await sidepanelPage.click('#btn-toggle-activity');
  assert.equal(await sidepanelPage.locator('#live-activity-drawer').evaluate((el) => !el.classList.contains('hidden')), true);
  await sidepanelPage.click('#btn-toggle-research');
  assert.equal(await sidepanelPage.locator('#research-workspace-panel').evaluate((el) => !el.classList.contains('hidden')), true);
  assert.equal(await sidepanelPage.locator('#live-activity-drawer').evaluate((el) => el.classList.contains('hidden')), true);

  // 2. Configure local loopback OpenAI-compatible provider cleanly (no external/paid keys)

  assert.equal((await bgSend('update_provider', {
    providerId: 'openrouter',
    config: {
      apiKey: 'local-fixture-key',
      baseUrl: `${baseUrl}/v1`,
      model: 'openai/gpt-oss-120b',
      contextWindow: 128000,
      enabled: true,
      supportsAskStreaming: false,
      promptTier: 'mid',
    },
  })).ok, true);
  assert.equal((await bgSend('set_active_provider', { providerId: 'openrouter' })).ok, true);

  // 3. Open fixture page, inspect accessibility refs, run agent workflow + test Pause/Resume
  const targetPage = await context.newPage();
  await targetPage.goto(`${baseUrl}/paper-a`);
  const tabId = await sidepanelPage.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)?.id, `${baseUrl}/paper-a`);
  assert.ok(tabId, 'target fixture tab must exist');

  const tree = await sidepanelPage.evaluate((tid) => chrome.tabs.sendMessage(tid, { target: 'content', action: 'get_accessibility_tree', params: { filter: 'visible' } }), tabId);
  refs.note = tree.pageContent.split('\n').find((l) => /textbox "Reviewer Note"/i.test(l))?.match(/\[(ref_\d+)\]/)?.[1];
  refs.submit = tree.pageContent.split('\n').find((l) => /button "Save Note"/i.test(l))?.match(/\[(ref_\d+)\]/)?.[1];
  assert.ok(refs.note && refs.submit, `expected refs from tree:\n${tree.pageContent}`);

  const chatPromise = bgSend('chat', {
    tabId,
    text: 'Save reviewer note "Verified Study A", record Study A & Study B in the research workspace, compare them, and export a Markdown report.',
    mode: 'act',
    requestId: 'browser-agent-mv3-run',
    locale: 'en',
  });

  await firstToolSeen;
  const pausedRes = await bgSend('pause_run', { tabId });
  assert.equal(pausedRes.ok, true);
  assert.equal(pausedRes.paused, true);
  const midRunState = await bgSend('agent_run_state', { tabId, requestId: 'browser-agent-mv3-run' });
  assert.equal(midRunState.paused, true);

  await new Promise((r) => setTimeout(r, 80));
  const resumedRes = await bgSend('resume_run', { tabId });
  assert.equal(resumedRes.ok, true);
  assert.equal(resumedRes.paused, false);

  const chatResult = await chatPromise;
  assert.equal(chatResult.content, 'Recorded note and synthesized Study A vs Study B.');
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0].note, 'Verified Study A');
  assert.equal(await targetPage.locator('#form-status').textContent(), 'Saved: Verified Study A');

  // 4. Verify Research Workspace & Report Export RPCs
  const wsRes = await bgSend('get_research_workspace', { tabId });
  assert.equal(wsRes.ok, true);
  assert.equal(wsRes.workspace.sources.length, 2);
  assert.equal(wsRes.workspace.comparison.researchGaps[0], 'Latency benchmark under noisy PDF scans');

  const exportPdfRes = await bgSend('export_research_report', { tabId, format: 'pdf_html', title: 'MV3 Synthesis' });
  assert.equal(exportPdfRes.ok, true);
  assert.match(exportPdfRes.html, /Study A: Efficient Visual Grounding/);

  // 5. Verify Session Memory endpoints & cleanup
  const smRes = await bgSend('get_session_memory', { tabId });
  assert.equal(smRes.ok, true);
  const clrSmRes = await bgSend('clear_session_memory', { tabId });
  assert.equal(clrSmRes.ok, true);

  console.log(JSON.stringify({
    passed: true,
    stepsExecuted: stepCount,
    submissions: submissions.length,
    researchSources: wsRes.workspace.sources.length,
  }));
} finally {
  await context?.close();
  await new Promise((r) => server.close(r));
  await fs.rm(profile, { recursive: true, force: true });
}
