// Pure UI state + safe DOM controller for Live Agent Activity, Execution Controls, and Research Workspace.

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeExternalUrl(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {}
  return '';
}

export function createWorkspacePanelController(options = {}) {
  const {
    sendToBackground,
    getTabId = () => null,
    onRetryLast = null,
    onClearTask = null,
    documentRef = typeof document !== 'undefined' ? document : null,
    windowRef = typeof window !== 'undefined' ? window : null,
  } = options;

  const state = {
    tabId: null,
    status: 'idle',
    paused: false,
    mode: 'ask',
    taskSummary: '',
    activeUrl: '',
    planSteps: [],
    taskTabs: [],
    activeTaskTabId: null,
    recentActions: [],
    errors: [],
    workspace: { topic: '', sources: [], comparison: null, latestReport: null },
    activityOpen: false,
    researchOpen: false,
  };

  const els = documentRef
    ? {
        activityBtn: documentRef.getElementById('btn-toggle-activity'),
        researchBtn: documentRef.getElementById('btn-toggle-research'),
        activityDrawer: documentRef.getElementById('live-activity-drawer'),
        activityStatusBadge: documentRef.getElementById('activity-drawer-status'),
        activityBody: documentRef.getElementById('live-activity-body'),
        pauseBtn: documentRef.getElementById('btn-pause-resume'),
        drawerPauseBtn: documentRef.getElementById('drawer-btn-pause'),
        drawerStopBtn: documentRef.getElementById('drawer-btn-stop'),
        drawerRetryBtn: documentRef.getElementById('drawer-btn-retry'),
        drawerClearBtn: documentRef.getElementById('drawer-btn-clear'),
        drawerCloseBtn: documentRef.getElementById('activity-drawer-close'),
        researchPanel: documentRef.getElementById('research-workspace-panel'),
        researchBody: documentRef.getElementById('research-workspace-body'),
        researchCloseBtn: documentRef.getElementById('research-panel-close'),
        exportMdBtn: documentRef.getElementById('btn-export-research-md'),
        exportPdfBtn: documentRef.getElementById('btn-export-research-pdf'),
      }
    : {};

  function pushAction(entry) {
    if (!entry) return;
    state.recentActions.unshift({
      ts: entry.ts || Date.now(),
      tool: String(entry.tool || entry.name || 'action'),
      ok: entry.ok !== false,
      summary: String(entry.summary || entry.errorMessage || ''),
      errorCode: entry.errorCode ? String(entry.errorCode) : '',
      url: entry.url ? String(entry.url) : '',
      step: Number.isFinite(entry.step) ? entry.step : null,
    });
    if (state.recentActions.length > 25) state.recentActions.length = 25;
  }

  function pushError(message, code = '') {
    const text = String(message || '').trim();
    if (!text) return;
    state.errors.unshift({ ts: Date.now(), code: String(code || ''), message: text });
    if (state.errors.length > 10) state.errors.length = 10;
  }

  function syncButtons() {
    if (els.activityBtn) {
      els.activityBtn.setAttribute('aria-expanded', state.activityOpen ? 'true' : 'false');
      els.activityBtn.classList.toggle('active', state.activityOpen);
    }
    if (els.researchBtn) {
      els.researchBtn.setAttribute('aria-expanded', state.researchOpen ? 'true' : 'false');
      els.researchBtn.classList.toggle('active', state.researchOpen);
      const count = state.workspace?.sources?.length || 0;
      const badge = els.researchBtn.querySelector('.research-count-badge');
      if (badge) {
        badge.textContent = count > 0 ? String(count) : '';
        badge.classList.toggle('hidden', count === 0);
      }
    }
    const pauseLabel = state.paused ? 'Resume' : 'Pause';
    const isRunning = state.status === 'running' || state.paused;
    for (const btn of [els.pauseBtn, els.drawerPauseBtn]) {
      if (!btn) continue;
      const span = btn.querySelector('.pause-resume-label') || btn;
      span.textContent = pauseLabel;
      btn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
      btn.disabled = !isRunning;
      btn.classList.toggle('paused', state.paused);
    }
    if (els.drawerStopBtn) els.drawerStopBtn.disabled = !isRunning;
    if (els.activityStatusBadge) {
      const label = state.paused
        ? 'Paused'
        : state.status === 'running'
          ? 'Running'
          : state.status === 'completed'
            ? 'Completed'
            : state.status === 'error'
              ? 'Attention'
              : state.status === 'stopped'
                ? 'Stopped'
                : 'Idle';
      els.activityStatusBadge.textContent = label;
      els.activityStatusBadge.dataset.status = state.paused ? 'paused' : state.status;
    }
  }

  function renderActivityDrawer() {
    if (!els.activityDrawer || !els.activityBody) return;
    els.activityDrawer.classList.toggle('hidden', !state.activityOpen);
    if (!state.activityOpen) return;

    const tabsHtml = state.taskTabs.length
      ? state.taskTabs
          .map((tab) => {
            const safeUrl = sanitizeExternalUrl(tab.url);
            const activeMark = tab.tabId === state.activeTaskTabId ? ' (active)' : '';
            const title = escapeHtml(tab.title || tab.url || `Tab ${tab.tabId}`);
            return `<li class="workspace-list-item">
              <span class="workspace-item-title">${title}${escapeHtml(activeMark)}</span>
              ${safeUrl ? `<span class="workspace-item-meta">${escapeHtml(safeUrl)}</span>` : ''}
            </li>`;
          })
          .join('')
      : '<li class="workspace-empty">No task-scoped tabs opened yet.</li>';

    const planHtml = state.planSteps.length
      ? state.planSteps
          .map((s) => {
            const label = escapeHtml(typeof s === 'string' ? s : s.title || s.label || '');
            const status = typeof s === 'object' && s?.status ? s.status : 'pending';
            return `<li class="workspace-plan-step" data-step-status="${escapeHtml(status)}">${label}</li>`;
          })
          .join('')
      : '<li class="workspace-empty">Plan updates automatically during multi-step tasks.</li>';

    const actionsHtml = state.recentActions.length
      ? state.recentActions
          .slice(0, 10)
          .map((a) => {
            const statusClass = a.ok ? 'ok' : 'err';
            const badge = a.ok ? 'OK' : escapeHtml(a.errorCode || 'ERR');
            const summary = a.summary ? ` — ${escapeHtml(a.summary)}` : '';
            return `<li class="workspace-action-item ${statusClass}">
              <span class="workspace-action-badge">${badge}</span>
              <span class="workspace-action-name">${escapeHtml(a.tool)}</span>
              <span class="workspace-action-summary">${summary}</span>
            </li>`;
          })
          .join('')
      : '<li class="workspace-empty">No browser tool actions recorded yet in this task.</li>';

    const errorsHtml = state.errors.length
      ? `<div class="workspace-section">
          <h4>Errors &amp; Recovery</h4>
          <ul class="workspace-list">${state.errors
            .slice(0, 5)
            .map((e) => `<li class="workspace-error-item">${escapeHtml(e.message)}</li>`)
            .join('')}</ul>
        </div>`
      : '';

    els.activityBody.innerHTML = `
      ${state.taskSummary ? `<div class="workspace-task-goal"><strong>Task:</strong> ${escapeHtml(state.taskSummary)}</div>` : ''}
      <div class="workspace-section">
        <h4>Execution Plan (${state.planSteps.length})</h4>
        <ol class="workspace-plan-list">${planHtml}</ol>
      </div>
      <div class="workspace-section">
        <h4>Task Tabs (${state.taskTabs.length})</h4>
        <ul class="workspace-list">${tabsHtml}</ul>
      </div>
      <div class="workspace-section">
        <h4>Recent Actions</h4>
        <ul class="workspace-list">${actionsHtml}</ul>
      </div>
      ${errorsHtml}
    `;
  }

  function renderResearchPanel() {
    if (!els.researchPanel || !els.researchBody) return;
    els.researchPanel.classList.toggle('hidden', !state.researchOpen);
    if (!state.researchOpen) return;

    const ws = state.workspace || { topic: '', sources: [], comparison: null };
    const sources = Array.isArray(ws.sources) ? ws.sources : [];
    const hasSources = sources.length > 0;
    if (els.exportMdBtn) els.exportMdBtn.disabled = !hasSources;
    if (els.exportPdfBtn) els.exportPdfBtn.disabled = !hasSources;

    const topicHtml = ws.topic
      ? `<div class="workspace-task-goal"><strong>Topic:</strong> ${escapeHtml(ws.topic)}</div>`
      : '';

    const sourcesHtml = hasSources
      ? sources
          .map((src, idx) => {
            const safeUrl = sanitizeExternalUrl(src.url);
            const title = escapeHtml(src.title || `Source ${idx + 1}`);
            const access = escapeHtml(src.accessStatus || 'abstract_only');
            const summary = escapeHtml(src.results || src.methodology || src.abstract || 'No extracted summary yet.');
            const missing = Array.isArray(src.missingEvidence) && src.missingEvidence.length
              ? `<div class="workspace-missing">Missing evidence: ${escapeHtml(src.missingEvidence.slice(0, 4).join(', '))}</div>`
              : '';
            return `<li class="research-source-card">
              <div class="research-source-head">
                <strong>${idx + 1}. ${title}</strong>
                <span class="research-access-pill">${access}</span>
              </div>
              ${safeUrl ? `<a class="research-source-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeUrl)}</a>` : ''}
              <p class="research-source-summary">${summary}</p>
              ${missing}
            </li>`;
          })
          .join('')
      : '<li class="workspace-empty">No research sources recorded yet. Ask ATRIA to research a topic or record papers to populate this workspace.</li>';

    const gapsList = ws.comparison?.researchGaps || ws.comparison?.gaps || [];
    const comparisonHtml = gapsList.length
      ? `<div class="workspace-section">
          <h4>Identified Research Gaps (${gapsList.length})</h4>
          <ul class="workspace-list">${gapsList
            .map((g) => `<li class="workspace-list-item">${escapeHtml(g)}</li>`)
            .join('')}</ul>
        </div>`
      : '';

    els.researchBody.innerHTML = `
      ${topicHtml}
      <div class="workspace-section">
        <h4>Collected Sources (${sources.length})</h4>
        <ul class="workspace-list">${sourcesHtml}</ul>
      </div>
      ${comparisonHtml}
    `;
  }

  function renderAll() {
    syncButtons();
    renderActivityDrawer();
    renderResearchPanel();
  }

  async function refreshFromBackground(tabId = getTabId()) {
    const id = Number(tabId);
    if (!Number.isFinite(id) || typeof sendToBackground !== 'function') return;
    state.tabId = id;
    try {
      const [wsRes, tabsRes, runRes] = await Promise.all([
        sendToBackground('get_research_workspace', { tabId: id }).catch(() => null),
        sendToBackground('get_task_tabs', { tabId: id }).catch(() => null),
        sendToBackground('agent_run_state', { tabId: id }).catch(() => null),
      ]);
      if (wsRes?.ok && wsRes.workspace) state.workspace = wsRes.workspace;
      if (tabsRes?.ok) {
        state.taskTabs = Array.isArray(tabsRes.tabs) ? tabsRes.tabs : [];
        state.activeTaskTabId = tabsRes.activeTaskTabId ?? null;
      }
      if (runRes) {
        state.paused = runRes.paused === true;
        state.status = runRes.paused ? 'paused' : runRes.running ? 'running' : state.status;
      }
      renderAll();
    } catch {}
  }

  function handleAgentUpdate(type, data = {}, context = {}) {
    if (context?.tabId != null) state.tabId = Number(context.tabId);
    switch (type) {
      case 'run_started':
        state.status = 'running';
        state.paused = false;
        if (context?.prompt) state.taskSummary = String(context.prompt).slice(0, 240);
        break;
      case 'run_mode':
        if (data?.mode) state.mode = String(data.mode);
        break;
      case 'run_status':
        state.paused = data?.paused === true;
        if (data?.status) state.status = String(data.status);
        break;
      case 'plan':
        if (Array.isArray(data?.steps)) state.planSteps = data.steps;
        break;
      case 'tool_call':
        if (data?.name) {
          state.status = state.paused ? 'paused' : 'running';
        }
        break;
      case 'action_telemetry':
        pushAction(data);
        break;
      case 'task_tabs':
        if (Array.isArray(data?.tabs)) state.taskTabs = data.tabs;
        if (data?.activeTaskTabId !== undefined) state.activeTaskTabId = data.activeTaskTabId;
        break;
      case 'research_workspace':
        if (data?.workspace) state.workspace = data.workspace;
        break;
      case 'error':
        state.status = 'error';
        state.paused = false;
        pushError(data?.message || data?.error || 'Execution error', data?.code);
        break;
      case 'run_complete':
        state.paused = false;
        state.status = data?.status === 'stopped' || data?.status === 'cancelled'
          ? 'stopped'
          : data?.status === 'error'
            ? 'error'
            : 'completed';
        break;
      default:
        return;
    }
    renderAll();
  }

  function resetForNewTask(tabId = getTabId()) {
    state.tabId = tabId;
    state.status = 'idle';
    state.paused = false;
    state.taskSummary = '';
    state.planSteps = [];
    state.taskTabs = [];
    state.activeTaskTabId = null;
    state.recentActions = [];
    state.errors = [];
    state.workspace = { topic: '', sources: [], comparison: null, latestReport: null };
    renderAll();
  }

  async function togglePauseResume() {
    const tabId = getTabId();
    if (!tabId || typeof sendToBackground !== 'function') return;
    if (state.paused) {
      const res = await sendToBackground('resume_run', { tabId });
      if (res?.ok) {
        state.paused = false;
        state.status = res.running ? 'running' : 'idle';
      }
    } else {
      const res = await sendToBackground('pause_run', { tabId });
      if (res?.ok) {
        state.paused = true;
        state.status = 'paused';
      }
    }
    renderAll();
  }

  async function triggerExport(format) {
    const tabId = getTabId();
    if (!tabId || typeof sendToBackground !== 'function') return null;
    const res = await sendToBackground('export_research_report', { tabId, format });
    if (!res?.ok || !documentRef || !windowRef) return res;
    if (format === 'pdf_html') {
      const blob = new Blob([res.html || ''], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      windowRef.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 30_000);
    } else {
      const blob = new Blob([res.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = documentRef.createElement('a');
      a.href = url;
      a.download = res.filename || 'atria-research-report.md';
      documentRef.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 5_000);
    }
    return res;
  }

  if (documentRef) {
    els.activityBtn?.addEventListener('click', () => {
      state.activityOpen = !state.activityOpen;
      if (state.activityOpen) state.researchOpen = false;
      renderAll();
      if (state.activityOpen) void refreshFromBackground();
    });
    els.researchBtn?.addEventListener('click', () => {
      state.researchOpen = !state.researchOpen;
      if (state.researchOpen) state.activityOpen = false;
      renderAll();
      if (state.researchOpen) void refreshFromBackground();
    });
    els.drawerCloseBtn?.addEventListener('click', () => {
      state.activityOpen = false;
      renderAll();
    });
    els.researchCloseBtn?.addEventListener('click', () => {
      state.researchOpen = false;
      renderAll();
    });
    els.pauseBtn?.addEventListener('click', () => { void togglePauseResume(); });
    els.drawerPauseBtn?.addEventListener('click', () => { void togglePauseResume(); });
    els.drawerStopBtn?.addEventListener('click', async () => {
      const tabId = getTabId();
      if (tabId && typeof sendToBackground === 'function') {
        await sendToBackground('abort', { tabId }).catch(() => {});
      }
    });
    els.drawerRetryBtn?.addEventListener('click', () => {
      if (typeof onRetryLast === 'function') onRetryLast();
    });
    els.drawerClearBtn?.addEventListener('click', () => {
      if (typeof onClearTask === 'function') onClearTask();
    });
    els.exportMdBtn?.addEventListener('click', () => { void triggerExport('markdown'); });
    els.exportPdfBtn?.addEventListener('click', () => { void triggerExport('pdf_html'); });
    renderAll();
  }

  return {
    getState: () => ({ ...state }),
    handleAgentUpdate,
    refreshFromBackground,
    resetForNewTask,
    togglePauseResume,
    triggerExport,
    renderAll,
  };
}
