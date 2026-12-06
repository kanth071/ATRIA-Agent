/**
 * ATRIA APPLICATION ENGINE: NOTIFICATIONS STORE
 * Persistent notifications for execution updates, approval requests,
 * submission confirmations, and interview/deadline reminders.
 */

const NOTIFICATIONS_STORAGE_KEY = 'atria_notifications';
const MAX_NOTIFICATIONS = 100;

export class NotificationsStore {
  constructor(storage = globalThis.chrome?.storage?.local) {
    this.storage = storage;
    this.items = [];
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;
    if (this.storage?.get) {
      try {
        const res = await this.storage.get(NOTIFICATIONS_STORAGE_KEY);
        const saved = res?.[NOTIFICATIONS_STORAGE_KEY];
        if (Array.isArray(saved)) {
          this.items = saved;
        }
      } catch (err) {
        console.warn('[NotificationsStore] Load failed:', err);
      }
    }
    this.initialized = true;
  }

  async addNotification({ type = 'info', title, message, executionId = null, actionTab = null } = {}) {
    await this.initialize();
    const entry = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      title: String(title || 'ATRIA Update'),
      message: String(message || ''),
      executionId,
      actionTab,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.items.unshift(entry);
    if (this.items.length > MAX_NOTIFICATIONS) {
      this.items = this.items.slice(0, MAX_NOTIFICATIONS);
    }
    await this._persist();
    return entry;
  }

  async getNotifications({ unreadOnly = false } = {}) {
    await this.initialize();
    return unreadOnly ? this.items.filter((n) => !n.read) : [...this.items];
  }

  async markAsRead(id) {
    await this.initialize();
    const item = this.items.find((n) => n.id === id);
    if (item) {
      item.read = true;
      await this._persist();
    }
    return item || null;
  }

  async markAllRead() {
    await this.initialize();
    for (const item of this.items) item.read = true;
    await this._persist();
    return true;
  }

  async clearAll() {
    await this.initialize();
    this.items = [];
    await this._persist();
    return true;
  }

  async _persist() {
    if (this.storage?.set) {
      try {
        await this.storage.set({ [NOTIFICATIONS_STORAGE_KEY]: this.items });
      } catch (err) {
        console.warn('[NotificationsStore] Persist failed:', err);
      }
    }
  }
}
