/**
 * Pure, browser-neutral structured research report formatter (Markdown + safe
 * printable HTML for PDF export). Keep byte-identical across Chrome and Firefox.
 */

function escapeMdCell(value) {
  return String(value || '—').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtmlText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildResearchReportMarkdown(workspace, opts = {}) {
  const sources = Array.isArray(workspace?.sources) ? workspace.sources : [];
  const comparison = workspace?.comparison || null;
  const title = String(opts.title || workspace?.topic || 'Research Report').trim();
  const overview = String(opts.overview || `Evidence-based synthesis across ${sources.length} examined source(s).`).trim();
  const methodologyAnalysis = String(opts.methodologyAnalysis || '').trim();
  const futureDirections = String(opts.futureDirections || '').trim();
  const timestamp = new Date(opts.generatedAt || Date.now()).toISOString();

  const lines = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`*Generated: ${timestamp} | Sources examined: ${sources.length}*`);
  lines.push('');

  lines.push('## 1. Research Overview');
  lines.push(overview);
  lines.push('');

  lines.push('## 2. Sources Examined');
  if (!sources.length) {
    lines.push('_No sources recorded yet._');
  } else {
    sources.forEach((s, i) => {
      const authors = s.authors?.length ? s.authors.join(', ') : 'Unknown authors';
      const year = s.year || 'n.d.';
      lines.push(`${i + 1}. **${s.title}** — ${authors} (${year}) · Access: \`${s.accessStatus}\` · ${s.url || 'No URL'}`);
    });
  }
  lines.push('');

  lines.push('## 3. Individual Paper Summaries');
  if (!sources.length) {
    lines.push('_No paper summaries recorded._');
  } else {
    for (const s of sources) {
      lines.push(`### ${s.title}`);
      lines.push(`- **Source URL:** ${s.url || 'Not provided'}`);
      lines.push(`- **Access Scope:** ${s.accessStatus}`);
      lines.push(`- **Extracted Findings:**`);
      if (s.problemStatement) lines.push(`  - *Problem Statement:* ${s.problemStatement}`);
      if (s.objectives) lines.push(`  - *Objectives:* ${s.objectives}`);
      if (s.methodology) lines.push(`  - *Methodology:* ${s.methodology}`);
      if (s.dataset) lines.push(`  - *Dataset:* ${s.dataset}`);
      if (s.modelArchitecture) lines.push(`  - *Model Architecture:* ${s.modelArchitecture}`);
      if (s.experimentalSetup) lines.push(`  - *Experimental Setup:* ${s.experimentalSetup}`);
      if (s.evaluationMetrics) lines.push(`  - *Evaluation Metrics:* ${s.evaluationMetrics}`);
      if (s.results) lines.push(`  - *Results:* ${s.results}`);
      if (s.limitations) lines.push(`  - *Limitations (Author-Stated):* ${s.limitations}`);
      if (s.futureWork) lines.push(`  - *Future Work (Author-Stated):* ${s.futureWork}`);
      if (s.citations?.length) {
        lines.push(`- **Evidence Citations:**`);
        for (const c of s.citations) {
          const ref = c.pageOrSection ? ` (${c.pageOrSection})` : '';
          lines.push(`  - [${c.kind}] ${c.claim} — ${c.url || s.url}${ref}`);
        }
      }
      if (s.aiInterpretation) {
        lines.push(`- **AI Interpretation (Separate from Original Text):** ${s.aiInterpretation}`);
      }
      if (s.missingEvidence?.length) {
        lines.push(`- **Missing / Unverified Fields:** ${s.missingEvidence.join(', ')}`);
      }
      lines.push('');
    }
  }

  lines.push('## 4. Comparison Tables');
  if (comparison?.matrix?.length) {
    lines.push('| Source | Year | Access | Methodology | Dataset | Metrics | Results |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const row of comparison.matrix) {
      lines.push(`| ${escapeMdCell(row.title)} | ${escapeMdCell(row.year)} | ${escapeMdCell(row.accessStatus)} | ${escapeMdCell(row.methodology)} | ${escapeMdCell(row.dataset)} | ${escapeMdCell(row.evaluationMetrics)} | ${escapeMdCell(row.results)} |`);
    }
  } else {
    lines.push('_Run comparison across 2 or more sources to populate the comparison table._');
  }
  lines.push('');

  lines.push('## 5. Methodology Analysis');
  if (methodologyAnalysis) {
    lines.push(methodologyAnalysis);
  } else if (sources.length) {
    for (const s of sources) {
      lines.push(`- **${s.title}:** ${s.methodology || 'Methodology not available in extracted text.'}`);
    }
  } else {
    lines.push('_No methodology records available._');
  }
  lines.push('');

  lines.push('## 6. Research Gaps');
  if (comparison?.researchGaps?.length) {
    for (const gap of comparison.researchGaps) lines.push(`- ${gap}`);
  } else {
    lines.push('_No explicit research gaps recorded yet._');
  }
  if (comparison?.conflictingResults?.length) {
    lines.push('');
    lines.push('### Conflicting Results');
    for (const conflict of comparison.conflictingResults) lines.push(`- ${conflict}`);
  }
  lines.push('');

  lines.push('## 7. Limitations');
  const limits = sources.filter(s => s.limitations).map(s => `- **${s.title}:** ${s.limitations}`);
  if (limits.length) lines.push(...limits);
  else lines.push('- Accessibility/extraction scope limitations apply where full text was unavailable.');
  lines.push('');

  lines.push('## 8. Future Directions');
  if (futureDirections) {
    lines.push(futureDirections);
  } else if (comparison?.potentialImprovements?.length) {
    for (const imp of comparison.potentialImprovements) lines.push(`- ${imp}`);
  } else {
    const fw = sources.filter(s => s.futureWork).map(s => `- **${s.title}:** ${s.futureWork}`);
    if (fw.length) lines.push(...fw);
    else lines.push('_No future directions recorded._');
  }
  lines.push('');

  lines.push('## 9. References and Source Links');
  for (const s of sources) {
    lines.push(`- ${s.title}: ${s.url || 'No URL'}`);
    for (const r of (s.references || []).slice(0, 15)) {
      lines.push(`  - ${r}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Render safe, self-contained HTML suitable for browser Print -> Save as PDF.
 */
export function buildResearchReportHtml(markdown, opts = {}) {
  const title = escapeHtmlText(opts.title || 'ATRIA Research Report');
  const bodyLines = String(markdown || '').split(/\r?\n/);
  const htmlParts = [];
  let inList = false;
  let inTable = false;

  const closeList = () => { if (inList) { htmlParts.push('</ul>'); inList = false; } };
  const closeTable = () => { if (inTable) { htmlParts.push('</tbody></table>'); inTable = false; } };

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    if (line.startsWith('|') && line.endsWith('|')) {
      closeList();
      const cells = line.slice(1, -1).split('|').map(c => c.trim());
      if (cells.every(c => /^-{2,}$/.test(c))) continue;
      if (!inTable) {
        inTable = true;
        htmlParts.push('<table><thead><tr>' + cells.map(c => `<th>${escapeHtmlText(c)}</th>`).join('') + '</tr></thead><tbody>');
      } else {
        htmlParts.push('<tr>' + cells.map(c => `<td>${escapeHtmlText(c)}</td>`).join('') + '</tr>');
      }
      continue;
    }
    closeTable();

    if (/^###\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h3>${escapeHtmlText(line.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h2>${escapeHtmlText(line.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeList();
      htmlParts.push(`<h1>${escapeHtmlText(line.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) { htmlParts.push('<ul>'); inList = true; }
      htmlParts.push(`<li>${escapeHtmlText(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      closeList();
      htmlParts.push(`<p>${escapeHtmlText(line)}</p>`);
    } else if (line.trim()) {
      closeList();
      htmlParts.push(`<p>${escapeHtmlText(line)}</p>`);
    }
  }
  closeList();
  closeTable();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<style>
  @page { margin: 18mm; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #1a1d24; line-height: 1.55; max-width: 920px; margin: 24px auto; padding: 0 18px; }
  h1 { font-size: 24px; border-bottom: 2px solid #2563eb; padding-bottom: 8px; }
  h2 { font-size: 18px; margin-top: 24px; color: #1e3a8a; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
  h3 { font-size: 15px; margin-top: 16px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; font-weight: 600; }
  ul { padding-left: 20px; }
  li { margin: 4px 0; }
  .print-hint { background: #eff6ff; border: 1px solid #bfdbfe; padding: 8px 12px; border-radius: 6px; font-size: 13px; margin-bottom: 16px; }
  @media print { .print-hint { display: none; } }
</style>
</head>
<body>
<div class="print-hint">Use your browser's Print dialog (Ctrl+P / Cmd+P) → <strong>Save as PDF</strong> to save this report as a PDF.</div>
${htmlParts.join('\n')}
</body>
</html>`;
}
