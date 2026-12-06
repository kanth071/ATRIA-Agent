import assert from 'node:assert/strict';
import test from 'node:test';

import { TrackerStore } from '../src/chrome/src/applications/tracker-store.js';
import { ApprovalGuard } from '../src/chrome/src/applications/approval-guard.js';
import { PortalAdapterRegistry, PORTAL_IDS } from '../src/chrome/src/applications/portal-adapters.js';
import { NotificationsStore } from '../src/chrome/src/applications/notifications-store.js';
import { CandidateProfileStore } from '../src/chrome/src/applications/profile-store.js';
import { ApplicationEngine } from '../src/chrome/src/applications/application-engine.js';
import { TRACKER_STATUSES } from '../src/chrome/src/applications/types.js';

function createMemoryStorage() {
  const data = {};
  return {
    async get(keys) {
      if (typeof keys === 'string') return { [keys]: data[keys] };
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) out[k] = data[k];
        return out;
      }
      return { ...data };
    },
    async set(obj) {
      Object.assign(data, obj);
    },
    async remove(keys) {
      for (const k of (Array.isArray(keys) ? keys : [keys])) delete data[k];
    },
  };
}

test('TrackerStore initializes empty without fake seed data and enforces state transitions', async () => {
  const storage = createMemoryStorage();
  const tracker = new TrackerStore(storage);
  const initial = await tracker.getAllApplications();
  assert.equal(initial.length, 0);

  const app = await tracker.addApplication({
    title: 'Software Engineer',
    company: 'Acme Corp',
    portalUrl: 'https://boards.greenhouse.io/acme/jobs/123?utm_source=test',
    status: TRACKER_STATUSES.DRAFT,
  });
  assert.equal(app.status, TRACKER_STATUSES.DRAFT);

  const dup = await tracker.findDuplicateByUrl('https://boards.greenhouse.io/acme/jobs/123');
  assert.equal(dup?.id, app.id);

  await tracker.updateStatus(app.id, TRACKER_STATUSES.SUBMITTED, 'Submitted by user');
  await assert.rejects(
    () => tracker.updateStatus(app.id, TRACKER_STATUSES.DRAFT, 'Invalid backward move'),
    /Invalid status transition/
  );

  const metrics = await tracker.getMetrics();
  assert.equal(metrics.total, 1);
  assert.equal(metrics.submitted, 1);
  assert.equal(metrics.successRate, 100);
});

test('ApprovalGuard invalidates approval token when review fields are edited post-approval', () => {
  const guard = new ApprovalGuard();
  const card = guard.createReviewCard({
    workflowId: 'wf_1',
    opportunityTitle: 'ML Engineer',
    companyOrInstitution: 'ExampleAI',
    portalUrl: 'https://jobs.lever.co/example/1',
    filledFields: [{ label: 'Full Name', value: 'Jane Doe', category: 'personal' }],
    attachedDocuments: [{ name: 'Resume.pdf', type: 'application/pdf' }],
  });

  const { token } = guard.grantApproval(card.id, { confirmedDeclarations: ['dec_0'] });
  assert.ok(token);

  const edited = guard.updateReviewCard(card.id, {
    fields: [{ label: 'Full Name', value: 'Jane Modified', category: 'personal' }],
  });
  assert.equal(edited.approvalInvalidated, true);
  assert.equal(edited.card.status, 'AWAITING_REVIEW');
  assert.equal(guard.verifyAndConsumeToken(token, 'wf_1'), false);
});

test('PortalAdapterRegistry detects portals, blocks SSRF URLs, and flags CAPTCHA/MFA gates', () => {
  assert.equal(PortalAdapterRegistry.detectPortal('https://boards.greenhouse.io/test/jobs/1').id, PORTAL_IDS.GREENHOUSE);
  assert.equal(PortalAdapterRegistry.detectPortal('https://jobs.lever.co/test/123').id, PORTAL_IDS.LEVER);
  assert.equal(PortalAdapterRegistry.detectPortal('https://docs.google.com/forms/d/e/123/viewform').id, PORTAL_IDS.GOOGLE_FORMS);

  assert.equal(PortalAdapterRegistry.validateExternalUrl('javascript:alert(1)').valid, false);
  assert.equal(PortalAdapterRegistry.validateExternalUrl('http://127.0.0.1:8080/admin').valid, false);
  assert.equal(PortalAdapterRegistry.validateExternalUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(PortalAdapterRegistry.validateExternalUrl('https://careers.example.com/jobs/42').valid, true);

  const gates = PortalAdapterRegistry.detectGateConditions({
    title: 'Security Check',
    bodyText: 'Please verify you are human via reCAPTCHA',
  });
  assert.equal(gates.length, 1);
  assert.equal(gates[0].type, 'CAPTCHA');
});

test('NotificationsStore persists, filters unread, marks read, and clears', async () => {
  const storage = createMemoryStorage();
  const store = new NotificationsStore(storage);
  const n1 = await store.addNotification({ type: 'success', title: 'Submitted', message: 'Done' });
  await store.addNotification({ type: 'info', title: 'Reminder', message: 'Follow up' });
  assert.equal((await store.getNotifications({ unreadOnly: true })).length, 2);

  await store.markAsRead(n1.id);
  assert.equal((await store.getNotifications({ unreadOnly: true })).length, 1);

  await store.markAllRead();
  assert.equal((await store.getNotifications({ unreadOnly: true })).length, 0);

  await store.clearAll();
  assert.equal((await store.getNotifications()).length, 0);
});

test('CandidateProfileStore starts clean without fake Stanford/OpenAI seed data and ApplicationEngine exports/deletes data', async () => {
  const storage = createMemoryStorage();
  const profileStore = new CandidateProfileStore(storage);
  const empty = await profileStore.getProfile();
  assert.equal(empty.personal.fullName, '');
  assert.equal(empty.education.length, 0);
  assert.equal(empty.experience.length, 0);

  const engine = new ApplicationEngine({ storage });
  const exported = await engine.exportAllUserData();
  assert.ok(exported.exportedAt);
  assert.ok(Array.isArray(exported.applications));

  const deleted = await engine.deleteAllUserData();
  assert.equal(deleted.ok, true);
});
