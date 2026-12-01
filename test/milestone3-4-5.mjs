import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const tabCh = await import('../src/chrome/src/agent/tab-manager.js');
const tabFx = await import('../src/firefox/src/agent/tab-manager.js');
const docCh = await import('../src/chrome/src/agent/document-intelligence.js');
const docFx = await import('../src/firefox/src/agent/document-intelligence.js');
const resCh = await import('../src/chrome/src/agent/research-mode.js');
const resFx = await import('../src/firefox/src/agent/research-mode.js');
const expCh = await import('../src/chrome/src/agent/report-export.js');
const expFx = await import('../src/firefox/src/agent/report-export.js');
const adaptersCh = await import('../src/chrome/src/agent/adapters.js');
const adaptersFx = await import('../src/firefox/src/agent/adapters.js');

test('Milestones 3-5 pure modules are byte-identical across Chrome and Firefox', () => {
  for (const rel of [
    'src/agent/tab-manager.js',
    'src/agent/document-intelligence.js',
    'src/agent/research-mode.js',
    'src/agent/report-export.js',
  ]) {
    const ch = fs.readFileSync(path.join(root, 'src/chrome', rel), 'utf8');
    const fx = fs.readFileSync(path.join(root, 'src/firefox', rel), 'utf8');
    assert.equal(ch, fx, `${rel} must remain byte-identical`);
  }
});

test('Milestone 3: TaskTabRegistry isolates task tabs and protects primary/user tabs from unauthorized close', () => {
  const reg = new tabCh.TaskTabRegistry();
  reg.registerPrimaryTab(100, { url: 'https://example.com', title: 'Primary' });
  reg.authorizeTab(100, 101, { createdByTask: true, url: 'https://arxiv.org/abs/1', title: 'Paper 1' });
  reg.authorizeTab(100, 102, { createdByTask: false, url: 'https://user-bank.example', title: 'User Tab' });

  assert.equal(reg.isAuthorized(100, 101), true);
  assert.equal(reg.isAuthorized(100, 999), false);
  assert.equal(reg.canCloseWithoutPrompt(100, 100), false, 'primary tab cannot be closed automatically');
  assert.equal(reg.canCloseWithoutPrompt(100, 102), false, 'user-owned tab cannot be closed without authorization');
  assert.equal(reg.canCloseWithoutPrompt(100, 101), true, 'task-created tab can be closed');

  reg.setActiveTaskTab(100, 101);
  assert.equal(reg.getActiveTaskTabId(100), 101);
  reg.markTabClosed(100, 101);
  assert.equal(reg.getActiveTaskTabId(100), 100, 'closing active task tab falls back cleanly to primary tab');
  assert.equal(reg.isAuthorized(100, 101), false);
  assert.equal(new tabFx.TaskTabRegistry().listTabs(1).length, 1);
});

test('Milestone 4: Document Intelligence reconstructs PDF tables, deduplicates outline, and indexes chunks', () => {
  const layout = docCh.reconstructPdfPageLayout([
    { str: 'Model', transform: [1, 0, 0, 1, 10, 700], width: 30 },
    { str: 'Accuracy', transform: [1, 0, 0, 1, 120, 700], width: 40 },
    { str: 'ResNet', transform: [1, 0, 0, 1, 10, 685], width: 35 },
    { str: '94.2%', transform: [1, 0, 0, 1, 120, 685], width: 30 },
    { str: 'ViT-B', transform: [1, 0, 0, 1, 10, 670], width: 30 },
    { str: '96.1%', transform: [1, 0, 0, 1, 120, 670], width: 30 },
  ]);
  assert.equal(layout.tables.length, 1);
  assert.equal(layout.tables[0].rowCount, 3);
  assert.deepEqual(layout.tables[0].rows[1], ['ResNet', '94.2%']);

  const outline = docFx.buildStructuredDocumentOutline({
    url: 'https://example.org/paper',
    title: 'Sample Paper',
    sections: [
      { level: 1, heading: 'Intro', text: 'This is a repeated paragraph that is definitely longer than forty characters in total.' },
      { level: 1, heading: 'Intro', text: 'This is a repeated paragraph that is definitely longer than forty characters in total.' },
      { level: 2, heading: 'Methods', text: 'We trained a transformer model on ImageNet-1K with AdamW.' },
    ],
    missingSections: ['1 collapsed/expandable section(s) on page were not expanded'],
  });
  assert.equal(outline.completeness.duplicateBlocksRemoved, 1);
  assert.equal(outline.completeness.status, 'partial');
  assert.equal(outline.sections.length, 2);

  const index = new docCh.DocumentChunkIndex();
  index.indexDocument('pdf:test', {
    url: 'https://arxiv.org/pdf/test.pdf',
    title: 'Test PDF',
    pages: [
      { pageNumber: 1, text: 'Abstract: Computer vision transformers for medical imaging.' },
      { pageNumber: 2, text: 'Methodology: Contrastive pretraining on chest X-ray datasets using ViT-L.' },
    ],
  });
  const search = index.search('pdf:test', 'contrastive pretraining');
  assert.equal(search.found, true);
  assert.equal(search.matches[0].pageNumber, 2);
});

