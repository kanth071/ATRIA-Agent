# ATRIA APPLICATION ENGINE: API SPECIFICATION
**Internal Runtime & Background Messaging Contract**

---

## 1. Background Action Endpoints

All actions are dispatched via Chrome runtime message passing (`chrome.runtime.sendMessage({ action: 'app_...', data: ... })`) or through the unified `ApplicationEngine` facade:

```
UI / Sidepanel / Dashboard
          │
          │  chrome.runtime.sendMessage({ action: 'app_*' })
          ▼
ATRIA Background Service Worker (`background.js`)
          │
          ▼
ATRIA Application Engine Controller (`application-engine.js`)
          │
          ├── ResumeParser / ProfileStore
          ├── OpportunityDiscovery / MatchingEngine
          ├── TailoringEngine / DocumentGenerator
          ├── WorkflowManager / FormIntelligence
          ├── ApprovalGuard / SubmissionVerifier
          │
          ▼
TaskEngineBridge ──> ATRIA General Task Engine (`Agent` in `agent.js`)
```

---

## 2. API Endpoints Reference

### 2.1 Dashboard & Stats
- `app_get_dashboard`:
  - Request: `{}`
  - Response: `{ ok: true, stats: { totalResumes, activeProfileId, opportunitiesFound, matchScoreAvg, preparingCount, awaitingApprovalCount, submittedCount, interviewCount, upcomingDeadlines: [] }, recentActivity: [] }`

### 2.2 Resume & Candidate Profiles
- `app_upload_resume`:
  - Request: `{ fileData: string (base64 or text), filename: string, mimeType: string }`
  - Response: `{ ok: true, resumeId: string, extractedProfile: CandidateProfile }`
- `app_get_profiles`:
  - Request: `{}`
  - Response: `{ ok: true, profiles: CandidateProfile[], activeProfileId: string }`
- `app_save_profile`:
  - Request: `{ profileId: string, data: Partial<CandidateProfile>, variant?: 'ai_ml'|'software_engineering'|'research'|'admissions' }`
  - Response: `{ ok: true, profile: CandidateProfile }`

### 2.3 Opportunity Discovery & Search
- `app_discover_opportunities`:
  - Request: `{ query: string, category: 'job'|'internship'|'fellowship'|'scholarship'|'admission', location?: string, remoteOnly?: boolean }`
  - Response: `{ ok: true, count: number, opportunities: Opportunity[] }`
- `app_get_opportunity`:
  - Request: `{ opportunityId: string }`
  - Response: `{ ok: true, opportunity: Opportunity }`

### 2.4 Eligibility & Matching
- `app_match_opportunity`:
  - Request: `{ opportunityId: string, profileId?: string }`
  - Response: `{ ok: true, match: MatchResult }`

### 2.5 Document Tailoring & Generation
- `app_tailor_resume`:
  - Request: `{ opportunityId: string, profileId?: string }`
  - Response: `{ ok: true, tailoredResume: TailoredResumeDocument }`
- `app_generate_cover_letter`:
  - Request: `{ opportunityId: string, profileId?: string, promptAnswersRequired?: string[] }`
  - Response: `{ ok: true, coverLetter: string, promptAnswers: Record<string, string> }`

### 2.6 Application Workflow & Automation
- `app_start_workflow`:
  - Request: `{ opportunityId: string, profileId?: string, documentIds?: string[], tabId?: number }`
  - Response: `{ ok: true, workflowId: string, state: string }`
- `app_inspect_form`:
  - Request: `{ workflowId: string, tabId: number }`
  - Response: `{ ok: true, fieldsDetected: FormField[], mappings: FieldMapping[] }`
- `app_autofill_form`:
  - Request: `{ workflowId: string, tabId: number, mappings: FieldMapping[] }`
  - Response: `{ ok: true, filledCount: number, errors: string[], readyForReview: boolean }`
- `app_approve_submission`:
  - Request: `{ workflowId: string, approvalToken: string, userSignature?: string }`
  - Response: `{ ok: true, approved: true }`
- `app_submit_application`:
  - Request: `{ workflowId: string, tabId: number }`
  - Response: `{ ok: true, status: 'SUBMITTED'|'UNCONFIRMED'|'FAILED', evidence: SubmissionEvidence }`

### 2.7 Application Tracker
- `app_get_tracker`:
  - Request: `{ filterStatus?: string, search?: string }`
  - Response: `{ ok: true, applications: TrackedApplication[] }`
- `app_update_tracker_status`:
  - Request: `{ applicationId: string, status: string, notes?: string }`
  - Response: `{ ok: true }`

### 2.8 Interview & Follow-Up
- `app_prep_interview`:
  - Request: `{ applicationId: string }`
  - Response: `{ ok: true, interviewPrep: InterviewPrepKit }`
- `app_draft_followup`:
  - Request: `{ applicationId: string, type: 'thank_you'|'status_inquiry'|'recruiter_outreach' }`
  - Response: `{ ok: true, subject: string, body: string }`
