import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const telemetryCh = await import('../src/chrome/src/agent/action-telemetry.js');
const telemetryFx = await import('../src/firefox/src/agent/action-telemetry.js');
const permCh = await import('../src/chrome/src/agent/permission-gate.js');
const permFx = await import('../src/firefox/src/agent/permission-gate.js');
const batchCh = await import('../src/chrome/src/agent/browser-batch.js');
const batchFx = await import('../src/firefox/src/agent/browser-batch.js');

test('action-telemetry.js is byte-identical between Chrome and Firefox', () => {
  const ch = fs.readFileSync(path.join(root, 'src/chrome/src/agent/action-telemetry.js'), 'utf8');
  const fx = fs.readFileSync(path.join(root, 'src/firefox/src/agent/action-telemetry.js'), 'utf8');
  assert.equal(ch, fx);
});

test('classifyToolError categorizes common browser automation failures cleanly', () => {
  assert.equal(telemetryCh.classifyToolError('navigate', { cancelled: true }).code, 'cancelled');
  assert.equal(telemetryCh.classifyToolError('click', { denied: true }).code, 'permission_denied');
  assert.equal(telemetryCh.classifyToolError('refresh_page', { blockedUnsavedChanges: true }).code, 'unsaved_changes');
  assert.equal(telemetryCh.classifyToolError('navigate', { navigationFailed: true }).code, 'navigation_failed');
  assert.equal(telemetryCh.classifyToolError('click_ax', { stale: true }).code, 'stale_target');
  assert.equal(telemetryCh.classifyToolError('fetch_url', { error: '429 Too Many Requests' }).code, 'rate_limit');
  assert.equal(telemetryCh.classifyToolError('navigate', { error: 'Navigation timeout after 10000ms' }).code, 'timeout');
  assert.equal(telemetryCh.classifyToolError('click', { error: 'Element not found' }).code, 'not_found');
  assert.equal(telemetryCh.classifyToolError('type_ax', { outcomeUnknown: true }).code, 'unverified');
});

test('summarizeToolOutcome emits content-free telemetry without leaking page text', () => {
  const summary = telemetryCh.summarizeToolOutcome(
    'navigate',
    { url: 'https://example.com/secret?token=abc' },
    { success: true, verified: true, pageUrlChanged: true, text: 'SECRET PAGE BODY' },
    { tabId: 42, step: 3, durationMs: 123.7, timestamp: 1700000000000 },
  );
  assert.deepEqual(summary, {
    tool: 'navigate',
    status: 'ok',
    errorCode: null,
    retryable: false,
    recoveryHint: null,
    verified: true,
    urlChanged: true,
    tabId: 42,
    step: 3,
    durationMs: 124,
    timestamp: 1700000000000,
  });
  assert.equal(JSON.stringify(summary).includes('SECRET PAGE BODY'), false);
  assert.equal(JSON.stringify(summary).includes('token=abc'), false);
});

test('refresh_page is permission-gated as NAVIGATE and batchable in Chrome & Firefox', () => {
  assert.equal(permCh.capabilityFor('refresh_page', {}), permCh.Capability.NAVIGATE);
  assert.equal(permFx.capabilityFor('refresh_page', {}), permFx.Capability.NAVIGATE);
  assert.equal(batchCh.BATCHABLE_ACTION_TOOLS.has('refresh_page'), true);
  assert.equal(batchFx.BATCHABLE_ACTION_TOOLS.has('refresh_page'), true);
  assert.equal(
    telemetryFx.summarizeToolOutcome('refresh_page', {}, { success: false, navigationFailed: true }).errorCode,
    'navigation_failed',
  );
});
