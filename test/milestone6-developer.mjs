import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const devCh = await import('../src/chrome/src/agent/developer-mode.js');
const devFx = await import('../src/firefox/src/agent/developer-mode.js');
const permCh = await import('../src/chrome/src/agent/permission-gate.js');
const permFx = await import('../src/firefox/src/agent/permission-gate.js');

test('developer-mode.js is byte-identical between Chrome and Firefox', () => {
  const ch = fs.readFileSync(path.join(root, 'src/chrome/src/agent/developer-mode.js'), 'utf8');
  const fx = fs.readFileSync(path.join(root, 'src/firefox/src/agent/developer-mode.js'), 'utf8');
  assert.equal(ch, fx);
});

test('parseGithubRepoUrl parses repository URLs and rejects reserved non-repo paths', () => {
  const parsed = devCh.parseGithubRepoUrl('https://github.com/kanth071/ATRIA-Agent/tree/main/src/chrome');
  assert.deepEqual(parsed, {
    owner: 'kanth071',
    repo: 'ATRIA-Agent',
    kind: 'tree',
    ref: 'main',
    subpath: 'src/chrome',
    canonicalUrl: 'https://github.com/kanth071/ATRIA-Agent',
    apiBaseUrl: 'https://api.github.com/repos/kanth071/ATRIA-Agent',
  });
  assert.equal(devFx.parseGithubRepoUrl('https://github.com/settings/profile'), null);
  assert.equal(devCh.parseGithubRepoUrl('https://example.com/owner/repo'), null);
});

test('detectStackFromManifests extracts languages, frameworks, dependencies, and setup commands', () => {
  const stack = devCh.detectStackFromManifests({
    'package.json': JSON.stringify({
      name: 'demo-app',
      license: 'MIT',
      dependencies: { react: '^18.2.0', express: '^4.19.0' },
      devDependencies: { typescript: '^5.6.0', playwright: '^1.48.0' },
      scripts: { build: 'vite build', test: 'node --test' },
    }),
    'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Demo Ext' }),
  });
  assert.ok(stack.languages.includes('JavaScript / Node.js'));
  assert.ok(stack.languages.includes('TypeScript'));
  assert.ok(stack.frameworks.includes('React'));
  assert.ok(stack.frameworks.includes('Express'));
  assert.ok(stack.frameworks.includes('Chrome Extension MV3'));
  assert.ok(stack.setupCommands.includes('npm install'));
  assert.ok(stack.setupCommands.includes('npm run build'));
  assert.ok(stack.setupCommands.includes('npm test'));
});

test('inspect_github_repo is classified as NETWORK + untrusted in both Chrome and Firefox', () => {
  assert.equal(permCh.capabilityFor('inspect_github_repo', { url: 'https://github.com/a/b' }), permCh.Capability.NETWORK);
  assert.equal(permFx.capabilityFor('inspect_github_repo', { url: 'https://github.com/a/b' }), permFx.Capability.NETWORK);
  assert.equal(permCh.UNTRUSTED_CONTENT_TOOLS.has('inspect_github_repo'), true);
  assert.equal(permFx.UNTRUSTED_CONTENT_TOOLS.has('inspect_github_repo'), true);
});