test('Milestone 5: Research mode, academic adapters, and 9-section Markdown/PDF report generation', () => {
  for (const url of [
    'https://scholar.google.com/scholar?q=vision',
    'https://arxiv.org/abs/2401.00001',
    'https://ieeexplore.ieee.org/document/12345',
    'https://link.springer.com/article/10.1007/test',
    'https://www.sciencedirect.com/science/article/pii/123',
    'https://www.researchgate.net/publication/123',
    'https://pubmed.ncbi.nlm.nih.gov/12345678/',
  ]) {
    assert.ok(adaptersCh.getActiveAdapter(url), `Chrome academic adapter should match ${url}`);
    assert.ok(adaptersFx.getActiveAdapter(url), `Firefox academic adapter should match ${url}`);
    assert.ok(resCh.classifyAcademicUrl(url), `classifyAcademicUrl should match ${url}`);
  }

  const wsStore = new resFx.ResearchWorkspaceStore();
  wsStore.setTopic(1, 'Vision Transformers in Medical Imaging');
  wsStore.addOrUpdateSource(1, {
    title: 'MedViT Paper',
    url: 'https://arxiv.org/abs/2401.00001',
    authors: ['A. Researcher'],
    year: '2024',
    accessStatus: 'full_text',
    methodology: 'Hybrid CNN-Transformer',
    dataset: 'MedMNIST',
    evaluationMetrics: 'AUC, Accuracy',
    results: '95.4% accuracy',
    limitations: 'Single-institution validation',
    aiInterpretation: 'Shows strong inductive bias for small datasets.',
    citations: [{ claim: '95.4% accuracy on MedMNIST', url: 'https://arxiv.org/abs/2401.00001', pageOrSection: 'Table 2' }],
  });
  wsStore.addOrUpdateSource(1, {
    title: 'SwinMed Paper',
    url: 'https://ieeexplore.ieee.org/document/999',
    year: '2025',
    accessStatus: 'abstract_only',
    methodology: 'Shifted-window attention',
  });
  const cmp = wsStore.compareSources(1, { researchGaps: ['Cross-hospital generalization remains untested.'] });
  assert.equal(cmp.sourceCount, 2);
  assert.ok(cmp.researchGaps.length >= 2);

  const ws = wsStore.getWorkspace(1);
  const md = expCh.buildResearchReportMarkdown(ws);
  assert.match(md, /## 1\. Research Overview/);
  assert.match(md, /## 4\. Comparison Tables/);
  assert.match(md, /## 6\. Research Gaps/);
  assert.match(md, /## 9\. References and Source Links/);
  assert.match(md, /AI Interpretation \(Separate from Original Text\)/);

  const html = expFx.buildResearchReportHtml(md, { title: 'Medical ViT Survey' });
  assert.match(html, /Save as PDF/);
  assert.match(html, /<table>/);
});
