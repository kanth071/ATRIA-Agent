/**
 * Pure, browser-neutral task-scoped multi-tab state registry.
 *
 * Tracks ONLY tabs owned by or explicitly attached to a task (never global
 * unrelated browser tabs), maintains per-tab navigation/reading context, and
 * enforces that only task-created tabs can be closed automatically.
 *
 * Keep byte-identical across Chrome and Firefox.
 */

export class TaskTabRegistry {
  constructor() {
    this._tasks = new Map();
  }

  _ensureTask(primaryTabId) {
    let task = this._tasks.get(primaryTabId);
    if (!task) {
      task = {
        primaryTabId,
        activeTaskTabId: primaryTabId,
        tabs: new Map(),
      };
      task.tabs.set(primaryTabId, {
        tabId: primaryTabId,
        createdByTask: false,
        authorized: true,
        closed: false,
        label: 'primary',
        url: '',
        title: '',
        status: 'unknown',
        lastReadAt: null,
        excerpt: '',
        contentLength: 0,
        lastError: null,
      });
      this._tasks.set(primaryTabId, task);
    }
    return task;
  }

  registerPrimaryTab(primaryTabId, meta = {}) {
    if (primaryTabId == null) return null;
    const task = this._ensureTask(primaryTabId);
    const entry = task.tabs.get(primaryTabId);
    if (meta.url !== undefined) entry.url = String(meta.url || '');
    if (meta.title !== undefined) entry.title = String(meta.title || '');
    if (meta.status !== undefined) entry.status = String(meta.status || 'complete');
    return entry;
  }

  authorizeTab(primaryTabId, tabId, opts = {}) {
    if (primaryTabId == null || tabId == null) return null;
    const task = this._ensureTask(primaryTabId);
    const existing = task.tabs.get(tabId);
    const entry = existing || {
      tabId,
      createdByTask: opts.createdByTask === true,
      authorized: true,
      closed: false,
      label: String(opts.label || '').slice(0, 80),
      url: String(opts.url || ''),
      title: String(opts.title || ''),
      status: String(opts.status || 'loading'),
      lastReadAt: null,
      excerpt: '',
      contentLength: 0,
      lastError: null,
    };
    if (opts.createdByTask === true && !existing) entry.createdByTask = true;
    entry.authorized = true;
    entry.closed = false;
    if (opts.url !== undefined) entry.url = String(opts.url || '');
    if (opts.title !== undefined) entry.title = String(opts.title || '');
    if (opts.status !== undefined) entry.status = String(opts.status || entry.status);
    if (opts.label) entry.label = String(opts.label).slice(0, 80);
    task.tabs.set(tabId, entry);
    return entry;
  }

  updateTabState(primaryTabId, tabId, patch = {}) {
    const task = this._tasks.get(primaryTabId);
    if (!task) return null;
    const entry = task.tabs.get(tabId);
    if (!entry) return null;
    if (patch.url !== undefined) entry.url = String(patch.url || '');
    if (patch.title !== undefined) entry.title = String(patch.title || '');
    if (patch.status !== undefined) entry.status = String(patch.status || '');
    if (patch.label !== undefined) entry.label = String(patch.label || '').slice(0, 80);
    if (patch.excerpt !== undefined) entry.excerpt = String(patch.excerpt || '').slice(0, 2000);
    if (patch.contentLength !== undefined) entry.contentLength = Math.max(0, Number(patch.contentLength) || 0);
    if (patch.lastReadAt !== undefined) entry.lastReadAt = patch.lastReadAt;
    if (patch.lastError !== undefined) entry.lastError = patch.lastError ? String(patch.lastError).slice(0, 300) : null;
    if (patch.closed !== undefined) entry.closed = patch.closed === true;
    return entry;
  }

  markTabClosed(primaryTabId, tabId) {
    const task = this._tasks.get(primaryTabId);
    if (!task) return false;
    const entry = task.tabs.get(tabId);
    if (!entry) return false;
    entry.closed = true;
    entry.status = 'closed';
    if (task.activeTaskTabId === tabId) {
      task.activeTaskTabId = primaryTabId;
    }
    return true;
  }

  setActiveTaskTab(primaryTabId, tabId) {
    const task = this._ensureTask(primaryTabId);
    const entry = task.tabs.get(tabId);
    if (!entry || !entry.authorized || entry.closed) return false;
    task.activeTaskTabId = tabId;
    return true;
  }

  getActiveTaskTabId(primaryTabId) {
    return this._tasks.get(primaryTabId)?.activeTaskTabId ?? primaryTabId;
  }

  isAuthorized(primaryTabId, tabId) {
    const task = this._tasks.get(primaryTabId);
    if (!task) return tabId === primaryTabId;
    const entry = task.tabs.get(tabId);
    return !!(entry && entry.authorized && !entry.closed);
  }

  canCloseWithoutPrompt(primaryTabId, tabId) {
    if (tabId == null || tabId === primaryTabId) return false;
    const task = this._tasks.get(primaryTabId);
    const entry = task?.tabs.get(tabId);
    return !!(entry && entry.createdByTask === true && !entry.closed);
  }

  getTabEntry(primaryTabId, tabId) {
    return this._tasks.get(primaryTabId)?.tabs.get(tabId) || null;
  }

  listTabs(primaryTabId, { includeClosed = false } = {}) {
    const task = this._ensureTask(primaryTabId);
    const list = [];
    for (const entry of task.tabs.values()) {
      if (!includeClosed && entry.closed) continue;
      list.push({
        tabId: entry.tabId,
        createdByTask: entry.createdByTask,
        isPrimary: entry.tabId === primaryTabId,
        isActiveTaskTab: entry.tabId === task.activeTaskTabId,
        closed: entry.closed,
        label: entry.label,
        url: entry.url,
        title: entry.title,
        status: entry.status,
        lastReadAt: entry.lastReadAt,
        contentLength: entry.contentLength,
        lastError: entry.lastError,
      });
    }
    return list;
  }

  taskCreatedOpenTabIds(primaryTabId) {
    const task = this._tasks.get(primaryTabId);
    if (!task) return [];
    const ids = [];
    for (const entry of task.tabs.values()) {
      if (entry.createdByTask && !entry.closed && entry.tabId !== primaryTabId) {
        ids.push(entry.tabId);
      }
    }
    return ids;
  }

  clearTask(primaryTabId) {
    const createdIds = this.taskCreatedOpenTabIds(primaryTabId);
    this._tasks.delete(primaryTabId);
    return createdIds;
  }
}
