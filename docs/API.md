# ATRIA Internal Message & Engine API (`docs/API.md`)

All UI-to-Background communication uses `chrome.runtime.sendMessage({ target: 'background', action, ...payload })`.

## Candidate & Resume Endpoints
- `app_upload_resume`: `{ fileName, fileData, fileBase64, mimeType }` -> Parses resume, merges into `CandidateProfileStore`, stores original binary.
- `app_get_profile`: Returns active candidate profile.
- `app_save_profile` / `app_update_profile`: Saves user-verified edits.
- `app_get_profile_status`: Returns `{ hasProfile, fileName, uploadedAt }`.

## Live Apply & Instant Pipeline Endpoints
- `app_apply_live_agent`: `{ url, tabId, fromSidepanel }` -> Opens/focuses job tab, runs deterministic instant form fill + resume attach, and launches Side Panel `act` agent if remaining actions/gates exist.
- `app_start_instant_application`: `{ url, tabId }` -> Executes the 12-stage pipeline and returns a `ReviewCard` awaiting approval.
- `app_approve_instant_application`: `{ workflowId, approvalToken, reviewId }` -> Verifies token & payload hash and executes submission.
- `app_update_review_card`: `{ reviewId, updates }` -> Updates review fields and invalidates prior approval if payload hash changed.
- `app_live_submit_detected`: `{ tabId, url, title, h1 }` -> Auto-records submitted applications in `TrackerStore` and adds a notification.

## Tracker, Monitor, Notifications & Privacy Endpoints
- `app_get_dashboard`: Returns real `TrackerStore` metrics and recent applications.
- `app_get_tracker` / `app_update_tracker_status`: Lists tracked applications and validates state transitions.
- `app_get_portal_adapters`: Lists registered portal adapters.
- `app_get_notifications` / `app_mark_notification_read` / `app_mark_all_notifications_read` / `app_clear_notifications`.
- `app_export_data`: Returns full JSON export of profile, applications, and notifications.
- `app_delete_data`: Deletes all locally stored ATRIA career data.
